"""Imports customer reviews from a CSV export.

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

from .http import ApiError
from .models import Product, Review

MAX_BYTES, MAX_ROWS = 5 * 1024 * 1024, 10000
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
OTHER_BRAND = re.compile(r'minks', re.I)


def _date(value):
    try:
        found = datetime.fromisoformat(re.sub(r'\s*UTC$', '+00:00', value))
    except ValueError:
        return None
    found = found if found.tzinfo else found.replace(tzinfo=timezone.utc)
    return found if found <= now() else None


def _read(upload):
    if not upload:
        raise ApiError(400, 'Choose a CSV file')
    if upload.size > MAX_BYTES:
        raise ApiError(400, 'The file can be up to 5 MB')
    try:
        content = upload.read().decode('utf-8-sig')
        if '\0' in content:
            raise ValueError
        table = list(csv.reader(io.StringIO(content, newline=''), strict=True))
    except (ValueError, csv.Error):
        raise ApiError(400, 'This is not a readable CSV file. Save it as "CSV UTF-8" and try again.') from None
    if len(table) < 2:
        raise ApiError(400, 'The file has no reviews')
    if len(table) > MAX_ROWS + 1:
        raise ApiError(400, f'The file can have up to {MAX_ROWS} reviews')
    headers = [re.sub(r'\W+', '_', h.strip().lower()) for h in table[0]]
    index = {key: next((headers.index(n) for n in names if n in headers), None) for key, names in COLUMNS.items()}
    missing = [COLUMNS[key][0] for key in ('product', 'rating', 'body', 'date', 'name') if index[key] is None]
    if missing:
        raise ApiError(400, f'Missing columns: {", ".join(missing)}')
    for number, cells in enumerate(table[1:], 2):
        if any(c.strip() for c in cells):
            yield number, {key: cells[i].strip() if i is not None and i < len(cells) else '' for key, i in index.items()}


def _parse(upload):
    """Valid rows by key (so repeated rows count once), and what is wrong with the others."""
    rows, errors = {}, []
    for number, r in _read(upload):
        date, rating = _date(r['date']), re.fullmatch(r'([1-5])(\.0+)?', r['rating'])
        problem = (
            'example row, replace it with a real review' if r['body'].upper().startswith('EXAMPLE')
            else 'no product' if not r['product']
            else 'rating must be 1 to 5' if not rating
            else 'date must look like 2026-01-31' if not date
            else 'text is too long' if len(r['body']) > 5000 or max(len(r[k]) for k in ('title', 'name', 'size', 'product')) > 300
            else ''
        )
        if problem:
            errors.append({'row': number, 'message': problem})
            continue
        key = hashlib.sha256('\x1f'.join(r[k] for k in ('product', 'name', 'date', 'rating', 'title', 'body')).encode()).hexdigest()
        photos = [u for u in re.split(r'[\s,;|]+', r['photos']) if re.fullmatch(r'https://[^\s"\'<>]{4,1000}', u)][:5]
        rows[key] = {**r, 'date': date, 'rating': int(rating[1]), 'photos': photos}
    return rows, errors


def _summary(rows, errors, chosen):
    groups = {}
    for r in rows.values():
        groups.setdefault(r['product'], []).append(r['rating'])
    return {
        'total': len(rows),
        'products': [
            {'handle': h, 'count': len(n), 'average': round(sum(n) / len(n), 1), 'slug': chosen[h].slug if chosen.get(h) else ''}
            for h, n in sorted(groups.items())
        ],
        'heldBack': sum(_names_other_brand(r) for r in rows.values()),
        'photos': sum(len(r['photos']) for r in rows.values()),
        'errors': errors[:20],
        'errorCount': len(errors),
    }


def _names_other_brand(r):
    return bool(OTHER_BRAND.search(' '.join((r['name'], r['title'], r['body']))))


def preview(upload):
    rows, errors = _parse(upload)
    products = Product.objects.in_bulk({r['product'] for r in rows.values()}, field_name='slug')
    return _summary(rows, errors, products)


@transaction.atomic
def save(upload, choices, show_people, source):
    """choices: product handle in the file -> our product's slug, or '' to leave those reviews out. source: 'parent', or '' for ZORO's own."""
    rows, errors = _parse(upload)
    products = Product.objects.in_bulk({s for s in choices.values() if isinstance(s, str)}, field_name='slug')
    chosen = {}
    for handle in {r['product'] for r in rows.values()}:
        slug = choices.get(handle)
        if slug != '' and slug not in products:
            raise ApiError(400, f'Choose a product for "{handle}"')
        chosen[handle] = products.get(slug)
    rows = {k: r for k, r in rows.items() if chosen[r['product']]}
    old = {r.import_key: r for r in Review.objects.select_for_update().filter(import_key__in=list(rows))}
    if any(r.source != source for r in old.values()):
        raise ApiError(400, 'Some of these reviews were already imported as the other type. Remove those first.')
    new, changed = [], []
    for key, r in rows.items():
        review = old.get(key)
        if review:
            changed.append(review)  # keeps the status an admin gave it
        else:
            # Never reworded: a parent review that names another brand is held back whole, and counted on the product page.
            status = 'pending' if not source else 'rejected' if _names_other_brand(r) else 'approved'
            review = Review(import_key=key, source=source, status=status)
            new.append(review)
        review.product, review.rating, review.title, review.body, review.size = chosen[r['product']], r['rating'], r['title'], r['body'], r['size']
        review.name = (r['name'] if show_people else '') or 'Customer'
        review.photos = r['photos'] if show_people else []
    Review.objects.bulk_create(new, batch_size=500)
    for review in new:  # creating a row always sets today's date
        review.created_at = rows[review.import_key]['date']
    Review.objects.bulk_update(new, ['created_at'], batch_size=500)
    Review.objects.bulk_update(changed, ['product', 'name', 'photos', 'size'], batch_size=500)
    return {**_summary(rows, errors, chosen), 'added': len(new), 'updated': len(changed)}
