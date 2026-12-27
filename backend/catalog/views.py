"""Products as the storefront sees them."""
from django.db.models import Q
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError
from core.helpers import clean_email, clean_text, clean_uuid
from core.rate_limit import RateLimit
from reviews.ratings import products_with_ratings
from store.models import Product, StockAlert

from .products import COLLECTIONS, find_live_product


class ProductListView(APIView):
    """
    All products in the shop. Every filter is optional.

    GET /api/products?collection=tanks&category=Tanks&featured=true&q=black tee
    """

    def get(self, request):
        collection = clean_text(request.GET.get('collection'))
        category = clean_text(request.GET.get('category'))
        search = clean_text(request.GET.get('q'))

        products = Product.objects.filter(active=True)
        if collection and collection != 'all':
            products = products.filter(collections__contains=[collection])
        if category:
            products = products.filter(category=category)
        if request.GET.get('featured') == 'true':
            products = products.filter(featured=True)

        # Every word has to match somewhere
        for word in search.split()[:8]:
            products = products.filter(
                Q(name__icontains=word)
                | Q(tagline__icontains=word)
                | Q(category__icontains=word)
                | Q(color__icontains=word)
                | Q(pack_label__icontains=word)
            )
        return Response(products_with_ratings(products))


class ProductDetailView(APIView):
    """
    One product.

    GET /api/products/<slug>
    """

    def get(self, request, slug):
        product = find_live_product(slug)
        products = Product.objects.filter(pk=product.pk)
        return Response(products_with_ratings(products)[0])


class CategoryListView(APIView):
    """
    The names of all categories.

    GET /api/products/categories

    Response: ["T-Shirts", "Tanks"]
    """

    def get(self, request):
        categories = Product.objects.filter(active=True).values_list('category', flat=True)
        return Response(sorted(set(categories)))


class CollectionDetailView(APIView):
    """
    One collection and its products.

    GET /api/collections/<handle>
    """

    def get(self, request, handle):
        collection = self.find_collection(handle)
        products = Product.objects.filter(active=True)
        if handle != 'all':
            products = products.filter(collections__contains=[handle])
        return Response({
            'handle': handle,
            'title': collection['title'],
            'description': collection.get('description', ''),
            'products': products_with_ratings(products),
        })

    def find_collection(self, handle):
        for collection in COLLECTIONS:
            if collection['handle'] == handle:
                return collection
        raise ApiError(404, 'Collection not found')


class NotifyMeView(APIView):
    """
    Remembers who is waiting for a sold-out size.

    POST /api/notify

    Request: {"productId": "...", "size": "M", "email": "asha@example.com"}
    """

    limit = RateLimit()

    def post(self, request):
        self.limit.check(request)
        email = clean_email(request.data.get('email'))
        size = clean_text(request.data.get('size'), 20)
        product_id = clean_uuid(request.data.get('productId'))

        if not email:
            raise ApiError(400, 'Please enter a valid email address')
        if not size:
            raise ApiError(400, 'Please select a size')

        # Find the product and the size
        product = Product.objects.filter(id=product_id, active=True).first()
        if not product:
            raise ApiError(404, 'Product not found')
        product_size = product.sizes.filter(size=size).first()
        if not product_size:
            raise ApiError(400, 'That size is not available for this product')
        if product_size.stock > 0:
            raise ApiError(409, f'Size {size} is in stock right now')

        StockAlert.objects.get_or_create(product=product, size=size, email=email)
        return Response({'message': f"You're on the list for size {size}."})
