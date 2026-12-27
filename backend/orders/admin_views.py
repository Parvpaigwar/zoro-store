"""Orders, courier, refunds and returns in the admin panel."""
import re

from django.db import transaction
from django.db.models import Q
from django.utils.timezone import now
from rest_framework.response import Response

from accounts.auth import AdminView, SuperAdminView, change_status, filter_by_status
from core.errors import ApiError
from core.helpers import clean_page, clean_text, count_pages, format_date
from store.models import Order, ReturnRequest

from . import shiprocket
from .common import close_order, find_order, lock_order, order_json
from .delivery import book_courier, mark_delivered, refresh_old_tracking, refresh_tracking
from .payments import refund

# From each status, where an admin can move the order. The others are final.
NEXT_STATUSES = {
    'payment_pending': ['cancelled'],
    'placed': ['confirmed', 'cancelled'],
    'confirmed': ['shipped', 'cancelled'],
    'shipped': ['delivered', 'returned'],
}

# Smallest and largest value the courier accepts: kg, then cm.
PARCEL_LIMITS = {
    'weight': (0.05, 30),
    'length': (1, 150),
    'breadth': (1, 150),
    'height': (1, 150),
}


def guess_parcel(order):
    """Rough parcel size from the number of tees. The admin can correct it before booking."""
    pieces = 0
    for item in order.items.all():
        pack = re.search(r'(\d+)-pack', item.name, re.I)
        pack_size = int(pack[1]) if pack else 1
        pieces += item.quantity * pack_size
    return {'weight': max(0.3, pieces * 0.25), 'length': 30, 'breadth': 25, 'height': max(3, pieces * 2)}


def order_page(order):
    """Everything the admin's order page shows."""
    return {
        'order': order_json(order),
        'nextStatuses': NEXT_STATUSES.get(order.status, []),
        'courier': {'enabled': shiprocket.enabled(), 'parcel': guess_parcel(order)},
    }


# --- orders -----------------------------------------------------------------------------------------------------


class OrderListView(AdminView):
    """
    All orders, newest first.

    GET /api/admin/orders?status=placed&q=asha&page=1&limit=20
    """

    def get(self, request):
        page = clean_page(request.GET.get('page'))
        page_size = min(100, clean_page(request.GET.get('limit') or '20'))
        status = clean_text(request.GET.get('status'))
        search = clean_text(request.GET.get('q'))

        orders = Order.objects.prefetch_related('items')
        if status:
            orders = orders.filter(status=status)
        if search:
            orders = orders.filter(
                Q(number__icontains=search)
                | Q(customer_name__icontains=search)
                | Q(customer_email__icontains=search)
                | Q(customer_phone__icontains=search)
            )

        total = orders.count()
        start = (page - 1) * page_size
        return Response({
            'orders': [order_json(order) for order in orders[start:start + page_size]],
            'total': total,
            'page': page,
            'pages': count_pages(total, page_size),
        })


class OrderDetailView(AdminView):
    """
    One order.

    GET   /api/admin/orders/<number>
    PATCH /api/admin/orders/<number>   (moves it to its next status)

    Request: {"status": "confirmed"}
    """

    def get(self, request, number):
        order = refresh_old_tracking(find_order(number))
        return Response(order_page(order))

    def patch(self, request, number):
        order = find_order(number)
        new_status = request.data.get('status')
        if new_status not in NEXT_STATUSES.get(order.status, []):
            raise ApiError(400, f"Can't move an order from {order.status} to {new_status}")

        if new_status == 'cancelled' and order.sr_order_id:
            shiprocket.cancel(order.sr_order_id)

        if new_status in ('cancelled', 'returned'):
            updated = close_order(order, [order.status], new_status)
        else:
            updated = self.move(order, new_status)
        if not updated:
            raise ApiError(409, 'Order was changed by someone else — refresh')
        return Response(order_page(updated))

    @transaction.atomic
    def move(self, order, new_status):
        """None when someone else changed the order in the meantime."""
        locked = lock_order(order)
        if locked.status != order.status:
            return None
        if new_status == 'delivered':
            mark_delivered(locked)
        else:
            locked.status = new_status
        locked.save()
        return locked


class MarkPaidView(AdminView):
    """
    Records a prepaid order that was paid over WhatsApp.

    POST /api/admin/orders/<number>/paid
    """

    def post(self, request, number):
        order = find_order(number)
        waiting = Order.objects.filter(
            pk=order.pk,
            payment_method='prepaid',
            payment_status='pending',
            razorpay_order_id=None,
            status__in=['placed', 'confirmed', 'shipped', 'delivered'],
        )
        updated = waiting.update(payment_status='paid', paid_at=now(), updated_at=now())
        if not updated:
            raise ApiError(400, "This order can't be marked as paid")
        return Response(order_page(find_order(number)))


class RefundView(SuperAdminView):
    """
    Sends the full amount back. Only for orders marked refund_due.

    POST /api/admin/orders/<number>/refund
    """

    def post(self, request, number):
        order = refund(find_order(number))
        if not order:
            raise ApiError(400, 'There is no refund due on this order')
        return Response(order_page(order))


# --- courier ----------------------------------------------------------------------------------------------------


def read_parcel(data):
    parcel = {}
    for name, (smallest, largest) in PARCEL_LIMITS.items():
        try:
            value = float(data.get(name))
        except (TypeError, ValueError):
            value = 0
        if not smallest <= value <= largest:
            raise ApiError(400, f'Please enter a valid {name}')
        parcel[name] = value
    return parcel


class ShipView(AdminView):
    """
    Books the courier.

    POST /api/admin/orders/<number>/ship

    Request: {"weight": 0.3, "length": 30, "breadth": 25, "height": 3}   (kg and cm)
    """

    def post(self, request, number):
        order = find_order(number)
        if not shiprocket.enabled():
            raise ApiError(400, 'Add the Shiprocket details to the server settings first')
        if order.status not in ('placed', 'confirmed'):
            raise ApiError(400, f"This order is {order.status} and can't be booked")
        if order.payment_method == 'prepaid' and order.payment_status != 'paid':
            raise ApiError(400, 'Mark the payment as received before booking the courier')

        booked = book_courier(order, read_parcel(request.data))
        if not booked:
            raise ApiError(409, 'This parcel is already being booked. Refresh in a minute')
        return Response(order_page(booked))


class LabelView(AdminView):
    """
    The parcel's label, to print.

    POST /api/admin/orders/<number>/label

    Response: {"url": "https://..."}
    """

    def post(self, request, number):
        order = find_order(number)
        if not order.awb:
            raise ApiError(400, 'Book the parcel first')
        return Response({'url': shiprocket.label(order.shipment_id)})


class TrackView(AdminView):
    """
    Asks the courier where the parcel is now.

    POST /api/admin/orders/<number>/track
    """

    def post(self, request, number):
        order = refresh_tracking(find_order(number))
        return Response(order_page(order))


# --- returns ----------------------------------------------------------------------------------------------------


def return_json(item):
    return {
        '_id': str(item.id),
        'order': order_json(item.order),
        'orderNumber': item.order.number,
        'email': item.email,
        'type': item.type,
        'exchangeSize': item.exchange_size,
        'reason': item.reason,
        'details': item.details,
        'status': item.status,
        'createdAt': format_date(item.created_at),
    }


class ReturnListView(AdminView):
    """
    All return and exchange requests.

    GET /api/admin/returns?status=requested|approved|rejected|completed
    """

    def get(self, request):
        requests = ReturnRequest.objects.select_related('order').prefetch_related('order__items')
        requests = filter_by_status(request, requests)
        return Response([return_json(item) for item in requests])


class ReturnDetailView(AdminView):
    """
    Changes the status of one request.

    PATCH /api/admin/returns/<id>

    Request: {"status": "approved"}
    """

    def patch(self, request, pk):
        item = change_status(request, ReturnRequest, pk, 'Return request')
        return Response(return_json(item))
