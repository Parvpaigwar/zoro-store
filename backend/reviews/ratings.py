"""Which reviews a product shows, and its star rating."""
import math

from django.db.models import Count, Sum

from catalog.products import product_json
from store.models import Review


def make_average(total, count):
    """One decimal, and 4.25 becomes 4.3."""
    if not count:
        return 0
    return math.floor(total / count * 10 + 0.5) / 10


def garment_of(slug):
    """The packs and colours of the Perfect Fit Tee are all the same t-shirt; every other product is its own garment."""
    if slug.startswith('perfect-fit-tee'):
        return 'perfect-fit-tee'
    return slug


def own_reviews():
    """ZORO's own approved reviews. Every product shows all of them."""
    return Review.objects.filter(status='approved', source='')


def parent_reviews(product):
    """The parent brand's approved reviews. They stay with the product they were written for."""
    return Review.objects.filter(status='approved', source='parent', product=product)


def products_with_ratings(products):
    """The JSON of each product with its star rating."""
    # One query: the sum and number of ratings of each product
    totals = own_reviews().order_by().values('product__slug').annotate(stars=Sum('rating'), reviews=Count('id'))

    stars = 0
    count = 0
    reviewed_garments = set()
    for row in totals:
        stars += row['stars']
        count += row['reviews']
        reviewed_garments.add(garment_of(row['product__slug']))
    average = make_average(stars, count)

    result = []
    for product in products.prefetch_related('sizes'):
        # shared: some of the ratings are for a different garment, so the store has to say so
        other_garments = reviewed_garments - {garment_of(product.slug)}
        data = product_json(product)
        data['rating'] = {'average': average, 'count': count, 'shared': bool(other_garments)}
        result.append(data)
    return result


def review_summary(reviews):
    """The average, and how many reviews gave 5, 4, 3, 2 and 1 stars."""
    histogram = {'5': 0, '4': 0, '3': 0, '2': 0, '1': 0}
    stars = 0
    count = 0
    for row in reviews.order_by().values('rating').annotate(reviews=Count('id')):
        histogram[str(row['rating'])] = row['reviews']
        stars += row['rating'] * row['reviews']
        count += row['reviews']
    return {'average': make_average(stars, count), 'count': count, 'histogram': histogram}
