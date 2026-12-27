"""Checks the product details an admin sends. Every function returns the clean value or raises ApiError."""
import math

from core.errors import ApiError

BIGGEST_NUMBER = 10_000_000


# --- one value --------------------------------------------------------------------------------------------------


def check_text(value, label, required=False, limit=5000):
    if value is None:
        value = ''
    if not isinstance(value, str) or len(value) > limit:
        raise ApiError(400, f'{label} is not valid')
    if not required:
        return value

    value = value.strip()
    if not value:
        raise ApiError(400, f'{label} is required')
    return value


def check_whole_number(value, label, biggest=BIGGEST_NUMBER):
    error = ApiError(400, f'{label} must be a whole number, 0 or more')
    if isinstance(value, bool):
        raise error
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise error from None
    if not number.is_integer() or number < 0 or number > biggest:
        raise error
    return int(number)


def check_optional_number(value, label):
    """None when it was left empty."""
    if value is None or value == '':
        return None
    return check_whole_number(value, label)


def check_yes_no(value):
    return value is True or value == 'true'


def check_sort_order(value):
    error = ApiError(400, 'Sort order must be a number')
    try:
        number = float(value or 0)
    except (TypeError, ValueError):
        raise error from None
    if not math.isfinite(number):
        raise error
    return number


# --- lists ------------------------------------------------------------------------------------------------------


def check_list(value, label):
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > 100:
        raise ApiError(400, f'{label} is not valid')
    return value


def check_text_list(value, label, item_label, required=False, limit=5000):
    return [check_text(item, item_label, required, limit) for item in check_list(value, label)]


def check_dict(value, label):
    if not isinstance(value, dict):
        raise ApiError(400, f'{label} is not valid')
    return value


def without_none(data):
    return {key: value for key, value in data.items() if value is not None}


# --- the parts of a product -------------------------------------------------------------------------------------


def check_faqs(value):
    faqs = []
    for item in check_list(value, 'FAQs'):
        check_dict(item, 'FAQ')
        faqs.append({
            'q': check_text(item.get('q'), 'Question', required=True),
            'a': check_text(item.get('a'), 'Answer', required=True),
        })
    return faqs


def check_details(value):
    details = []
    for item in check_list(value, 'Details'):
        check_dict(item, 'Detail')
        details.append({
            'title': check_text(item.get('title'), 'Detail title', required=True),
            'body': check_text(item.get('body'), 'Detail text', required=True),
        })
    return details


def check_videos(value):
    videos = []
    for item in check_list(value, 'Videos'):
        check_dict(item, 'Video')
        videos.append({
            'src': check_text(item.get('src'), 'Video file', required=True),
            'poster': check_text(item.get('poster'), 'Poster'),
            'caption': check_text(item.get('caption'), 'Caption'),
        })
    return videos


def check_pack_options(value):
    packs = []
    for item in check_list(value, 'Pack options'):
        check_dict(item, 'Pack option')
        packs.append(without_none({
            'slug': check_text(item.get('slug'), 'Pack link', required=True),
            'label': check_text(item.get('label'), 'Pack label', required=True),
            'unitLabel': check_text(item.get('unitLabel'), 'Unit label'),
            'price': check_optional_number(item.get('price'), 'Pack price'),
            'image': check_text(item.get('image'), 'Pack image'),
        }))
    return packs


def check_size_guide(value):
    if not value:
        return None
    check_dict(value, 'Size guide')
    title = check_text(value.get('title'), 'Size guide title')
    note = check_text(value.get('note'), 'Size guide note')

    rows = []
    for item in check_list(value.get('rows'), 'Size guide rows'):
        check_dict(item, 'Size guide row')
        rows.append(without_none({
            'size': check_text(item.get('size'), 'Size', required=True),
            'minKg': check_optional_number(item.get('minKg'), 'Weight'),
            'maxKg': check_optional_number(item.get('maxKg'), 'Weight'),
        }))

    return {
        'title': title,
        'note': note,
        'rows': rows,
        'height': check_text(value.get('height'), 'Height'),
        'fitNote': check_text(value.get('fitNote'), 'Fit note'),
    }


def check_sizes(value):
    """The stock of each size."""
    sizes = []
    names = set()
    for item in check_list(value, 'Sizes'):
        check_dict(item, 'Size')
        name = check_text(item.get('size'), 'Size', required=True, limit=20)
        stock = check_whole_number(item.get('stock') or 0, 'Stock', biggest=1_000_000)
        sizes.append({'size': name, 'stock': stock})
        names.add(name)
    if len(names) != len(sizes):
        raise ApiError(400, 'Each size can only be listed once')
    return sizes


# --- the whole product ------------------------------------------------------------------------------------------


def check_field(key, value):
    """key is the name the API uses, like compareAtPrice."""
    if key == 'name':
        return check_text(value, 'Name', required=True, limit=200)
    if key == 'slug':
        return check_text(value, 'URL slug', required=True, limit=120).lower()
    if key == 'category':
        return check_text(value, 'Category', required=True, limit=100)
    if key == 'price':
        return check_whole_number(value, 'Price')
    if key == 'compareAtPrice':
        return check_optional_number(value, 'MRP') or None  # 0 means no MRP
    if key == 'sortOrder':
        return check_sort_order(value)
    if key in ('preorder', 'featured', 'active'):
        return check_yes_no(value)

    if key == 'tagline':
        return check_text(value, 'Tagline')
    if key == 'description':
        return check_text(value, 'Description', limit=20000)
    if key == 'unitNote':
        return check_text(value, 'Unit note')
    if key == 'color':
        return check_text(value, 'Colour')
    if key == 'packLabel':
        return check_text(value, 'Pack label')
    if key == 'modelNote':
        return check_text(value, 'Model note')

    if key == 'collections':
        return check_text_list(value, 'Collections', 'Collection', required=True, limit=100)
    if key == 'images':
        return check_text_list(value, 'Images', 'Image', required=True)
    if key == 'swatchImages':
        return check_text_list(value, 'Swatches', 'Swatch')
    if key == 'highlights':
        return check_text_list(value, 'Highlights', 'Highlight')

    if key in ('faqs', 'returnsFaqs'):
        return check_faqs(value)
    if key == 'details':
        return check_details(value)
    if key == 'videos':
        return check_videos(value)
    if key == 'packOptions':
        return check_pack_options(value)
    if key == 'sizeGuide':
        return check_size_guide(value)
    raise ValueError(f'No check for {key}')
