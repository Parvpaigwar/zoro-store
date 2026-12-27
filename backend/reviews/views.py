"""Reviews on the product page."""
from django.db.models import Case, Q, Value, When
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.products import find_live_product
from core.errors import ApiError
from core.helpers import clean_email, clean_page, clean_text, count_pages, format_date
from core.rate_limit import RateLimit
from store.models import OrderItem, Review

from .ratings import garment_of, own_reviews, parent_reviews, review_summary

PAGE_SIZE = 10


def sort_reviews(reviews, sort):
    """Newest first, unless the visitor chose something else."""
    if sort == 'photos':
        without_photos = Case(When(photos=[], then=Value(1)), default=Value(0))
        return reviews.order_by(without_photos, '-created_at', 'id')
    if sort == 'highest':
        return reviews.order_by('-rating', '-created_at', 'id')
    if sort == 'lowest':
        return reviews.order_by('rating', '-created_at', 'id')
    return reviews.order_by('-created_at', 'id')


def review_json(review, product):
    # Named when the review is about a different garment than the one on this page
    about = None
    if garment_of(review.product.slug) != garment_of(product.slug):
        about = {'name': review.product.name, 'slug': review.product.slug}
    return {
        '_id': str(review.id),
        'name': review.name,
        'rating': review.rating,
        'title': review.title,
        'body': review.body,
        'size': review.size,
        'verified': review.verified,
        'source': review.source,
        'photos': review.photos,
        'createdAt': format_date(review.created_at),
        'about': about,
    }


class ProductReviewsView(APIView):
    """
    The reviews on a product page.

    GET  /api/products/<slug>/reviews?sort=photos|highest|lowest&q=fit&page=2
    POST /api/products/<slug>/reviews

    Request: {"name": "Asha", "email": "asha@example.com", "rating": 5, "title": "Great", "body": "Fits well", "size": "M"}

    GET shows ZORO's own reviews, or the parent brand's with ?from=parent. The two are never mixed or averaged together.
    A new review is held until an admin approves it.
    """

    limit = RateLimit()

    def get(self, request, slug):
        product = find_live_product(slug)
        page = clean_page(request.GET.get('page'))
        search = clean_text(request.GET.get('q'))
        is_parent = request.GET.get('from') == 'parent'

        all_reviews = parent_reviews(product) if is_parent else own_reviews()
        found = all_reviews
        if search:
            found = found.filter(Q(title__icontains=search) | Q(body__icontains=search) | Q(name__icontains=search))

        # One page of reviews
        start = (page - 1) * PAGE_SIZE
        sorted_reviews = sort_reviews(found, request.GET.get('sort')).select_related('product')
        reviews = sorted_reviews[start:start + PAGE_SIZE]

        # Say how many of the parent brand's reviews are held back
        not_shown = 0
        if is_parent:
            not_shown = Review.objects.filter(product=product, source='parent').exclude(status='approved').count()

        return Response({
            **review_summary(all_reviews),
            'parentCount': parent_reviews(product).count(),
            'notShown': not_shown,
            'reviews': [review_json(review, product) for review in reviews],
            'page': page,
            'pages': count_pages(found.count(), PAGE_SIZE),
        })

    def post(self, request, slug):
        self.limit.check(request)
        product = find_live_product(slug)
        name = clean_text(request.data.get('name'), 60)
        email = clean_email(request.data.get('email'))
        rating = request.data.get('rating')
        title = clean_text(request.data.get('title'), 120)
        body = clean_text(request.data.get('body'), 2000)
        size = clean_text(request.data.get('size'), 20)

        if not name:
            raise ApiError(400, 'Please enter your name (up to 60 characters)')
        if not email:
            raise ApiError(400, 'Please enter a valid email address')
        if type(rating) is not int or not 1 <= rating <= 5:
            raise ApiError(400, 'Please choose a rating from 1 to 5')
        if request.data.get('title') and not title:
            raise ApiError(400, 'Please keep the title under 120 characters')
        if not body:
            raise ApiError(400, 'Please write a review (up to 2000 characters)')
        if size and not product.sizes.filter(size=size).exists():
            raise ApiError(400, 'Please choose a valid size')

        # "Verified" means this email really ordered this product
        orders = OrderItem.objects.filter(product=product, order__customer_email=email)
        verified = orders.exclude(order__status='cancelled').exists()

        Review.objects.create(
            product=product,
            name=name,
            email=email,
            rating=rating,
            title=title,
            body=body,
            size=size,
            verified=verified,
        )
        return Response({'message': 'Thank you! Your review will appear once it has been approved.'}, status=201)
