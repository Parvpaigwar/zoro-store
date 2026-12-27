"""Online payments: marking orders paid, cancelling unpaid ones, and refunds."""
import logging
import threading
import time
from datetime import timedelta

from django.db import connection, transaction
from django.utils.timezone import now

from core.services import ServiceError
from store.models import Order

from . import razorpay
from .common import close_order, lock_order

log = logging.getLogger('store')
PAYMENT_WINDOW = timedelta(minutes=30)  # stock is held this long for an unpaid online order


# --- payment received -------------------------------------------------------------------------------------------


def find_payment(order):
    """Asks Razorpay for a successful payment of the full amount. None when there is none."""
    authorized = None
    for payment in razorpay.payments(order.razorpay_order_id):
        if payment.get('amount') != order.total * 100 or payment.get('currency') != 'INR':
            continue
        if payment['status'] == 'captured':  # the money is ours
            return payment
        if payment['status'] == 'authorized' and not authorized:
            authorized = payment
    if authorized:  # the money is only blocked, so take it now
        return razorpay.capture(authorized)
    return None


def mark_paid(razorpay_order_id):
    """Marks the order paid if Razorpay has the money. Returns the current order.

    The browser, the webhook and the timer all call this, so it is safe to call many times.
    """
    if not razorpay_order_id:
        return None
    order = Order.objects.filter(razorpay_order_id=razorpay_order_id).first()
    if not order or order.payment_status != 'pending':
        return order
    payment = find_payment(order)
    if not payment:
        return order
    return save_payment(order, payment['id'])


@transaction.atomic
def save_payment(order, payment_id):
    order = lock_order(order)
    if order.payment_status != 'pending':
        return order  # another request was faster

    if order.status == 'payment_pending':
        order.status = 'placed'
        order.payment_status = 'paid'
    elif order.status == 'cancelled':
        order.payment_status = 'refund_due'  # paid too late: the stock is gone, so the money has to go back
    else:
        return order

    order.razorpay_payment_id = payment_id
    order.paid_at = now()
    order.save()
    return order


# --- payment never came -----------------------------------------------------------------------------------------


def cancel_if_unpaid(order):
    """Cancels an unpaid online order once its 30 minutes are over. Returns the current order."""
    still_waiting = now() - order.created_at < PAYMENT_WINDOW
    if still_waiting or not razorpay.enabled():
        return order
    try:
        checked = mark_paid(order.razorpay_order_id)
    except ServiceError as error:
        log.warning('%s', error)  # can't tell whether it was paid, so keep the order for now
        return order
    if checked and checked.status != 'payment_pending':
        return checked
    cancelled = close_order(order, ['payment_pending'])
    return cancelled or Order.objects.get(pk=order.pk)


def cancel_all_unpaid():
    too_old = now() - PAYMENT_WINDOW
    for order in Order.objects.filter(status='payment_pending', created_at__lt=too_old)[:50]:
        cancel_if_unpaid(order)


def start_unpaid_timer():
    """Runs cancel_all_unpaid every 5 minutes in the background."""

    def run_forever():
        while True:
            time.sleep(300)
            try:
                cancel_all_unpaid()
            except Exception:
                log.exception('Could not cancel unpaid orders')
            finally:
                connection.close()

    threading.Thread(target=run_forever, daemon=True, name='cancel-unpaid').start()


# --- refund -----------------------------------------------------------------------------------------------------


def refund(order):
    """Sends the full amount back. None when no refund is due."""
    row = Order.objects.filter(pk=order.pk)

    # Claim the refund first, so a double click can't refund twice.
    claimed = row.filter(payment_status='refund_due').update(payment_status='refunding', updated_at=now())
    if not claimed:
        return None

    # An order paid over WhatsApp has no Razorpay payment: the admin sends the money, and this only records it.
    if order.razorpay_payment_id:
        try:
            razorpay.refund(order.razorpay_payment_id, order.total * 100)
        except ServiceError as error:
            # A clear refusal can be tried again. Otherwise the refund may exist, so it needs a manual check.
            if error.refused:
                row.update(payment_status='refund_due')
            raise

    row.update(payment_status='refunded', updated_at=now())
    return row.get()
