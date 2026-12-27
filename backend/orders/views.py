"""Checkout, payment, delivery and returns for customers, and the calls Razorpay and Shiprocket make to us."""
import hmac
import logging
import re
import time
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils.timezone import now
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError
from core.helpers import as_dict, clean_email, clean_text
from core.rate_limit import RateLimit
from core.services import ServiceError
from store.models import Order, Product, ReturnRequest

from . import razorpay, shiprocket
from .checkout import checkout_json, place_order
from .common import find_order
from .delivery import refresh_old_tracking, save_tracking
from .payments import cancel_if_unpaid, mark_paid

log = logging.getLogger('store')
RETURN_WINDOW = timedelta(days=7)
ESTIMATE_AGE = 6 * 3600  # seconds


# --- checkout ---------------------------------------------------------------------------------------------------


class ShopInfoView(APIView):
    """
    What the checkout page needs to know.

    GET /api/shop
    """

    def get(self, request):
        return Response({
            'onlinePayment': razorpay.enabled(),
            'codFee': settings.COD_FEE,
            'maxQuantity': settings.MAX_QUANTITY,
            'deliveryCheck': shiprocket.enabled(),
        })


class CreateOrderView(APIView):
    """
    Place an order. The steps are in checkout.py.

    POST /api/orders

    Request:
        {
            "items": [{"productId": "...", "size": "M", "quantity": 1}],
            "customer": {"name": "Asha", "email": "asha@example.com", "phone": "9876543210"},
            "shippingAddress": {"line1": "...", "line2": "", "city": "Indore", "state": "MP", "pincode": "452001"},
            "paymentMethod": "prepaid" or "cod",
            "checkoutKey": "a random text, the same when the browser tries again"
        }

    Response: the order. For online payment it also has "checkout": {key, orderId, amount}, which opens the Razorpay popup.
    """

    limit = RateLimit()

    def post(self, request):
        self.limit.check(request)
        order, is_new = place_order(request.data)
        status = 201 if is_new else 200
        return Response(checkout_json(order), status=status)


class OrderDetailView(APIView):
    """
    One order, for the customer's order page.

    GET /api/orders/<number>
    """

    def get(self, request, number):
        order = find_order(number)
        if order.status == 'payment_pending':
            order = cancel_if_unpaid(order)
        else:
            order = refresh_old_tracking(order)
        return Response(checkout_json(order))


class ConfirmPaymentView(APIView):
    """
    The browser calls this after a successful payment.

    POST /api/orders/<number>/payment

    Request: {"paymentId": "pay_...", "signature": "..."}   (both come from Razorpay)
    """

    limit = RateLimit()

    def post(self, request, number):
        self.limit.check(request)
        order = find_order(number)
        payment_id = clean_text(request.data.get('paymentId'), 64)
        signature = clean_text(request.data.get('signature'), 128)
        if not order.razorpay_order_id or not razorpay.valid_checkout(order.razorpay_order_id, payment_id, signature):
            raise ApiError(400, 'We could not verify this payment')
        try:
            order = mark_paid(order.razorpay_order_id)
        except ServiceError as error:
            log.warning('%s', error)
            raise ApiError(502, 'We are still confirming your payment. Refresh your order page in a minute') from None
        return Response(checkout_json(order))


class DeliveryEstimateView(APIView):
    """
    How many days delivery takes.

    GET /api/shop/delivery/<pincode>

    Response: {"serviceable": true, "days": 3, "etd": "..."}
    """

    limit = RateLimit(limit=20, minutes=1)
    saved = {}  # pincode -> (when we asked, answer)

    def get(self, request, pincode):
        self.limit.check(request)
        if not re.fullmatch(r'[1-9]\d{5}', pincode):
            raise ApiError(400, 'Please enter a valid 6-digit PIN code')
        if not shiprocket.enabled():
            raise ApiError(503, 'Delivery estimates are not available yet')

        if pincode in self.saved:
            asked_at, answer = self.saved[pincode]
            if time.time() - asked_at < ESTIMATE_AGE:
                return Response(answer)

        try:
            answer = shiprocket.check_pincode(pincode)
        except ServiceError as error:
            log.warning('%s', error)
            raise ApiError(503, 'Delivery estimates are not available right now') from None
        if len(self.saved) > 5000:
            self.saved.clear()
        self.saved[pincode] = (time.time(), answer)
        return Response(answer)


# --- returns ----------------------------------------------------------------------------------------------------


class CreateReturnView(APIView):
    """
    Ask for a return or an exchange.

    POST /api/returns

    Request:
        {
            "orderNumber": "ZR...",
            "email": "asha@example.com",
            "type": "return" or "exchange",
            "exchangeSize": "L",
            "reason": "Size or fit issue",
            "details": ""
        }
    """

    limit = RateLimit()

    def post(self, request):
        self.limit.check(request)
        number = clean_text(request.data.get('orderNumber'), 40).upper()
        email = clean_email(request.data.get('email'))
        kind = clean_text(request.data.get('type'))
        size = clean_text(request.data.get('exchangeSize'), 20) if kind == 'exchange' else ''
        reason = clean_text(request.data.get('reason'), 200)
        details = clean_text(request.data.get('details'), 2000)

        if not number or not email:
            raise ApiError(400, 'Please enter your order number and email')
        if kind not in ('return', 'exchange'):
            raise ApiError(400, 'Please choose return or exchange')
        if kind == 'exchange' and not size:
            raise ApiError(400, 'Please choose the size you want instead')
        if not reason:
            raise ApiError(400, 'Please tell us the reason (up to 200 characters)')
        if request.data.get('details') and not details:
            raise ApiError(400, 'Please keep the details under 2000 characters')

        with transaction.atomic():
            # The lock stops a double click from opening two requests.
            order = Order.objects.select_for_update().filter(number=number, customer_email=email).first()
            self.check_order(order, size)
            ReturnRequest.objects.create(order=order, email=email, type=kind, exchange_size=size, reason=reason, details=details)
        message = f"We've received your {kind} request and will contact you about the next step."
        return Response({'message': message}, status=201)

    def check_order(self, order, size):
        if not order:
            # Same answer for an unknown order and a wrong email, so order numbers can't be guessed.
            raise ApiError(404, "We couldn't find an order with that number and email")
        if order.status != 'delivered':
            raise ApiError(400, 'Returns can be requested once the order has been delivered')
        delivered_at = order.delivered_at or order.updated_at
        if now() - delivered_at > RETURN_WINDOW:
            raise ApiError(400, 'The 7-day return window for this order has closed')
        if size and not Product.objects.filter(orderitem__order=order, sizes__size=size).exists():
            raise ApiError(400, 'That size is not available for the items in this order')
        if ReturnRequest.objects.filter(order=order, status__in=['requested', 'approved']).exists():
            raise ApiError(409, 'There is already an open request for this order')


# --- webhooks: other companies call these, not the browser ------------------------------------------------------


class PaymentWebhookView(APIView):
    """
    Razorpay tells us about a payment: payment.captured, payment.authorized or order.paid.

    POST /api/webhooks/payments
    """

    def post(self, request):
        signature = request.headers.get('X-Razorpay-Signature')
        if not razorpay.valid_webhook(request.body, signature):
            raise ApiError(400, 'Invalid signature')

        # The order id is at payload.payment.entity.order_id
        payload = as_dict(request.data.get('payload'))
        payment = as_dict(payload.get('payment'))
        entity = as_dict(payment.get('entity'))
        razorpay_order_id = entity.get('order_id')

        # We don't trust the message alone: mark_paid asks Razorpay. If that fails, Razorpay sends it again later.
        if isinstance(razorpay_order_id, str):
            mark_paid(razorpay_order_id)
        return Response({'ok': True})


class CourierWebhookView(APIView):
    """
    Shiprocket tells us where a parcel is.

    POST /api/webhooks/courier
    """

    def post(self, request):
        expected = settings.SHIPROCKET_WEBHOOK_TOKEN
        given = request.headers.get('X-Api-Key') or ''
        if not expected or not hmac.compare_digest(expected.encode(), given.encode()):
            raise ApiError(401, 'Invalid key')

        awb = str(request.data.get('awb') or '')
        if awb:
            order = Order.objects.filter(awb=awb).first()
            if order:
                save_tracking(order, shiprocket.from_webhook(request.data))
        return Response({'ok': True})
