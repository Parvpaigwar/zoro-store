"""Imports customer reviews from a CSV export. Start reading at preview() and save().

The parent brand's are stored with source='parent', so the store shows them apart from ZORO's own reviews and labels them.
Those from ZORO's offline store are ordinary ZORO reviews: they wait for an admin's approval like any other.
"""
import csv
import hashlib
import io
import re
from datetime import datetime, timezone

from django.db import transaction
from django.utils.timezone import now

from core.errors import ApiError
from store.models import Product, Review

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10000

# Our column: names used by common review apps' exports.
COLUMNS = {
    'product': ('product_handle', 'handle', 'product'),
    'rating': ('rating', 'review_score', 'stars'),
    'title': ('title', 'review_title'),
    'body': ('body', 'review', 'review_content', 'content'),
    'date': ('review_date', 'date', 'created_at'),
    'name': ('reviewer_name', 'name', 'author', 'nickname'),
    'photos': ('picture_urls', 'photo_url', 'photos', 'images'),
    'size': ('size',),
}
REQUIRED_COLUMNS = ('product', 'rating', 'body', 'date', 'name')
OTHER_BRAND = re.compile(r'minks', re.I)


def preview(file):
    """What is in the file, without saving anything."""
    reviews, errors = read_reviews(file)
    handles = {review['product'] for review in reviews.values()}
    products = Product.objects.in_bulk(handles, field_name='slug')
    return make_summary(reviews, errors, products)


@transaction.atomic
def save(file, choices, show_people, source):
    """Saves the reviews. Importing the same file again updates them instead of adding them twice.

    choices: product in the file -> our product's slug, or '' to leave those reviews out.
    source: 'parent', or '' for ZORO's own.
    """
    reviews, errors = read_reviews(file)
    chosen_products = find_chosen_products(reviews, choices)
    reviews = {key: review for key, review in reviews.items() if chosen_products[review['product']]}

    # Reviews that an earlier import already saved
    old_rows = {}
    for row in Review.objects.select_for_update().filter(import_key__in=list(reviews)):
        if row.source != source:
            raise ApiError(400, 'Some of these reviews were already imported as the other type. Remove those first.')
        old_rows[row.import_key] = row

    new = []
    changed = []
    for key, review in reviews.items():
        row = old_rows.get(key)
        if row:
            changed.append(row)  # keeps the status an admin gave it
        else:
            row = Review(import_key=key, source=source, status=first_status(review, source))
            new.append(row)
        row.product = chosen_products[review['product']]
        row.rating = review['rating']
        row.title = review['title']
        row.body = review['body']
        row.size = review['size']
        row.name = 'Customer'
        row.photos = []
        if show_people:
            row.name = review['name'] or 'Customer'
            row.photos = review['photos']

    # Save them in a few big queries
    Review.objects.bulk_create(new, batch_size=500)
    for row in new:
        row.created_at = reviews[row.import_key]['date']  # creating a row always sets today's date
    Review.objects.bulk_update(new, ['created_at'], batch_size=500)
    Review.objects.bulk_update(changed, ['product', 'name', 'photos', 'size'], batch_size=500)

    summary = make_summary(reviews, errors, chosen_products)
    summary['added'] = len(new)
    summary['updated'] = len(changed)
    return summary


def find_chosen_products(reviews, choices):
    """Returns {product in the file: our product, or None to leave it out}."""
    slugs = {slug for slug in choices.values() if isinstance(slug, str)}
    products = Product.objects.in_bulk(slugs, field_name='slug')

    chosen = {}
    for handle in {review['product'] for review in reviews.values()}:
        slug = choices.get(handle)
        if slug == '':
            chosen[handle] = None
        elif isinstance(slug, str) and slug in products:
            chosen[handle] = products[slug]
        else:
            raise ApiError(400, f'Choose a product for "{handle}"')
    return chosen


def first_status(review, source):
    if source != 'parent':
        return 'pending'
    # Never reworded: a parent review that names another brand is held back whole, and counted on the product page.
    if names_other_brand(review):
        return 'rejected'
    return 'approved'


def names_other_brand(review):
    text = ' '.join([review['name'], review['title'], review['body']])
    return bool(OTHER_BRAND.search(text))


# --- reading the file -------------------------------------------------------------------------------------------


def read_reviews(file):
    """Returns ({key: review}, errors). The key is made from the content, so repeated rows count once."""
    reviews = {}
    errors = []
    for line_number, row in read_rows(file):
        date = read_date(row['date'])
        rating = read_rating(row['rating'])
        problem = find_problem(row, date, rating)
        if problem:
            errors.append({'row': line_number, 'message': problem})
            continue
        key = make_key(row)
        reviews[key] = {**row, 'date': date, 'rating': rating, 'photos': read_photos(row['photos'])}
    return reviews, errors


def read_rows(file):
    """Returns [(line number, {our column: text})] without the empty lines."""
    table = read_table(file)
    positions = find_columns(table[0])

    rows = []
    for line_number, cells in enumerate(table[1:], start=2):
        is_empty = not any(cell.strip() for cell in cells)
        if is_empty:
            continue
        row = {}
        for column, position in positions.items():
            row[column] = ''
            if position is not None and position < len(cells):
                row[column] = cells[position].strip()
        rows.append((line_number, row))
    return rows


def read_table(file):
    if not file:
        raise ApiError(400, 'Choose a CSV file')
    if file.size > MAX_BYTES:
        raise ApiError(400, 'The file can be up to 5 MB')

    not_readable = ApiError(400, 'This is not a readable CSV file. Save it as "CSV UTF-8" and try again.')
    try:
        content = file.read().decode('utf-8-sig')
        table = list(csv.reader(io.StringIO(content, newline=''), strict=True))
    except (ValueError, csv.Error):
        raise not_readable from None
    if '\0' in content:
        raise not_readable

    if len(table) < 2:
        raise ApiError(400, 'The file has no reviews')
    if len(table) > MAX_ROWS + 1:
        raise ApiError(400, f'The file can have up to {MAX_ROWS} reviews')
    return table


def find_columns(first_line):
    """Returns {our column: its position in the file, or None}."""
    headers = [re.sub(r'\W+', '_', header.strip().lower()) for header in first_line]

    positions = {}
    for column, names in COLUMNS.items():
        positions[column] = None
        for name in names:
            if name in headers:
                positions[column] = headers.index(name)
                break

    missing = [COLUMNS[column][0] for column in REQUIRED_COLUMNS if positions[column] is None]
    if missing:
        raise ApiError(400, f'Missing columns: {", ".join(missing)}')
    return positions


def read_date(value):
    """None when it is not a date, or in the future."""
    value = re.sub(r'\s*UTC$', '+00:00', value)
    try:
        date = datetime.fromisoformat(value)
    except ValueError:
        return None
    if not date.tzinfo:
        date = date.replace(tzinfo=timezone.utc)
    if date > now():
        return None
    return date


def read_rating(value):
    """Accepts 5 and 5.0. None when it is not 1 to 5."""
    match = re.fullmatch(r'([1-5])(\.0+)?', value)
    if not match:
        return None
    return int(match[1])


def read_photos(value):
    """Up to 5 https links."""
    links = re.split(r'[\s,;|]+', value)
    photos = [link for link in links if re.fullmatch(r'https://[^\s"\'<>]{4,1000}', link)]
    return photos[:5]


def find_problem(row, date, rating):
    """What is wrong with a row. '' when it is fine."""
    if row['body'].upper().startswith('EXAMPLE'):
        return 'example row, replace it with a real review'
    if not row['product']:
        return 'no product'
    if not rating:
        return 'rating must be 1 to 5'
    if not date:
        return 'date must look like 2026-01-31'
    if len(row['body']) > 5000:
        return 'text is too long'
    for column in ('title', 'name', 'size', 'product'):
        if len(row[column]) > 300:
            return 'text is too long'
    return ''


def make_key(row):
    """Don't change this: the reviews already imported are recognised by it."""
    parts = [row['product'], row['name'], row['date'], row['rating'], row['title'], row['body']]
    return hashlib.sha256('\x1f'.join(parts).encode()).hexdigest()


# --- summary for the admin --------------------------------------------------------------------------------------


def make_summary(reviews, errors, chosen_products):
    ratings = {}  # product in the file -> its ratings
    photo_count = 0
    held_back = 0
    for review in reviews.values():
        ratings.setdefault(review['product'], []).append(review['rating'])
        photo_count += len(review['photos'])
        if names_other_brand(review):
            held_back += 1

    products = []
    for handle in sorted(ratings):
        product = chosen_products.get(handle)
        numbers = ratings[handle]
        products.append({
            'handle': handle,
            'count': len(numbers),
            'average': round(sum(numbers) / len(numbers), 1),
            'slug': product.slug if product else '',
        })

    return {
        'total': len(reviews),
        'products': products,
        'heldBack': held_back,
        'photos': photo_count,
        'errors': errors[:20],
        'errorCount': len(errors),
    }
