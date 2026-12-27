"""Every call to Razorpay, and the checks that a message really came from Razorpay."""
import hashlib
import hmac
from urllib.parse import quote

from django.conf import settings

from core.helpers import as_dict
from core.services import ServiceError, send

API = 'https://api.razorpay.com/v1'


def enabled():
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def call(method, path, body=None):
    keys = (settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET)
    response, data = send('Razorpay', method, API + path, 15, json=body, auth=keys)
    if not response.ok:
        reason = as_dict(data.get('error')).get('description') or response.status_code
        raise ServiceError(f'Razorpay: {reason}')
    return data


def create_order(order):
    return call('POST', '/orders', {'amount': order.total * 100, 'currency': 'INR', 'receipt': order.number})


def payments(razorpay_order_id):
    safe_id = quote(razorpay_order_id, safe='')
    return call('GET', f'/orders/{safe_id}/payments').get('items') or []


def capture(payment):
    safe_id = quote(payment['id'], safe='')
    return call('POST', f'/payments/{safe_id}/capture', {'amount': payment['amount'], 'currency': payment['currency']})


def refund(payment_id, paise):
    safe_id = quote(payment_id, safe='')
    return call('POST', f'/payments/{safe_id}/refund', {'amount': paise})


# --- signatures -------------------------------------------------------------------------------------------------


def signature_matches(message, secret, signature):
    """Only someone who knows the secret can make the right signature."""
    if not secret:
        return False
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), (signature or '').encode())


def valid_checkout(razorpay_order_id, payment_id, signature):
    message = f'{razorpay_order_id}|{payment_id}'.encode()
    return signature_matches(message, settings.RAZORPAY_KEY_SECRET, signature)


def valid_webhook(raw_body, signature):
    return signature_matches(raw_body, settings.RAZORPAY_WEBHOOK_SECRET, signature)
