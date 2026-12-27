"""Products, photos and stock alerts in the admin panel."""
import secrets
import time

from django.conf import settings
from django.db.models import Q
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from accounts.auth import AdminView, find_row
from core.errors import ApiError
from core.helpers import clean_text, format_date
from store.models import Product, StockAlert

from . import cloudinary
from .products import product_json, products_with_total, save_product, short_product_json, sizes_json

LOW_STOCK = 5
MAX_IMAGE_BYTES = 8 * 1024 * 1024


# --- products ---------------------------------------------------------------------------------------------------


class ProductListView(AdminView):
    """
    All products, also the hidden ones.

    GET  /api/admin/products?status=active|draft|low&category=Tanks&q=tee
    POST /api/admin/products

    Request: {"name": "Cap", "slug": "cap", "category": "Caps", "price": 499, "sizes": [{"size": "One", "stock": 3}]}
    """

    def get(self, request):
        status = request.GET.get('status')
        category = clean_text(request.GET.get('category'))
        search = clean_text(request.GET.get('q'))

        products = products_with_total()
        if category:
            products = products.filter(category=category)
        if status == 'active':
            products = products.filter(active=True)
        if status == 'draft':
            products = products.filter(active=False)
        if status == 'low':
            products = products.filter(total__lte=LOW_STOCK)
        if search:
            products = products.filter(Q(name__icontains=search) | Q(slug__icontains=search) | Q(category__icontains=search))
        return Response([product_json(product) for product in products])

    def post(self, request):
        product = save_product(request.data)
        return Response(product_json(product), status=201)


class ProductDetailView(AdminView):
    """
    One product.

    GET    /api/admin/products/<id>
    PUT    /api/admin/products/<id>   (send only the fields that change)
    DELETE /api/admin/products/<id>
    """

    def get(self, request, pk):
        product = find_row(Product, pk, 'Product')
        return Response(product_json(product))

    def put(self, request, pk):
        product = find_row(Product, pk, 'Product')
        product = save_product(request.data, product)
        return Response(product_json(product))

    def delete(self, request, pk):
        # Past orders stay intact: they keep their own name and price.
        product = find_row(Product, pk, 'Product')
        product.delete()
        return Response({'ok': True})


# --- photos and videos ------------------------------------------------------------------------------------------


class SignUploadView(AdminView):
    """
    Lets the admin's browser send files straight to Cloudinary, so large videos don't pass through this server.

    POST /api/admin/uploads/sign
    """

    def post(self, request):
        if not cloudinary.enabled():
            return Response({'enabled': False})
        return Response({
            'enabled': True,
            'cloud': settings.CLOUDINARY_CLOUD_NAME,
            'fields': cloudinary.signed_fields(folder=cloudinary.FOLDER),
        })


def image_ending(first_bytes):
    """Looks at the content, because a file name can lie. None when it is not an image we accept."""
    if first_bytes.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if first_bytes.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    if first_bytes[:4] == b'RIFF' and first_bytes[8:12] == b'WEBP':
        return '.webp'
    return None


class UploadImagesView(AdminView):
    """
    Keeps photos on this server's disk, for when Cloudinary is not set up.

    POST /api/admin/products/upload   (a form with the files in "images")

    Response: {"paths": ["/images/products/1766800000000-ab12cd34.png"]}
    """

    parser_classes = [MultiPartParser]

    def post(self, request):
        # Check every file before saving any
        files = {}  # new name -> file
        for file in request.FILES.getlist('images'):
            ending = image_ending(file.read(12))
            file.seek(0)
            if not ending:
                raise ApiError(400, 'Only JPG, PNG or WebP images')
            if file.size > MAX_IMAGE_BYTES:
                raise ApiError(400, 'Each image can be up to 8 MB')
            milliseconds = int(time.time() * 1000)
            name = f'{milliseconds}-{secrets.token_hex(4)}{ending}'
            files[name] = file

        # Save them
        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        for name, file in files.items():
            with (settings.UPLOAD_DIR / name).open('wb') as saved_file:
                for chunk in file.chunks():
                    saved_file.write(chunk)
        return Response({'paths': [f'/images/products/{name}' for name in files]}, status=201)


# --- stock alerts -----------------------------------------------------------------------------------------------


def alert_json(alert):
    product = short_product_json(alert.product)
    product['sizes'] = sizes_json(alert.product)
    return {
        '_id': str(alert.id),
        'size': alert.size,
        'email': alert.email,
        'createdAt': format_date(alert.created_at),
        'product': product,
    }


class AlertListView(AdminView):
    """
    People waiting for a sold-out size.

    GET /api/admin/alerts
    """

    def get(self, request):
        alerts = StockAlert.objects.select_related('product').prefetch_related('product__sizes')[:500]
        return Response([alert_json(alert) for alert in alerts])


class AlertDetailView(AdminView):
    """
    Removes one person from the waiting list.

    DELETE /api/admin/alerts/<id>
    """

    def delete(self, request, pk):
        alert = find_row(StockAlert, pk, 'Stock alert')
        alert.delete()
        return Response({'ok': True})
