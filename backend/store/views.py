"""Public API used by the storefront, plus the built pages in production."""
import hashlib
import hmac
import json
import logging
import re
import secrets
import time
import uuid
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import FileResponse
from django.utils._os import safe_join
from django.utils.timezone import now

from . import razorpay, shiprocket
from .catalog import COLLECTIONS, iso, review_summary, with_ratings
from .http import ApiError, RateLimit, body, email_address, page_number, text
from .models import Order, OrderItem, Product, ReturnRequest, Review, StockAlert, Subscriber
from .orders import SoldOut, apply_tracking, mark_paid, order_json, release_unpaid, reserve, restock, sync_tracking
from .services import ServiceError

log = logging.getLogger('store')
PIN = re.compile(r'[1-9]\d{5}')
RETURN_WINDOW = timedelta(days=7)
limits = {name: RateLimit() for name in ('orders', 'payment', 'reviews', 'notify', 'returns', 'subscribe')}
delivery_limit = RateLimit(limit=20, minutes=1)


def uuid_or_none(value):
    try:
        return uuid.UUID(value)
    except (TypeError, ValueError, AttributeError):
        return None


# --- products ---------------------------------------------------------------------------------------------------


def products(request):
    found = Product.objects.filter(active=True)
    collection, category = text(request.GET.get('collection')), text(request.GET.get('category'))
    if collection and collection != 'all':
        found = found.filter(collections__contains=[collection])
    if category:
        found = found.filter(category=category)
    if request.GET.get('featured') == 'true':
        found = found.filter(featured=True)
    for word in text(request.GET.get('q')).split()[:8]:  # every word has to match somewhere
        found = found.filter(
            Q(name__icontains=word) | Q(tagline__icontains=word) | Q(category__icontains=word) | Q(color__icontains=word) | Q(pack_label__icontains=word)
        )
    return with_ratings(found)


def categories(_request):
    return sorted(set(Product.objects.filter(active=True).values_list('category', flat=True)))


def _product(slug):
    found = Product.objects.filter(slug=slug, active=True).first()
    if not found:
        raise ApiError(404, 'Product not found')
    return found


def product(_request, slug):
    return with_ratings(Product.objects.filter(pk=_product(slug).pk))[0]


def collection(_request, handle):
    found = next((c for c in COLLECTIONS if c['handle'] == handle), None)
    if not found:
        raise ApiError(404, 'Collection not found')
    rows = Product.objects.filter(active=True)
    if handle != 'all':
        rows = rows.filter(collections__contains=[handle])
    return {'handle': handle, 'title': found['title'], 'description': found.get('description', ''), 'products': with_ratings(rows)}


# --- reviews ----------------------------------------------------------------------------------------------------

PAGE_SIZE = 10
SORTS = {'highest': ['-rating', '-created_at', 'id'], 'lowest': ['rating', '-created_at', 'id']}


def reviews(request, slug):
    """ZORO's own reviews, or with ?from=parent the parent brand's. The two are never mixed or averaged together."""
    item, page = _product(slug), page_number(request.GET.get('page'))
    source = 'parent' if request.GET.get('from') == 'parent' else ''
    everything = Review.objects.filter(product=item)
    found = everything.filter(status='approved', source=source)
    q = text(request.GET.get('q'))
    if q:
        found = found.filter(Q(title__icontains=q) | Q(body__icontains=q) | Q(name__icontains=q))
    total = found.count()
    rows = found.order_by(*SORTS.get(request.GET.get('sort'), ['-created_at', 'id']))[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]
    return {
        **review_summary(item, source),
        'parentCount': everything.filter(status='approved', source='parent').count(),
        'notShown': everything.filter(source='parent').exclude(status='approved').count() if source else 0,
        'reviews': [
            {'_id': str(r.id), 'name': r.name, 'rating': r.rating, 'title': r.title, 'body': r.body, 'size': r.size, 'verified': r.verified, 'source': r.source, 'photos': r.photos, 'createdAt': iso(r.created_at)}
            for r in rows
        ],
        'page': page,
        'pages': max(1, -(-total // PAGE_SIZE)),
    }


def create_review(request, slug):
    """Held until an admin approves it."""
    limits['reviews'].check(request)
    item, data = _product(slug), body(request)
    name, email, title = text(data.get('name'), 60), email_address(data.get('email')), text(data.get('title'), 120)
    review, size, rating = text(data.get('body'), 2000), text(data.get('size'), 20), data.get('rating')
    if not name:
        raise ApiError(400, 'Please enter your name (up to 60 characters)')
    if not email:
        raise ApiError(400, 'Please enter a valid email address')
    if type(rating) is not int or not 1 <= rating <= 5:
        raise ApiError(400, 'Please choose a rating from 1 to 5')
    if data.get('title') and not title:
        raise ApiError(400, 'Please keep the title under 120 characters')
    if not review:
        raise ApiError(400, 'Please write a review (up to 2000 characters)')
    if size and not item.sizes.filter(size=size).exists():
        raise ApiError(400, 'Please choose a valid size')
    bought = OrderItem.objects.filter(product=item, order__customer_email=email).exclude(order__status='cancelled').exists()
    Review.objects.create(product=item, name=name, email=email, rating=rating, title=title, body=review, size=size, verified=bought)
    return 201, {'message': 'Thank you! Your review will appear once it has been approved.'}


# --- checkout ---------------------------------------------------------------------------------------------------

# Anyone holding an order number can view the order, so it must not be guessable (60 random bits).
ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'


def _obj(value):
    return value if isinstance(value, dict) else {}


def _contact(data):
    c, a = _obj(data.get('customer')), _obj(data.get('shippingAddress'))
    given = [(c.get('name'), 100), (a.get('line1'), 200), (a.get('line2'), 200), (a.get('city'), 100)]
    if any(isinstance(v, str) and len(v.strip()) > limit for v, limit in given):
        raise ApiError(400, 'Your name or address is too long. Please shorten it')
    fields = {
        'customer_name': ' '.join(text(c.get('name'), 100).split()),
        'customer_email': email_address(c.get('email')),
        'customer_phone': re.sub(r'^(91|0)(?=\d{10}$)', '', re.sub(r'[^0-9]', '', text(c.get('phone'), 20))),
        'line1': text(a.get('line1'), 200),
        'line2': text(a.get('line2'), 200),
        'city': text(a.get('city'), 100),
        'state': text(a.get('state'), 100),
        'pincode': re.sub(r'\s', '', text(a.get('pincode'), 10)),
    }
    if not fields['customer_name']:
        raise ApiError(400, 'Please enter your name')
    if not fields['customer_email']:
        raise ApiError(400, 'Please enter a valid email address')
    if not re.fullmatch(r'[6-9][0-9]{9}', fields['customer_phone']):
        raise ApiError(400, 'Please enter a valid 10-digit mobile number')
    if not (fields['line1'] and fields['city'] and fields['state']):
        raise ApiError(400, 'Please enter your full delivery address')
    if not re.fullmatch(r'[1-9][0-9]{5}', fields['pincode']):
        raise ApiError(400, 'Please enter a valid 6-digit PIN code')
    return fields


def _cart(items):
    """{(product id, size): quantity}, with duplicate lines merged."""
    if not isinstance(items, list) or not items:
        raise ApiError(400, 'Your cart is empty')
    if len(items) > 50:
        raise ApiError(400, 'Your cart has too many items')
    lines = {}
    for item in map(_obj, items):
        product_id, size, quantity = uuid_or_none(item.get('productId')), text(item.get('size'), 20), item.get('quantity')
        if not product_id:
            raise ApiError(400, 'A product in your cart is no longer available')
        if not size:
            raise ApiError(400, 'Please select a size')
        if type(quantity) is not int or quantity < 1:
            raise ApiError(400, 'Invalid quantity')
        lines[product_id, size] = lines.get((product_id, size), 0) + quantity
        if lines[product_id, size] > settings.MAX_QUANTITY:
            raise ApiError(400, f'You can order up to {settings.MAX_QUANTITY} of each size')
    return lines


def _with_checkout(order):
    """Adds what the browser needs to open Razorpay while a payment is outstanding."""
    data = order_json(order)
    if order.status == 'payment_pending' and razorpay.enabled():
        data['checkout'] = {'key': settings.RAZORPAY_KEY_ID, 'orderId': order.razorpay_order_id, 'amount': order.total * 100}
    return data


def create_order(request):
    """Prices are always taken from the database, never from the browser."""
    limits['orders'].check(request)
    data = body(request)
    lines, contact = _cart(data.get('items')), _contact(data)
    method = 'prepaid' if data.get('paymentMethod') == 'prepaid' else 'cod'
    # Without Razorpay, prepaid orders are paid over WhatsApp and an admin marks them paid.
    via_razorpay = method == 'prepaid' and razorpay.enabled()

    # A retry after a dropped connection gets the order that was already created.
    key = text(data.get('checkoutKey'), 64) or None
    existing = key and Order.objects.filter(checkout_key=key).first()
    if existing:
        return _with_checkout(existing)

    found = {p.id: p for p in Product.objects.filter(id__in=[pid for pid, _ in lines], active=True).prefetch_related('sizes')}
    items = []
    for (product_id, size), quantity in lines.items():
        p = found.get(product_id)
        if not p:
            raise ApiError(400, 'A product in your cart is no longer available')
        stock = next((s.stock for s in p.sizes.all() if s.size == size), None)
        if stock is None:
            raise ApiError(400, f'{p.name} is not available in size {size}')
        if stock < quantity:
            raise ApiError(409, f"{f'Only {stock} left of' if stock else 'Sold out:'} {p.name}, size {size}")
        items.append(OrderItem(product_id=p.id, name=p.name, slug=p.slug, image=(p.images or [''])[0], size=size, price=p.price, quantity=quantity))

    subtotal = sum(i.price * i.quantity for i in items)
    fee = settings.COD_FEE if method == 'cod' else 0
    order = Order(
        number='ZR' + ''.join(secrets.choice(ALPHABET) for _ in range(12)), checkout_key=key, payment_method=method, cod_fee=fee,
        status='payment_pending' if via_razorpay else 'placed', subtotal=subtotal, total=subtotal + fee, **contact,
    )
    try:
        reserve(items)
    except SoldOut as err:
        raise ApiError(409, f'{err.args[0].name}, size {err.args[0].size} just sold out') from None

    try:
        if via_razorpay:
            order.razorpay_order_id = razorpay.create_order(order)['id']
        with transaction.atomic():
            order.save(force_insert=True)
            for i in items:
                i.order = order
            OrderItem.objects.bulk_create(items)
    except Exception as err:
        restock(items)
        first = key and isinstance(err, IntegrityError) and Order.objects.filter(checkout_key=key).first()
        if first:
            return _with_checkout(first)
        if isinstance(err, ServiceError):
            log.warning('%s', err)
            raise ApiError(502, 'We could not start the payment. Please try again or choose cash on delivery') from None
        raise
    return 201, _with_checkout(order)


def _order(number):
    found = Order.objects.filter(number=number.upper()).first()
    if not found:
        raise ApiError(404, 'Order not found')
    return found


def order(_request, number):
    found = _order(number)
    return _with_checkout(release_unpaid(found) if found.status == 'payment_pending' else sync_tracking(found))


def confirm_payment(request, number):
    """{paymentId, signature}: called by the browser after Razorpay succeeds."""
    limits['payment'].check(request)
    found, data = _order(number), body(request)
    valid = razorpay.valid_checkout(found.razorpay_order_id, text(data.get('paymentId'), 64), text(data.get('signature'), 128))
    if not found.razorpay_order_id or not valid:
        raise ApiError(400, 'We could not verify this payment')
    try:
        return _with_checkout(mark_paid(found.razorpay_order_id))
    except ServiceError as err:
        log.warning('%s', err)
        raise ApiError(502, 'We are still confirming your payment. Refresh your order page in a minute') from None


# --- shop info, alerts, returns, newsletter ---------------------------------------------------------------------


def shop(_request):
    return {'onlinePayment': razorpay.enabled(), 'codFee': settings.COD_FEE, 'maxQuantity': settings.MAX_QUANTITY, 'deliveryCheck': shiprocket.enabled()}


_estimates = {}  # pincode -> (time, result)


def delivery(request, pincode):
    delivery_limit.check(request)
    if not PIN.fullmatch(pincode):
        raise ApiError(400, 'Please enter a valid 6-digit PIN code')
    if not shiprocket.enabled():
        raise ApiError(503, 'Delivery estimates are not available yet')
    saved = _estimates.get(pincode)
    if saved and time.time() - saved[0] < 6 * 3600:
        return saved[1]
    try:
        result = shiprocket.check_pincode(pincode)
    except ServiceError as err:
        log.warning('%s', err)
        raise ApiError(503, 'Delivery estimates are not available right now') from None
    if len(_estimates) > 5000:
        _estimates.clear()
    _estimates[pincode] = (time.time(), result)
    return result


def notify(request):
    limits['notify'].check(request)
    data = body(request)
    email, size, product_id = email_address(data.get('email')), text(data.get('size'), 20), uuid_or_none(data.get('productId'))
    if not email:
        raise ApiError(400, 'Please enter a valid email address')
    if not size:
        raise ApiError(400, 'Please select a size')
    item = product_id and Product.objects.filter(id=product_id, active=True).first()
    if not item:
        raise ApiError(404, 'Product not found')
    row = item.sizes.filter(size=size).first()
    if not row:
        raise ApiError(400, 'That size is not available for this product')
    if row.stock > 0:
        raise ApiError(409, f'Size {size} is in stock right now')
    StockAlert.objects.get_or_create(product=item, size=size, email=email)
    return {'message': f"You're on the list for size {size}."}


def subscribe(request):
    limits['subscribe'].check(request)
    email = email_address(body(request).get('email'))
    if not email:
        raise ApiError(400, 'Please enter a valid email address')
    Subscriber.objects.get_or_create(email=email)
    return {'message': "You're subscribed — welcome to ZORO!"}


def create_return(request):
    limits['returns'].check(request)
    data = body(request)
    number, email, kind = text(data.get('orderNumber'), 40).upper(), email_address(data.get('email')), text(data.get('type'))
    size = text(data.get('exchangeSize'), 20) if kind == 'exchange' else ''
    reason, details = text(data.get('reason'), 200), text(data.get('details'), 2000)
    if not number or not email:
        raise ApiError(400, 'Please enter your order number and email')
    if kind not in ('return', 'exchange'):
        raise ApiError(400, 'Please choose return or exchange')
    if kind == 'exchange' and not size:
        raise ApiError(400, 'Please choose the size you want instead')
    if not reason:
        raise ApiError(400, 'Please tell us the reason (up to 200 characters)')
    if data.get('details') and not details:
        raise ApiError(400, 'Please keep the details under 2000 characters')

    with transaction.atomic():  # the lock stops a double click from opening two requests
        found = Order.objects.select_for_update().filter(number=number, customer_email=email).first()
        # Same answer for an unknown order and a wrong email, so order numbers can't be probed.
        if not found:
            raise ApiError(404, "We couldn't find an order with that number and email")
        if found.status != 'delivered':
            raise ApiError(400, 'Returns can be requested once the order has been delivered')
        if now() - (found.delivered_at or found.updated_at) > RETURN_WINDOW:
            raise ApiError(400, 'The 7-day return window for this order has closed')
        if size and not Product.objects.filter(orderitem__order=found, sizes__size=size).exists():
            raise ApiError(400, 'That size is not available for the items in this order')
        if ReturnRequest.objects.filter(order=found, status__in=['requested', 'approved']).exists():
            raise ApiError(409, 'There is already an open request for this order')
        ReturnRequest.objects.create(order=found, email=email, type=kind, exchange_size=size, reason=reason, details=details)
    return 201, {'message': f"We've received your {kind} request and will contact you about the next step."}


# --- webhooks ---------------------------------------------------------------------------------------------------


def payment_webhook(request):
    """Razorpay events payment.captured, payment.authorized and order.paid."""
    if not razorpay.valid_webhook(request.body, request.headers.get('X-Razorpay-Signature')):
        raise ApiError(400, 'Invalid signature')
    payment = _obj(_obj(_obj(json.loads(request.body)).get('payload')).get('payment'))
    razorpay_order_id = _obj(payment.get('entity')).get('order_id')
    # The event is only a hint: mark_paid asks Razorpay for the real payment state. If that fails, Razorpay retries.
    if isinstance(razorpay_order_id, str):
        mark_paid(razorpay_order_id)
    return {'ok': True}


def courier_webhook(request):
    """Shiprocket tracking updates."""
    expected, given = settings.SHIPROCKET_WEBHOOK_TOKEN, request.headers.get('X-Api-Key') or ''
    if not expected or not hmac.compare_digest(hashlib.sha256(expected.encode()).digest(), hashlib.sha256(given.encode()).digest()):
        raise ApiError(401, 'Invalid key')
    data = body(request)
    awb = str(data.get('awb') or '')
    found = awb and Order.objects.filter(awb=awb).first()
    if found:
        apply_tracking(found, shiprocket.from_webhook(data))
    return {'ok': True}


# --- files and pages --------------------------------------------------------------------------------------------


def api_not_found(_request):
    raise ApiError(404, 'Not found')


def _file(folder, name):
    try:
        path = Path(safe_join(folder, name))
    except (ValueError, SuspiciousFileOperation):
        return None
    return path if path.is_file() else None


def image(_request, name):
    """Admin uploads (added while running) first, then the images that ship with the code."""
    path = name.startswith('products/') and _file(settings.UPLOAD_DIR, name[len('products/'):]) or _file(settings.IMAGES_DIR, name)
    if not path:
        raise ApiError(404, 'Not found')
    return FileResponse(path.open('rb'), headers={'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff'})


def page(request):
    """The React apps handle their own routes, so any page address gets index.html."""
    dist = settings.ADMIN_DIST if re.match(r'/admin(/|$)', request.path) else settings.STORE_DIST
    index = dist / 'index.html'
    if request.method not in ('GET', 'HEAD') or '.' in request.path.rsplit('/', 1)[-1] or not index.is_file():
        raise ApiError(404, 'Not found')
    return FileResponse(index.open('rb'), content_type='text/html; charset=utf-8', headers={'Cache-Control': 'no-cache'})
