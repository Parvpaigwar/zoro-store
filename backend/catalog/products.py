"""Finding, saving and showing products."""
import json
from pathlib import Path

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.db.models.functions import Coalesce

from core.errors import ApiError
from core.helpers import format_date
from store.models import Product, ProductSize

from .validation import check_field, check_sizes

DATA_FOLDER = Path(__file__).parent / 'data'
COLLECTIONS = json.loads((DATA_FOLDER / 'collections.json').read_text())

# Name in the API -> name in the database. Only these can be written from the admin panel.
FIELDS = {
    'name': 'name',
    'slug': 'slug',
    'tagline': 'tagline',
    'description': 'description',
    'category': 'category',
    'collections': 'collections',
    'price': 'price',
    'compareAtPrice': 'compare_at_price',
    'unitNote': 'unit_note',
    'color': 'color',
    'packLabel': 'pack_label',
    'swatchImages': 'swatch_images',
    'packOptions': 'pack_options',
    'modelNote': 'model_note',
    'images': 'images',
    'videos': 'videos',
    'preorder': 'preorder',
    'sizeGuide': 'size_guide',
    'faqs': 'faqs',
    'returnsFaqs': 'returns_faqs',
    'highlights': 'highlights',
    'details': 'details',
    'featured': 'featured',
    'active': 'active',
    'sortOrder': 'sort_order',
}
REQUIRED_FIELDS = ('name', 'slug', 'category', 'price')


# --- finding ----------------------------------------------------------------------------------------------------


def find_live_product(slug):
    product = Product.objects.filter(slug=slug, active=True).first()
    if not product:
        raise ApiError(404, 'Product not found')
    return product


def products_with_total():
    """Every product, with its stock over all sizes as .total"""
    return Product.objects.annotate(total=Coalesce(Sum('sizes__stock'), 0)).prefetch_related('sizes')


# --- saving -----------------------------------------------------------------------------------------------------


def save_product(data, product=None):
    """Creates a product, or changes only the fields present in data."""
    is_new = product is None
    if is_new:
        product = Product()

    # Check and set every field that was sent
    for key, field in FIELDS.items():
        is_missing_but_required = is_new and key in REQUIRED_FIELDS
        if key in data or is_missing_but_required:
            setattr(product, field, check_field(key, data.get(key)))

    sizes = None
    if 'sizes' in data:
        sizes = check_sizes(data['sizes'])

    try:
        with transaction.atomic():
            product.save()
            if sizes is not None:
                save_sizes(product, sizes)
    except IntegrityError:
        raise ApiError(409, 'That URL slug is already used by another product') from None
    return Product.objects.prefetch_related('sizes').get(pk=product.pk)


def save_sizes(product, sizes):
    """Removes the sizes that are no longer listed, then adds or updates the rest in one query."""
    names = [size['size'] for size in sizes]
    product.sizes.exclude(size__in=names).delete()

    rows = []
    for position, size in enumerate(sizes):
        rows.append(ProductSize(product=product, size=size['size'], stock=size['stock'], position=position))
    ProductSize.objects.bulk_create(
        rows,
        update_conflicts=True,
        unique_fields=['product', 'size'],
        update_fields=['stock', 'position'],
    )


def seed_products(force=False):
    """Adds missing products. Existing ones keep their admin edits and stock unless force is set."""
    products = json.loads((DATA_FOLDER / 'products.json').read_text())
    saved_products = Product.objects.in_bulk(field_name='slug')

    # What a field gets when products.json does not mention it
    defaults = {}
    for key, field in FIELDS.items():
        if key not in REQUIRED_FIELDS:
            defaults[key] = Product._meta.get_field(field).get_default()

    for data in products:
        existing = saved_products.get(data['slug'])
        if existing and not force:
            continue
        save_product({**defaults, **data}, existing)
    return len(products)


# --- JSON -------------------------------------------------------------------------------------------------------


def sizes_json(product):
    return [{'size': row.size, 'stock': row.stock} for row in product.sizes.all()]


def product_json(product):
    data = {'_id': str(product.id)}
    for key, field in FIELDS.items():
        data[key] = getattr(product, field)
    data['sizes'] = sizes_json(product)
    data['stock'] = product.stock
    data['inStock'] = product.stock > 0
    data['createdAt'] = format_date(product.created_at)
    data['updatedAt'] = format_date(product.updated_at)
    return {key: value for key, value in data.items() if value is not None}


def short_product_json(product):
    """The few product fields shown next to a review or stock alert in the admin panel."""
    return {'_id': str(product.id), 'name': product.name, 'slug': product.slug, 'images': product.images}
