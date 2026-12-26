import hashlib
import hmac
from urllib.parse import quote

from django.conf import settings

from .services import ServiceError, send

API = 'https://api.razorpay.com/v1'


def enabled():
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def _call(method, path, body=None):
    auth = (settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET)
    response, data = send('Razorpay', method, API + path, 15, json=body, auth=auth)
    if not response.ok:
        raise ServiceError(f"Razorpay: {(data.get('error') or {}).get('description') or response.status_code}")
    return data


def create_order(order):
    return _call('POST', '/orders', {'amount': order.total * 100, 'currency': 'INR', 'receipt': order.number})


def payments(razorpay_order_id):
    return _call('GET', f'/orders/{quote(razorpay_order_id, safe="")}/payments').get('items') or []


def capture(payment):
    return _call('POST', f"/payments/{quote(payment['id'], safe='')}/capture", {'amount': payment['amount'], 'currency': payment['currency']})


def refund(payment_id, paise):
    return _call('POST', f'/payments/{quote(payment_id, safe="")}/refund', {'amount': paise})


def _matches(message, secret, signature):
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return bool(secret) and hmac.compare_digest(expected.encode(), (signature or '').encode())


def valid_checkout(razorpay_order_id, payment_id, signature):
    return _matches(f'{razorpay_order_id}|{payment_id}'.encode(), settings.RAZORPAY_KEY_SECRET, signature)


def valid_webhook(raw_body, signature):
    return _matches(raw_body, settings.RAZORPAY_WEBHOOK_SECRET, signature)
