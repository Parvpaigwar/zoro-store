"""Turns a cart into an order. Start reading at place_order()."""
import logging
import re
import secrets

from django.conf import settings
from django.db import IntegrityError, transaction

from core.errors import ApiError
from core.helpers import as_dict, clean_email, clean_text, clean_uuid
from core.services import ServiceError
from store.models import Order, OrderItem, Product

from . import razorpay
from .common import order_json
from .stock import SoldOut, return_stock, take_stock

log = logging.getLogger('store')
# Anyone who knows an order number can open the order, so it is long and random.
ORDER_NUMBER_LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'


def place_order(data):
    """Creates an order from what the checkout page sent. Returns (order, is_new)."""
    cart = read_cart(data.get('items'))
    contact = read_contact(data)

    # If the internet dropped and the browser tried again, return the order we already made.
    checkout_key = clean_text(data.get('checkoutKey'), 64) or None
    old_order = find_by_checkout_key(checkout_key)
    if old_order:
        return old_order, False

    items = build_items(cart)
    order = build_order(items, contact, checkout_key, data.get('paymentMethod'))

    try:
        take_stock(items)
    except SoldOut as error:
        raise ApiError(409, f'{error.item.name}, size {error.item.size} just sold out') from None

    # From here the stock is held, so every failure has to put it back.
    try:
        if order.status == 'payment_pending':
            order.razorpay_order_id = razorpay.create_order(order)['id']
        save_order(order, items)
    except ServiceError as error:
        return_stock(items)
        log.warning('%s', error)
        raise ApiError(502, 'We could not start the payment. Please try again or choose cash on delivery') from None
    except IntegrityError:
        return_stock(items)
        old_order = find_by_checkout_key(checkout_key)  # the same checkout was sent twice at the same moment
        if not old_order:
            raise
        return old_order, False
    except Exception:
        return_stock(items)
        raise
    return order, True


# --- reading the request ----------------------------------------------------------------------------------------


def read_cart(items):
    """Returns {(product id, size): quantity}. The same product and size twice is added together."""
    if not isinstance(items, list) or not items:
        raise ApiError(400, 'Your cart is empty')
    if len(items) > 50:
        raise ApiError(400, 'Your cart has too many items')

    cart = {}
    for item in items:
        item = as_dict(item)
        product_id = clean_uuid(item.get('productId'))
        size = clean_text(item.get('size'), 20)
        quantity = item.get('quantity')

        if not product_id:
            raise ApiError(400, 'A product in your cart is no longer available')
        if not size:
            raise ApiError(400, 'Please select a size')
        if type(quantity) is not int or quantity < 1:
            raise ApiError(400, 'Invalid quantity')

        total = cart.get((product_id, size), 0) + quantity
        if total > settings.MAX_QUANTITY:
            raise ApiError(400, f'You can order up to {settings.MAX_QUANTITY} of each size')
        cart[product_id, size] = total
    return cart


def clean_phone(value):
    """Only the digits, without +91 or 0 in front."""
    digits = re.sub(r'[^0-9]', '', clean_text(value, 20))
    if len(digits) == 12 and digits.startswith('91'):
        return digits[2:]
    if len(digits) == 11 and digits.startswith('0'):
        return digits[1:]
    return digits


def is_too_long(value, limit):
    return isinstance(value, str) and len(value.strip()) > limit


def read_contact(data):
    """Returns the customer and address, with the names the Order model uses."""
    customer = as_dict(data.get('customer'))
    address = as_dict(data.get('shippingAddress'))

    if (
        is_too_long(customer.get('name'), 100)
        or is_too_long(address.get('line1'), 200)
        or is_too_long(address.get('line2'), 200)
        or is_too_long(address.get('city'), 100)
    ):
        raise ApiError(400, 'Your name or address is too long. Please shorten it')

    name = clean_text(customer.get('name'), 100)
    pincode = clean_text(address.get('pincode'), 10)
    contact = {
        'customer_name': ' '.join(name.split()),  # single spaces only
        'customer_email': clean_email(customer.get('email')),
        'customer_phone': clean_phone(customer.get('phone')),
        'line1': clean_text(address.get('line1'), 200),
        'line2': clean_text(address.get('line2'), 200),
        'city': clean_text(address.get('city'), 100),
        'state': clean_text(address.get('state'), 100),
        'pincode': re.sub(r'\s', '', pincode),
    }

    if not contact['customer_name']:
        raise ApiError(400, 'Please enter your name')
    if not contact['customer_email']:
        raise ApiError(400, 'Please enter a valid email address')
    if not re.fullmatch(r'[6-9][0-9]{9}', contact['customer_phone']):
        raise ApiError(400, 'Please enter a valid 10-digit mobile number')
    if not contact['line1'] or not contact['city'] or not contact['state']:
        raise ApiError(400, 'Please enter your full delivery address')
    if not re.fullmatch(r'[1-9][0-9]{5}', contact['pincode']):
        raise ApiError(400, 'Please enter a valid 6-digit PIN code')
    return contact


# --- building the order -----------------------------------------------------------------------------------------


def build_items(cart):
    """Prices always come from the database, never from the browser."""
    product_ids = [product_id for product_id, _size in cart]
    products = Product.objects.filter(active=True).prefetch_related('sizes').in_bulk(product_ids)

    items = []
    for (product_id, size), quantity in cart.items():
        product = products.get(product_id)
        if not product:
            raise ApiError(400, 'A product in your cart is no longer available')

        stock_by_size = {row.size: row.stock for row in product.sizes.all()}
        if size not in stock_by_size:
            raise ApiError(400, f'{product.name} is not available in size {size}')
        stock = stock_by_size[size]
        if stock == 0:
            raise ApiError(409, f'Sold out: {product.name}, size {size}')
        if stock < quantity:
            raise ApiError(409, f'Only {stock} left of {product.name}, size {size}')

        items.append(OrderItem(
            product_id=product.id,
            name=product.name,
            slug=product.slug,
            image=product.images[0] if product.images else '',
            size=size,
            price=product.price,
            quantity=quantity,
        ))
    return items


def build_order(items, contact, checkout_key, payment_method):
    """Not saved yet."""
    subtotal = sum(item.price * item.quantity for item in items)

    if payment_method == 'prepaid':
        cod_fee = 0
        # Without Razorpay, the customer pays over WhatsApp and an admin marks the order paid.
        status = 'payment_pending' if razorpay.enabled() else 'placed'
    else:
        payment_method = 'cod'
        cod_fee = settings.COD_FEE
        status = 'placed'

    return Order(
        number=new_order_number(),
        checkout_key=checkout_key,
        status=status,
        payment_method=payment_method,
        subtotal=subtotal,
        cod_fee=cod_fee,
        total=subtotal + cod_fee,
        **contact,
    )


def new_order_number():
    letters = [secrets.choice(ORDER_NUMBER_LETTERS) for _ in range(12)]
    return 'ZR' + ''.join(letters)


@transaction.atomic
def save_order(order, items):
    order.save(force_insert=True)
    for item in items:
        item.order = order
    OrderItem.objects.bulk_create(items)


def find_by_checkout_key(checkout_key):
    if not checkout_key:
        return None
    return Order.objects.filter(checkout_key=checkout_key).first()


# --- answer -----------------------------------------------------------------------------------------------------


def checkout_json(order):
    """The order, plus what the browser needs to open the Razorpay popup if it still has to be paid."""
    data = order_json(order)
    if order.status == 'payment_pending' and razorpay.enabled():
        data['checkout'] = {
            'key': settings.RAZORPAY_KEY_ID,
            'orderId': order.razorpay_order_id,
            'amount': order.total * 100,  # Razorpay counts in paise
        }
    return data
