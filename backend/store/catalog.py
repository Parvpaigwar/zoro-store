"""Product data: seed files, validation of admin input, ratings and JSON."""
import json
import math
from datetime import timezone
from pathlib import Path

from django.db import IntegrityError, transaction
from django.db.models import Avg, Count

from .http import ApiError
from .models import Product, ProductSize, Review

DATA = Path(__file__).parent / 'data'
COLLECTIONS = json.loads((DATA / 'collections.json').read_text())


def iso(value):
    return value and value.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


# --- validation -------------------------------------------------------------------------------------------------


def _string(label, required=False, limit=5000):
    def clean(value):
        value = '' if value is None else value
        if not isinstance(value, str) or len(value) > limit:
            raise ApiError(400, f'{label} is not valid')
        value = value.strip() if required else value
        if required and not value:
            raise ApiError(400, f'{label} is required')
        return value

    return clean


def _whole(label, optional=False, top=10_000_000):
    def clean(value):
        if optional and value in (None, ''):
            return None
        try:
            number = None if isinstance(value, bool) else float(value)
        except (TypeError, ValueError):
            number = None
        if number is None or not number.is_integer() or not 0 <= number <= top:
            raise ApiError(400, f'{label} must be a whole number, 0 or more')
        return int(number)

    return clean


def _list(label, item):
    def clean(value):
        if value is None:
            return []
        if not isinstance(value, list) or len(value) > 100:
            raise ApiError(400, f'{label} is not valid')
        return [item(v) for v in value]

    return clean


def _object(label, /, **fields):
    def clean(value):
        if not isinstance(value, dict):
            raise ApiError(400, f'{label} is not valid')
        cleaned = {key: rule(value.get(key)) for key, rule in fields.items()}
        return {k: v for k, v in cleaned.items() if v is not None}

    return clean


def _boolean(value):
    return value is True or value == 'true'


def _sort_order(value):
    try:
        number = float(value or 0)
    except (TypeError, ValueError):
        number = math.nan
    if not math.isfinite(number):
        raise ApiError(400, 'Sort order must be a number')
    return number


def _slug(value):
    return _string('URL slug', required=True, limit=120)(value).lower()


_faqs = _list('FAQs', _object('FAQ', q=_string('Question', True), a=_string('Answer', True)))
_guide = _object(
    'Size guide',
    title=_string('Size guide title'),
    note=_string('Size guide note'),
    rows=_list('Size guide rows', _object('Size guide row', size=_string('Size', True), minKg=_whole('Weight', True), maxKg=_whole('Weight', True))),
    height=_string('Height'),
    fitNote=_string('Fit note'),
)
_video = _object('Video', src=_string('Video file', True), poster=_string('Poster'), caption=_string('Caption'))
_pack = _object(
    'Pack option', slug=_string('Pack link', True), label=_string('Pack label', True), unitLabel=_string('Unit label'),
    price=_whole('Pack price', True), image=_string('Pack image'),
)
_size = _object('Size', size=_string('Size', True, 20), stock=lambda v: _whole('Stock', top=1_000_000)(v or 0))

# API name -> (model field, rule). Only these can be written from the admin panel.
FIELDS = {
    'name': ('name', _string('Name', True, 200)),
    'slug': ('slug', _slug),
    'tagline': ('tagline', _string('Tagline')),
    'description': ('description', _string('Description', limit=20000)),
    'category': ('category', _string('Category', True, 100)),
    'collections': ('collections', _list('Collections', _string('Collection', True, 100))),
    'price': ('price', _whole('Price')),
    'compareAtPrice': ('compare_at_price', lambda v: _whole('MRP', True)(v) or None),
    'unitNote': ('unit_note', _string('Unit note')),
    'color': ('color', _string('Colour')),
    'packLabel': ('pack_label', _string('Pack label')),
    'swatchImages': ('swatch_images', _list('Swatches', _string('Swatch'))),
    'packOptions': ('pack_options', _list('Pack options', _pack)),
    'modelNote': ('model_note', _string('Model note')),
    'images': ('images', _list('Images', _string('Image', True))),
    'videos': ('videos', _list('Videos', _video)),
    'preorder': ('preorder', _boolean),
    'sizeGuide': ('size_guide', lambda v: v and _guide(v) or None),
    'faqs': ('faqs', _faqs),
    'returnsFaqs': ('returns_faqs', _faqs),
    'highlights': ('highlights', _list('Highlights', _string('Highlight'))),
    'details': ('details', _list('Details', _object('Detail', title=_string('Detail title', True), body=_string('Detail text', True)))),
    'featured': ('featured', _boolean),
    'active': ('active', _boolean),
    'sortOrder': ('sort_order', _sort_order),
}


def save_product(data, product=None):
    """Creates a product, or changes only the fields present in data."""
    creating = product is None
    product = product or Product()
    for key, (field, rule) in FIELDS.items():
        if key in data or (creating and key in ('name', 'slug', 'category', 'price')):
            setattr(product, field, rule(data.get(key)))
    sizes = _list('Sizes', _size)(data['sizes']) if 'sizes' in data else None
    if sizes and len({s['size'] for s in sizes}) != len(sizes):
        raise ApiError(400, 'Each size can only be listed once')
    try:
        with transaction.atomic():
            product.save()
            if sizes is not None:
                product.sizes.exclude(size__in=[s['size'] for s in sizes]).delete()
                for i, s in enumerate(sizes):
                    ProductSize.objects.update_or_create(product=product, size=s['size'], defaults={'stock': s['stock'], 'position': i})
    except IntegrityError:
        raise ApiError(409, 'That URL slug is already used by another product') from None
    return Product.objects.prefetch_related('sizes').get(pk=product.pk)


def seed_products(force=False):
    """Adds missing products. Existing ones keep their admin edits and stock unless force is set."""
    products = json.loads((DATA / 'products.json').read_text())
    for data in products:
        existing = Product.objects.filter(slug=data['slug']).first()
        if existing and not force:
            continue
        defaults = {key: Product._meta.get_field(field).get_default() for key, (field, _) in FIELDS.items() if key not in ('name', 'slug', 'category', 'price')}
        save_product({**defaults, **data}, existing)
    return len(products)


# --- output -----------------------------------------------------------------------------------------------------


def product_json(p):
    data = {'_id': str(p.id), **{key: getattr(p, field) for key, (field, _) in FIELDS.items()}}
    data['sizes'] = [{'size': s.size, 'stock': s.stock} for s in p.sizes.all()]
    data['stock'] = p.stock
    data['inStock'] = p.stock > 0
    data['createdAt'], data['updatedAt'] = iso(p.created_at), iso(p.updated_at)
    return {k: v for k, v in data.items() if v is not None}


def _round(n):
    return math.floor(float(n) * 10 + 0.5) / 10


def with_ratings(products):
    products = list(products.prefetch_related('sizes'))
    rows = (
        Review.objects.filter(product__in=products, status='approved', source='')
        .order_by().values('product').annotate(average=Avg('rating'), count=Count('id'))
    )
    ratings = {r['product']: {'average': _round(r['average']), 'count': r['count']} for r in rows}
    return [{**product_json(p), 'rating': ratings.get(p.id, {'average': 0, 'count': 0})} for p in products]


def review_summary(product, source=''):
    rows = Review.objects.filter(product=product, status='approved', source=source).order_by().values_list('rating').annotate(n=Count('id'))
    histogram = {str(star): 0 for star in (5, 4, 3, 2, 1)} | {str(star): n for star, n in rows}
    count = sum(histogram.values())
    total = sum(int(star) * n for star, n in histogram.items())
    return {'average': _round(total / count) if count else 0, 'count': count, 'histogram': histogram}
