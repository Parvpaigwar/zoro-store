"""Finding, locking and closing orders, and the JSON of an order."""
from django.db import transaction

from core.errors import ApiError
from core.helpers import format_date
from store.models import Order

from .stock import return_stock


def find_order(number):
    order = Order.objects.filter(number=number.upper()).first()
    if not order:
        raise ApiError(404, 'Order not found')
    return order


def lock_order(order):
    """Reads the order again and makes other requests wait. Use inside transaction.atomic()."""
    return Order.objects.select_for_update().get(pk=order.pk)


@transaction.atomic
def close_order(order, allowed_statuses, new_status='cancelled'):
    """Cancels or returns an order and puts its stock back. None when its status had already changed."""
    order = lock_order(order)
    if order.status not in allowed_statuses:
        return None
    order.status = new_status
    if order.payment_status == 'paid':
        order.payment_status = 'refund_due'
    order.save()
    return_stock(order.items.all())
    return order


# --- JSON -------------------------------------------------------------------------------------------------------


def without_empty(data):
    return {key: value for key, value in data.items() if value not in (None, '', 0, False, [])}


def item_json(item):
    return {
        'product': str(item.product_id),
        'name': item.name,
        'slug': item.slug,
        'image': item.image,
        'size': item.size,
        'price': item.price,
        'quantity': item.quantity,
    }


def payment_json(order):
    details = without_empty({
        'razorpayOrderId': order.razorpay_order_id,
        'razorpayPaymentId': order.razorpay_payment_id,
        'paidAt': format_date(order.paid_at),
    })
    return {'status': order.payment_status, **details}


def shipment_json(order):
    return without_empty({
        'srOrderId': order.sr_order_id,
        'shipmentId': order.shipment_id,
        'awb': order.awb,
        'courier': order.courier,
        'pickupRequested': order.pickup_requested,
        'status': order.tracking_status,
        'statusId': order.tracking_status_id,
        'etd': order.etd,
        'events': order.tracking_events,
    })


def order_json(order):
    data = {
        '_id': str(order.id),
        'orderNumber': order.number,
        'status': order.status,
        'items': [item_json(item) for item in order.items.all()],
        'customer': {'name': order.customer_name, 'email': order.customer_email, 'phone': order.customer_phone},
        'shippingAddress': {
            'line1': order.line1,
            'line2': order.line2,
            'city': order.city,
            'state': order.state,
            'pincode': order.pincode,
        },
        'subtotal': order.subtotal,
        'shipping': 0,
        'codFee': order.cod_fee,
        'total': order.total,
        'paymentMethod': order.payment_method,
        'payment': payment_json(order),
        'shipment': shipment_json(order),
        'createdAt': format_date(order.created_at),
        'updatedAt': format_date(order.updated_at),
    }
    if order.delivered_at:
        data['deliveredAt'] = format_date(order.delivered_at)
    return data
