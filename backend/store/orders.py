"""Stock, payment and delivery changes. Every change to an order locks its row first."""
import logging
import threading
import time
from datetime import timedelta

from django.db import connection, transaction
from django.db.models import F
from django.utils.timezone import now

from . import razorpay, shiprocket
from .catalog import iso
from .models import Order, ProductSize
from .services import ServiceError

log = logging.getLogger('store')
PAYMENT_WINDOW = timedelta(minutes=30)  # stock is held this long for an unpaid online order
TRACKING_AGE = timedelta(minutes=15)
OPEN = ('placed', 'confirmed', 'shipped')


class SoldOut(Exception):
    pass


def reserve(items):
    """Takes every item off the shelf, or none. Raises SoldOut with the item that ran out."""
    with transaction.atomic():
        # A fixed order stops two checkouts from waiting on each other forever.
        for i in sorted(items, key=lambda i: (str(i.product_id), i.size)):
            # No joins here: PostgreSQL then re-checks the stock after waiting for another checkout.
            row = ProductSize.objects.filter(product=i.product_id, size=i.size, stock__gte=i.quantity)
            if not row.update(stock=F('stock') - i.quantity):
                raise SoldOut(i)


def restock(items):
    """A size that no longer exists on the product is skipped."""
    with transaction.atomic():
        for i in sorted(items, key=lambda i: (str(i.product_id), i.size)):
            ProductSize.objects.filter(product=i.product_id, size=i.size).update(stock=F('stock') + i.quantity)


def _locked(order):
    return Order.objects.select_for_update().get(pk=order.pk)


def _find_payment(order):
    """A successful Razorpay payment for the full amount, captured if it was only authorised."""
    usable = [p for p in razorpay.payments(order.razorpay_order_id) if p.get('amount') == order.total * 100 and p.get('currency') == 'INR']
    captured = next((p for p in usable if p['status'] == 'captured'), None)
    authorised = next((p for p in usable if p['status'] == 'authorized'), None)
    return captured or (razorpay.capture(authorised) if authorised else None)


def mark_paid(razorpay_order_id):
    """Safe to call many times (browser, webhook and timer all do). Returns the current order."""
    order = razorpay_order_id and Order.objects.filter(razorpay_order_id=razorpay_order_id).first()
    if not order or order.payment_status != 'pending':
        return order
    payment = _find_payment(order)
    if not payment:
        return order
    with transaction.atomic():
        order = _locked(order)
        if order.payment_status == 'pending' and order.status in ('payment_pending', 'cancelled'):
            # Paid after it was cancelled: the stock is gone, so the money has to go back.
            order.payment_status = 'paid' if order.status == 'payment_pending' else 'refund_due'
            if order.status == 'payment_pending':
                order.status = 'placed'
            order.razorpay_payment_id, order.paid_at = payment['id'], now()
            order.save()
    return order


def close(order, allowed, status='cancelled'):
    """Cancels or returns an order and restocks it once. None when its status had already changed."""
    with transaction.atomic():
        order = _locked(order)
        if order.status not in allowed:
            return None
        order.status = status
        if order.payment_status == 'paid':
            order.payment_status = 'refund_due'
        order.save()
        restock(order.items.all())
    return order


def release_unpaid(order):
    """Cancels an unpaid online order once its payment window has passed."""
    if now() - order.created_at < PAYMENT_WINDOW or not razorpay.enabled():
        return order
    try:
        checked = mark_paid(order.razorpay_order_id)
    except ServiceError as err:
        log.warning('%s', err)  # can't tell whether it was paid, so keep the order for now
        return order
    if checked and checked.status != 'payment_pending':
        return checked
    return close(order, ['payment_pending']) or Order.objects.get(pk=order.pk)


def start_release_timer():
    def run():
        while True:
            time.sleep(300)
            try:
                for order in Order.objects.filter(status='payment_pending', created_at__lt=now() - PAYMENT_WINDOW)[:50]:
                    release_unpaid(order)
            except Exception:
                log.exception('Could not release unpaid orders')
            finally:
                connection.close()

    threading.Thread(target=run, daemon=True, name='release-unpaid').start()


def refund(order):
    """Claims the refund first, so a double click can't refund twice. None when no refund is due."""
    if not Order.objects.filter(pk=order.pk, payment_status='refund_due').update(payment_status='refunding', updated_at=now()):
        return None
    # Paid over WhatsApp: the admin sends the money back and this only records it.
    if order.razorpay_payment_id:
        try:
            razorpay.refund(order.razorpay_payment_id, order.total * 100)
        except ServiceError as err:
            # A clear refusal can be retried; otherwise the refund may exist, so leave it for a manual check.
            if err.refused:
                Order.objects.filter(pk=order.pk).update(payment_status='refund_due')
            raise
    Order.objects.filter(pk=order.pk).update(payment_status='refunded', updated_at=now())
    return Order.objects.get(pk=order.pk)


def mark_delivered(order):
    order.status, order.delivered_at = 'delivered', now()
    if order.payment_method == 'cod':
        order.payment_status, order.paid_at = 'paid', now()


# Shiprocket status ids
DELIVERED, RETURNED = 7, 10  # 10: RTO delivered back to us
MOVING = {6, 17, 18, 38, 42}  # shipped, out for delivery, in transit, at destination hub, picked up


def apply_tracking(order, info):
    with transaction.atomic():
        order = _locked(order)
        order.tracked_at = now()
        status_id = 0
        if info:
            status_id = info['status_id']
            order.tracking_status, order.tracking_status_id = info['status'], status_id
            order.etd = info['etd'] or order.etd
            order.tracking_events = info['events'] or order.tracking_events
        if status_id == DELIVERED and order.status in OPEN:
            mark_delivered(order)
        elif status_id in MOVING and order.status in ('placed', 'confirmed'):
            order.status = 'shipped'
        order.save()
        if status_id == RETURNED:
            close(order, OPEN, 'returned')
    return Order.objects.get(pk=order.pk)


def sync_tracking(order, force=False):
    """Refreshes tracking when it is stale. Never fails the page if Shiprocket is down."""
    if not order.awb or not shiprocket.enabled() or order.status in ('delivered', 'returned', 'cancelled'):
        return order
    if not force and order.tracked_at and now() - order.tracked_at < TRACKING_AGE:
        return order
    try:
        return apply_tracking(order, shiprocket.track(order.awb))
    except ServiceError as err:
        if force:
            raise
        log.warning('%s', err)
        return order


def ship(order, parcel):
    """Books the parcel in steps, saving after each, so a failed booking continues where it stopped."""
    free = Order.objects.filter(pk=order.pk).exclude(booking_until__gt=now())
    if not free.update(booking_until=now() + timedelta(seconds=90)):
        return None
    row = Order.objects.filter(pk=order.pk)
    try:
        order = row.get()
        if not order.shipment_id:
            row.update(**shiprocket.create_shipment(order, parcel))
            order = row.get()
        if not order.awb:
            row.update(**shiprocket.assign_awb(order.shipment_id))
        if not order.pickup_requested:
            shiprocket.request_pickup(order.shipment_id)
            row.update(pickup_requested=True)
        row.filter(status='placed').update(status='confirmed')
    finally:
        row.update(booking_until=None, updated_at=now())
    return row.get()


def _present(**fields):
    return {k: v for k, v in fields.items() if v not in (None, '', 0, False, [])}


def order_json(o):
    return {
        '_id': str(o.id),
        'orderNumber': o.number,
        'status': o.status,
        'items': [
            {'product': str(i.product_id), 'name': i.name, 'slug': i.slug, 'image': i.image, 'size': i.size, 'price': i.price, 'quantity': i.quantity}
            for i in o.items.all()
        ],
        'customer': {'name': o.customer_name, 'email': o.customer_email, 'phone': o.customer_phone},
        'shippingAddress': {'line1': o.line1, 'line2': o.line2, 'city': o.city, 'state': o.state, 'pincode': o.pincode},
        'subtotal': o.subtotal,
        'shipping': 0,
        'codFee': o.cod_fee,
        'total': o.total,
        'paymentMethod': o.payment_method,
        'payment': {
            'status': o.payment_status,
            **_present(razorpayOrderId=o.razorpay_order_id, razorpayPaymentId=o.razorpay_payment_id, paidAt=iso(o.paid_at)),
        },
        'shipment': _present(
            srOrderId=o.sr_order_id, shipmentId=o.shipment_id, awb=o.awb, courier=o.courier, pickupRequested=o.pickup_requested,
            status=o.tracking_status, statusId=o.tracking_status_id, etd=o.etd, events=o.tracking_events,
        ),
        'createdAt': iso(o.created_at),
        'updatedAt': iso(o.updated_at),
        **_present(deliveredAt=iso(o.delivered_at)),
    }
