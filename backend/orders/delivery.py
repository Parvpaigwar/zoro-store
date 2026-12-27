"""Booking the courier and following the parcel."""
import logging
from datetime import timedelta

from django.db import transaction
from django.utils.timezone import now

from core.services import ServiceError
from store.models import Order

from . import shiprocket
from .common import close_order, lock_order

log = logging.getLogger('store')
TRACKING_AGE = timedelta(minutes=15)  # tracking older than this is refreshed
OPEN_STATUSES = ('placed', 'confirmed', 'shipped')
CLOSED_STATUSES = ('delivered', 'returned', 'cancelled')

# Shiprocket's status numbers
DELIVERED = 7
RETURNED_TO_US = 10
ON_THE_WAY = {6, 17, 18, 38, 42}  # shipped, out for delivery, in transit, at destination hub, picked up


def mark_delivered(order):
    """Changes the order; the caller saves it."""
    order.status = 'delivered'
    order.delivered_at = now()
    if order.payment_method == 'cod':
        order.payment_status = 'paid'
        order.paid_at = now()


# --- booking ----------------------------------------------------------------------------------------------------


def book_courier(order, parcel):
    """Returns the booked order, or None when another admin is booking it right now."""
    row = Order.objects.filter(pk=order.pk)

    # Claim the parcel for 90 seconds, so two admins can't book it twice.
    claimed = row.exclude(booking_until__gt=now()).update(booking_until=now() + timedelta(seconds=90))
    if not claimed:
        return None

    # Each step is saved at once, so a failed booking continues where it stopped.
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


# --- tracking ---------------------------------------------------------------------------------------------------


@transaction.atomic
def save_tracking(order, tracking):
    """tracking comes from shiprocket.track() or shiprocket.from_webhook(). None before the first scan."""
    order = lock_order(order)
    order.tracked_at = now()
    status_id = 0

    if tracking:
        status_id = tracking['status_id']
        order.tracking_status = tracking['status']
        order.tracking_status_id = status_id
        order.etd = tracking['etd'] or order.etd
        order.tracking_events = tracking['events'] or order.tracking_events

    if status_id == DELIVERED and order.status in OPEN_STATUSES:
        mark_delivered(order)
    elif status_id in ON_THE_WAY and order.status in ('placed', 'confirmed'):
        order.status = 'shipped'
    order.save()

    if status_id == RETURNED_TO_US:
        close_order(order, OPEN_STATUSES, 'returned')
    return Order.objects.get(pk=order.pk)


def needs_tracking(order):
    return order.awb and shiprocket.enabled() and order.status not in CLOSED_STATUSES


def refresh_tracking(order):
    """Asks Shiprocket now. Raises ServiceError when it can't be reached."""
    if not needs_tracking(order):
        return order
    return save_tracking(order, shiprocket.track(order.awb))


def refresh_old_tracking(order):
    """Asks Shiprocket only when our copy is old. The page still opens when Shiprocket is down."""
    if order.tracked_at and now() - order.tracked_at < TRACKING_AGE:
        return order
    try:
        return refresh_tracking(order)
    except ServiceError as error:
        log.warning('%s', error)
        return order
