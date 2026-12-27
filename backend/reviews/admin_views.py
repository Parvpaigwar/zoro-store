"""Approving, deleting and importing reviews in the admin panel."""
import json

from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from accounts.auth import AdminView, change_status, filter_by_status, find_row
from catalog.products import short_product_json
from core.errors import ApiError
from core.helpers import format_date
from store.models import Review

from . import importer


def review_json(review):
    return {
        '_id': str(review.id),
        'product': short_product_json(review.product),
        'name': review.name,
        'email': review.email,
        'rating': review.rating,
        'title': review.title,
        'body': review.body,
        'size': review.size,
        'verified': review.verified,
        'source': review.source,
        'photos': review.photos,
        'status': review.status,
        'createdAt': format_date(review.created_at),
    }


class ReviewListView(AdminView):
    """
    All reviews.

    GET /api/admin/reviews?status=pending|approved|rejected
    """

    def get(self, request):
        reviews = Review.objects.select_related('product')
        reviews = filter_by_status(request, reviews)
        return Response([review_json(review) for review in reviews])


class ReviewDetailView(AdminView):
    """
    Approve, reject or delete one review.

    PATCH  /api/admin/reviews/<id>
    DELETE /api/admin/reviews/<id>

    Request: {"status": "approved"}
    """

    def patch(self, request, pk):
        review = change_status(request, Review, pk, 'Review')
        return Response(review_json(review))

    def delete(self, request, pk):
        review = find_row(Review, pk, 'Review')
        if review.source:
            raise ApiError(400, 'Reject this review instead, so the product page can say how many are not shown')
        review.delete()
        return Response({'ok': True})


class ImportReviewsView(AdminView):
    """
    Import reviews from a CSV file.

    POST   /api/admin/reviews/import   (a form with "file": only shows what is in the file)
    DELETE /api/admin/reviews/import   (removes the parent brand's reviews)

    To really import, the form also needs:
        save=1
        sameProduct=1             the admin confirms the reviews are for the same products
        kind=store or parent      whose reviews they are
        products={"tee": "perfect-fit-tee"}    product in the file -> our product, or "" to leave it out
        showPeople=1              optional: also import names and photos
    """

    parser_classes = [MultiPartParser]

    def post(self, request):
        file = request.FILES.get('file')
        if request.data.get('save') != '1':
            return Response(importer.preview(file))

        if request.data.get('sameProduct') != '1':
            raise ApiError(400, 'Confirm that these reviews are for the same products')
        choices = self.read_choices(request)
        kind = request.data.get('kind')
        if kind not in ('store', 'parent'):
            raise ApiError(400, 'Choose where these reviews are from')

        source = 'parent' if kind == 'parent' else ''
        show_people = request.data.get('showPeople') == '1'
        return Response(importer.save(file, choices, show_people, source))

    def read_choices(self, request):
        try:
            choices = json.loads(request.data.get('products') or '{}')
        except ValueError:
            raise ApiError(400, 'Invalid request') from None
        if not isinstance(choices, dict):
            raise ApiError(400, 'Invalid request')
        return choices

    def delete(self, request):
        removed, _ = Review.objects.filter(source='parent').delete()
        return Response({'removed': removed})
