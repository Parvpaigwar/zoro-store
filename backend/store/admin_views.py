"""API behind the admin panel. Every view except login needs a signed-in admin."""
import functools
import json
import math
import re
import secrets
import time
from datetime import timedelta

import jwt
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.utils.timezone import now

from . import cloudinary, review_import, shiprocket
from .catalog import iso, product_json, save_product
from .http import ApiError, RateLimit, body, email_address, page_number, text
from .models import Admin, Order, Product, ReturnRequest, Review, StockAlert
from .orders import close, mark_delivered, order_json, refund, ship, sync_tracking
from .services import ServiceError
from .views import uuid_or_none

login_limit = RateLimit(limit=10, message='Too many sign-in attempts. Try again in 15 minutes.')


def signed_in(view, role=None):
    @functools.wraps(view)
    def checked(request, **params):
        scheme, _, token = request.headers.get('Authorization', '').partition(' ')
        if scheme != 'Bearer' or not token:
            raise ApiError(401, 'Not signed in')
        try:
            claims = jwt.decode(token, settings.JWT_SECRET, algorithms=['HS256'], options={'require': ['exp', 'sub']})
        except jwt.InvalidTokenError:
            raise ApiError(401, 'Session expired — please sign in again') from None
        # Read the admin on each request, so disabling an account works immediately.
        request.admin = Admin.objects.filter(pk=uuid_or_none(claims['sub']), active=True).first()
        if not request.admin:
            raise ApiError(401, 'Account disabled')
        if role and request.admin.role != role:
            raise ApiError(403, 'Not allowed')
        try:
            return view(request, **params)
        except ServiceError as err:  # courier and payment errors are useful to the admin
            raise ApiError(502, str(err)) from None

    return checked


superadmin = functools.partial(signed_in, role='superadmin')


def find(model, pk, name):
    found = model.objects.filter(pk=uuid_or_none(pk)).first()
    if not found:
        raise ApiError(404, f'{name} not found')
    return found


def _password(value, label='Password'):
    if not isinstance(value, str) or not settings.MIN_PASSWORD_LENGTH <= len(value):
        raise ApiError(400, f'{label} must be at least {settings.MIN_PASSWORD_LENGTH} characters')
    return value


def _status(request, model):
    status = body(request).get('status')
    if status not in model.STATUSES:
        raise ApiError(400, 'Invalid status')
    return status


def _by_status(request, model, rows):
    status = request.GET.get('status')
    return (rows.filter(status=status) if status in model.STATUSES else rows)[:500]


# --- sign-in and team -------------------------------------------------------------------------------------------


def admin_json(a):
    data = {'_id': str(a.id), 'name': a.name, 'email': a.email, 'role': a.role, 'active': a.active, 'createdAt': iso(a.created_at)}
    return {**data, 'lastLoginAt': iso(a.last_login_at)} if a.last_login_at else data


def login(request):
    login_limit.check(request)
    data = body(request)
    email, password = data.get('email'), data.get('password')
    if not isinstance(email, str) or not isinstance(password, str):
        raise ApiError(400, 'Email and password are required')
    admin = Admin.objects.filter(email=email.strip().lower(), active=True).first()
    if not admin:
        make_password(password)  # takes as long as a real check, so emails can't be probed
    if not admin or not admin.check_password(password):
        raise ApiError(401, 'Incorrect email or password')
    admin.last_login_at = now()
    admin.save()
    claims = {'sub': str(admin.id), 'role': admin.role, 'exp': now() + settings.JWT_LIFETIME}
    return {'token': jwt.encode(claims, settings.JWT_SECRET, algorithm='HS256'), 'admin': admin_json(admin)}


@signed_in
def me(request):
    return admin_json(request.admin)


@signed_in
def change_password(request):
    data = body(request)
    new, current = _password(data.get('newPassword'), 'New password'), data.get('currentPassword')
    if not isinstance(current, str) or not request.admin.check_password(current):
        raise ApiError(400, 'Current password is incorrect')
    request.admin.set_password(new)
    request.admin.save()
    return {'ok': True}


@superadmin
def admins(_request):
    return [admin_json(a) for a in Admin.objects.all()]


@superadmin
def create_admin(request):
    data = body(request)
    name, email, role = text(data.get('name'), 100), email_address(data.get('email')), data.get('role', 'admin')
    if not name or not email:
        raise ApiError(400, 'A name and a valid email are required')
    if role not in Admin.ROLES:
        raise ApiError(400, 'Invalid role')
    admin = Admin(name=name, email=email, role=role)
    admin.set_password(_password(data.get('password')))
    try:
        with transaction.atomic():
            admin.save()
    except IntegrityError:
        raise ApiError(409, 'An admin with that email already exists') from None
    return 201, admin_json(admin)


@superadmin
def update_admin(request, pk):
    admin, data = find(Admin, pk, 'Admin'), body(request)
    if admin == request.admin and ('role' in data or 'active' in data):
        raise ApiError(400, "You can't change your own role or status")
    if 'role' in data:
        if data['role'] not in Admin.ROLES:
            raise ApiError(400, 'Invalid role')
        admin.role = data['role']
    if 'active' in data:
        admin.active = bool(data['active'])
    if 'password' in data:
        admin.set_password(_password(data['password']))
    admin.save()
    return admin_json(admin)


@superadmin
def delete_admin(request, pk):
    admin = find(Admin, pk, 'Admin')
    if admin == request.admin:
        raise ApiError(400, "You can't delete yourself")
    admin.delete()
    return {'ok': True}


# --- dashboard --------------------------------------------------------------------------------------------------


def _with_total():
    return Product.objects.annotate(total=Coalesce(Sum('sizes__stock'), 0)).prefetch_related('sizes')


@signed_in
def stats(_request):
    sold = Order.objects.exclude(status__in=['payment_pending', 'cancelled', 'returned'])
    ever = sold.aggregate(total=Coalesce(Sum('total'), 0), count=Count('id'))
    month = sold.filter(created_at__gte=now() - timedelta(days=30)).aggregate(total=Coalesce(Sum('total'), 0), count=Count('id'))
    return {
        'revenue': ever['total'],
        'orders': ever['count'],
        'revenue30d': month['total'],
        'orders30d': month['count'],
        'products': Product.objects.count(),
        'byStatus': dict(Order.objects.order_by().values_list('status').annotate(Count('id'))),
        'lowStock': [
            {'_id': str(p.id), 'name': p.name, 'slug': p.slug, 'stock': p.total, 'images': p.images}
            for p in _with_total().filter(total__lte=5).order_by('total', 'name')[:5]
        ],
        'recent': [order_json(o) for o in Order.objects.prefetch_related('items')[:6]],
    }


# --- products ---------------------------------------------------------------------------------------------------


@signed_in
def products(request):
    rows, status = _with_total(), request.GET.get('status')
    category, q = text(request.GET.get('category')), text(request.GET.get('q'))
    if category:
        rows = rows.filter(category=category)
    if status in ('active', 'draft'):
        rows = rows.filter(active=status == 'active')
    if status == 'low':
        rows = rows.filter(total__lte=5)
    if q:
        rows = rows.filter(Q(name__icontains=q) | Q(slug__icontains=q) | Q(category__icontains=q))
    return [product_json(p) for p in rows]


@signed_in
def product(_request, pk):
    return product_json(find(Product, pk, 'Product'))


@signed_in
def create_product(request):
    return 201, product_json(save_product(body(request)))


@signed_in
def update_product(request, pk):
    return product_json(save_product(body(request), find(Product, pk, 'Product')))


@signed_in
def delete_product(_request, pk):
    """Past orders stay intact: they keep their own name and price."""
    find(Product, pk, 'Product').delete()
    return {'ok': True}


def _image_type(start):
    if start.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if start.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    return '.webp' if start[:4] == b'RIFF' and start[8:12] == b'WEBP' else None


@signed_in
def sign_upload(_request):
    """Lets the admin's browser send files straight to Cloudinary, so large videos don't pass through this server."""
    if not cloudinary.enabled():
        return {'enabled': False}
    return {'enabled': True, 'cloud': settings.CLOUDINARY_CLOUD_NAME, 'fields': cloudinary.signed(folder=cloudinary.FOLDER)}


@signed_in
def upload(request):
    files = []
    for f in request.FILES.getlist('images'):
        kind = _image_type(f.read(12))
        f.seek(0)
        if not kind:
            raise ApiError(400, 'Only JPG, PNG or WebP images')
        if f.size > 8 * 1024 * 1024:
            raise ApiError(400, 'Each image can be up to 8 MB')
        files.append((f, f'{int(time.time() * 1000)}-{secrets.token_hex(4)}{kind}'))
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    for f, name in files:
        with (settings.UPLOAD_DIR / name).open('wb') as out:
            for chunk in f.chunks():
                out.write(chunk)
    return 201, {'paths': [f'/images/products/{name}' for _, name in files]}


# --- orders -----------------------------------------------------------------------------------------------------

# Allowed moves; delivered, returned and cancelled are final. payment_pending moves on its own when paid.
MOVES = {
    'payment_pending': ['cancelled'],
    'placed': ['confirmed', 'cancelled'],
    'confirmed': ['shipped', 'cancelled'],
    'shipped': ['delivered', 'returned'],
}


def _parcel_guess(order):
    """Rough parcel size from the number of tees; the admin can correct it before booking."""
    pieces = 0
    for i in order.items.all():
        pack = re.search(r'(\d+)-pack', i.name, re.I)
        pieces += i.quantity * (int(pack[1]) if pack else 1)
    return {'weight': max(0.3, pieces * 0.25), 'length': 30, 'breadth': 25, 'height': max(3, pieces * 2)}


def _view(order):
    return {
        'order': order_json(order),
        'nextStatuses': MOVES.get(order.status, []),
        'courier': {'enabled': shiprocket.enabled(), 'parcel': _parcel_guess(order)},
    }


def _order(number):
    found = Order.objects.filter(number=number).first()
    if not found:
        raise ApiError(404, 'Order not found')
    return found


@signed_in
def orders(request):
    page, limit = page_number(request.GET.get('page')), min(100, page_number(request.GET.get('limit') or '20'))
    rows = Order.objects.prefetch_related('items')
    status, q = text(request.GET.get('status')), text(request.GET.get('q'))
    if status:
        rows = rows.filter(status=status)
    if q:
        rows = rows.filter(Q(number__icontains=q) | Q(customer_name__icontains=q) | Q(customer_email__icontains=q) | Q(customer_phone__icontains=q))
    total = rows.count()
    found = [order_json(o) for o in rows[(page - 1) * limit : page * limit]]
    return {'orders': found, 'total': total, 'page': page, 'pages': max(1, math.ceil(total / limit))}


@signed_in
def order(_request, number):
    return _view(sync_tracking(_order(number)))


@signed_in
def move_order(request, number):
    found, status = _order(number), body(request).get('status')
    if status not in MOVES.get(found.status, []):
        raise ApiError(400, f"Can't move an order from {found.status} to {status}")
    changed = ApiError(409, 'Order was changed by someone else — refresh')
    if status in ('cancelled', 'returned'):
        if status == 'cancelled' and found.sr_order_id:
            shiprocket.cancel(found.sr_order_id)
        updated = close(found, [found.status], status)
        if not updated:
            raise changed
        return _view(updated)
    with transaction.atomic():
        locked = Order.objects.select_for_update().get(pk=found.pk)
        if locked.status != found.status:
            raise changed
        locked.status = status
        if status == 'delivered':
            mark_delivered(locked)
        locked.save()
    return _view(locked)


@signed_in
def ship_order(request, number):
    found, data = _order(number), body(request)
    if not shiprocket.enabled():
        raise ApiError(400, 'Add the Shiprocket details to the server settings first')
    if found.status not in ('placed', 'confirmed'):
        raise ApiError(400, f"This order is {found.status} and can't be booked")
    if found.payment_method == 'prepaid' and found.payment_status != 'paid':
        raise ApiError(400, 'Mark the payment as received before booking the courier')
    parcel = {}
    for key, low, high in (('weight', 0.05, 30), ('length', 1, 150), ('breadth', 1, 150), ('height', 1, 150)):
        try:
            parcel[key] = float(data.get(key))
        except (TypeError, ValueError):
            parcel[key] = 0
        if not low <= parcel[key] <= high:
            raise ApiError(400, f'Please enter a valid {key}')
    booked = ship(found, parcel)
    if not booked:
        raise ApiError(409, 'This parcel is already being booked. Refresh in a minute')
    return _view(booked)


@signed_in
def mark_order_paid(_request, number):
    """Records a prepaid order that was paid over WhatsApp."""
    found = _order(number)
    waiting = Order.objects.filter(
        pk=found.pk, payment_method='prepaid', payment_status='pending', razorpay_order_id=None,
        status__in=['placed', 'confirmed', 'shipped', 'delivered'],
    )
    if not waiting.update(payment_status='paid', paid_at=now(), updated_at=now()):
        raise ApiError(400, "This order can't be marked as paid")
    return _view(_order(number))


@signed_in
def order_label(_request, number):
    found = _order(number)
    if not found.awb:
        raise ApiError(400, 'Book the parcel first')
    return {'url': shiprocket.label(found.shipment_id)}


@signed_in
def track_order(_request, number):
    return _view(sync_tracking(_order(number), force=True))


@superadmin
def refund_order(_request, number):
    """Sends the full amount back. Only for orders marked refund_due."""
    updated = refund(_order(number))
    if not updated:
        raise ApiError(400, 'There is no refund due on this order')
    return _view(updated)


# --- reviews, returns, stock alerts -----------------------------------------------------------------------------


def _product_ref(p, **extra):
    return {'_id': str(p.id), 'name': p.name, 'slug': p.slug, 'images': p.images, **extra}


def _review(r):
    return {
        '_id': str(r.id), 'product': _product_ref(r.product), 'name': r.name, 'email': r.email, 'rating': r.rating, 'title': r.title,
        'body': r.body, 'size': r.size, 'verified': r.verified, 'source': r.source, 'photos': r.photos, 'status': r.status, 'createdAt': iso(r.created_at),
    }


@signed_in
def reviews(request):
    return [_review(r) for r in _by_status(request, Review, Review.objects.select_related('product'))]


@signed_in
def move_review(request, pk):
    status, review = _status(request, Review), find(Review, pk, 'Review')
    review.status = status
    review.save()
    return _review(review)


@signed_in
def delete_review(_request, pk):
    review = find(Review, pk, 'Review')
    if review.source:
        raise ApiError(400, 'Reject this review instead, so the product page can say how many are not shown')
    review.delete()
    return {'ok': True}


@signed_in
def import_reviews(request):
    """Previews the file, or imports it when save=1."""
    upload = request.FILES.get('file')
    if request.POST.get('save') != '1':
        return review_import.preview(upload)
    if request.POST.get('sameProduct') != '1':
        raise ApiError(400, 'Confirm that these reviews are for the same products')
    try:
        choices = json.loads(request.POST.get('products') or '{}')
    except ValueError:
        choices = None
    if not isinstance(choices, dict):
        raise ApiError(400, 'Invalid request')
    kind = request.POST.get('kind')
    if kind not in ('store', 'parent'):
        raise ApiError(400, 'Choose where these reviews are from')
    return review_import.save(upload, choices, request.POST.get('showPeople') == '1', 'parent' if kind == 'parent' else '')


@signed_in
def remove_imported_reviews(_request):
    return {'removed': Review.objects.filter(source='parent').delete()[0]}


def _return(r):
    return {
        '_id': str(r.id), 'order': order_json(r.order), 'orderNumber': r.order.number, 'email': r.email, 'type': r.type,
        'exchangeSize': r.exchange_size, 'reason': r.reason, 'details': r.details, 'status': r.status, 'createdAt': iso(r.created_at),
    }


@signed_in
def returns(request):
    return [_return(r) for r in _by_status(request, ReturnRequest, ReturnRequest.objects.select_related('order').prefetch_related('order__items'))]


@signed_in
def move_return(request, pk):
    status, found = _status(request, ReturnRequest), find(ReturnRequest, pk, 'Return request')
    found.status = status
    found.save()
    return _return(found)


@signed_in
def alerts(_request):
    """People waiting for a sold-out size."""
    return [
        {
            '_id': str(a.id), 'size': a.size, 'email': a.email, 'createdAt': iso(a.created_at),
            'product': _product_ref(a.product, sizes=[{'size': s.size, 'stock': s.stock} for s in a.product.sizes.all()]),
        }
        for a in StockAlert.objects.select_related('product').prefetch_related('product__sizes')[:500]
    ]


@signed_in
def delete_alert(_request, pk):
    find(StockAlert, pk, 'Stock alert').delete()
    return {'ok': True}
