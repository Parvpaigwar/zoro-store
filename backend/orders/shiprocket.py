"""Every call to Shiprocket, the courier company."""
import time
from urllib.parse import quote

from django.conf import settings
from django.utils.timezone import localtime

from core.helpers import as_dict
from core.services import ServiceError, send

API = 'https://apiv2.shiprocket.in/v1/external'
TOKEN_LIFE = 8 * 24 * 3600  # tokens last 10 days
_session = {'token': None, 'expires': 0}
_pickup = {}


def enabled():
    return bool(settings.SHIPROCKET_EMAIL and settings.SHIPROCKET_PASSWORD and settings.SHIPROCKET_PICKUP_LOCATION)


def login():
    credentials = {'email': settings.SHIPROCKET_EMAIL, 'password': settings.SHIPROCKET_PASSWORD}
    response, data = send('Shiprocket', 'POST', API + '/auth/login', 20, json=credentials)
    if not response.ok or not data.get('token'):
        raise ServiceError('Shiprocket login failed. Check the API user email and password')
    _session.update(token=data['token'], expires=time.time() + TOKEN_LIFE)


def error_message(response, data):
    """Shiprocket's reason in one line. It sends either a list of errors per field, or one message."""
    parts = []
    for errors in as_dict(data.get('errors')).values():
        if isinstance(errors, list):
            parts.extend(errors)
        else:
            parts.append(errors)
    reason = ', '.join(str(part) for part in parts)
    return reason or data.get('message') or response.status_code


def call(method, path, body=None, params=None):
    if _session['expires'] < time.time():
        login()
    response, data = send_with_token(method, path, body, params)
    if response.status_code == 401:  # the token stopped working early
        login()
        response, data = send_with_token(method, path, body, params)
    if not response.ok:
        raise ServiceError(f'Shiprocket: {error_message(response, data)}')
    return data


def send_with_token(method, path, body, params):
    headers = {'Authorization': f"Bearer {_session['token']}"}
    return send('Shiprocket', method, API + path, 20, json=body, params=params, headers=headers)


# --- booking ----------------------------------------------------------------------------------------------------


def create_shipment(order, parcel):
    """parcel: weight (kg), length, breadth, height (cm)"""
    first, _, last = order.customer_name.partition(' ')
    data = call('POST', '/orders/create/adhoc', {
        'order_id': order.number,
        'order_date': localtime(order.created_at).strftime('%Y-%m-%d %H:%M'),
        'pickup_location': settings.SHIPROCKET_PICKUP_LOCATION,
        'billing_customer_name': first,
        'billing_last_name': last,
        'billing_address': order.line1,
        'billing_address_2': order.line2,
        'billing_city': order.city[:30],
        'billing_pincode': int(order.pincode),
        'billing_state': order.state,
        'billing_country': 'India',
        'billing_email': order.customer_email,
        'billing_phone': int(order.customer_phone),
        'shipping_is_billing': True,
        'order_items': [
            {'name': f'{item.name} ({item.size})', 'sku': f'{item.slug}-{item.size}', 'units': item.quantity, 'selling_price': item.price}
            for item in order.items.all()
        ],
        'payment_method': 'COD' if order.payment_method == 'cod' else 'Prepaid',
        'sub_total': order.total,
        **parcel,
    })
    if not data.get('shipment_id'):
        raise ServiceError(f"Shiprocket: {data.get('message') or 'order was not created'}")
    return {'sr_order_id': str(data['order_id']), 'shipment_id': str(data['shipment_id'])}


def assign_awb(shipment_id):
    """AWB is the courier's tracking number."""
    data = call('POST', '/courier/assign/awb', {'shipment_id': int(shipment_id)})
    result = as_dict(as_dict(data.get('response')).get('data'))
    if not result.get('awb_code'):
        reason = result.get('awb_assign_error') or data.get('message') or 'no courier could be assigned (check wallet balance)'
        raise ServiceError(f'Shiprocket: {reason}')
    return {'awb': str(result['awb_code']), 'courier': result.get('courier_name') or ''}


def request_pickup(shipment_id):
    return call('POST', '/courier/generate/pickup', {'shipment_id': [int(shipment_id)]})


def label(shipment_id):
    data = call('POST', '/courier/generate/label', {'shipment_id': [int(shipment_id)]})
    if not data.get('label_url'):
        raise ServiceError('Shiprocket: the label is not ready yet')
    return data['label_url']


def cancel(sr_order_id):
    return call('POST', '/orders/cancel', {'ids': [int(sr_order_id)]})


# --- tracking ---------------------------------------------------------------------------------------------------


def to_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def read_events(scans):
    """Every scan of the parcel, newest first."""
    if not isinstance(scans, list):
        return []
    events = []
    for scan in scans:
        if not isinstance(scan, dict):
            continue
        status = scan.get('sr-status-label')
        if not status or status == 'NA':
            status = ''
        events.append({
            'date': str(scan.get('date') or ''),
            'activity': str(scan.get('activity') or ''),
            'location': str(scan.get('location') or ''),
            'label': str(status),
        })
    events.sort(key=lambda event: event['date'], reverse=True)
    return events[:60]


def track(awb):
    """{status, status_id, etd, events}, or None before the first scan."""
    safe_awb = quote(awb, safe='')
    tracking = call('GET', f'/courier/track/awb/{safe_awb}').get('tracking_data') or {}
    if not tracking.get('track_status'):
        return None
    shipments = tracking.get('shipment_track') or [{}]
    latest = shipments[0] or {}
    return {
        'status': latest.get('current_status') or '',
        'status_id': to_int(tracking.get('shipment_status')),
        'etd': tracking.get('etd') or latest.get('edd') or '',
        'events': read_events(tracking.get('shipment_track_activities')),
    }


def from_webhook(data):
    """The same shape as track(), from the message Shiprocket sends us."""
    return {
        'status': str(data.get('current_status') or data.get('shipment_status') or ''),
        'status_id': to_int(data.get('shipment_status_id')),
        'etd': str(data.get('etd') or ''),
        'events': read_events(data.get('scans')),
    }


# --- delivery estimate ------------------------------------------------------------------------------------------


def pickup_pincode():
    """The PIN code we send parcels from. Asked once, then remembered."""
    location = settings.SHIPROCKET_PICKUP_LOCATION
    if location in _pickup:
        return _pickup[location]
    data = call('GET', '/settings/company/pickup').get('data') or {}
    for place in data.get('shipping_address') or []:
        if place.get('pickup_location') == location and place.get('pin_code'):
            _pickup[location] = place['pin_code']
            return place['pin_code']
    raise ServiceError('Shiprocket: pickup location not found in the account')


def delivery_days(courier):
    return to_int(courier.get('estimated_delivery_days'))


def check_pincode(pincode):
    """{serviceable, days, etd} for the fastest courier."""
    params = {'pickup_postcode': pickup_pincode(), 'delivery_postcode': pincode, 'cod': 1, 'weight': 0.5}
    data = call('GET', '/courier/serviceability/', params=params).get('data') or {}
    couriers = data.get('available_courier_companies') or []
    if not couriers:
        return {'serviceable': False}
    fastest = min(couriers, key=lambda courier: delivery_days(courier) or 999)
    return {'serviceable': True, 'days': delivery_days(fastest) or None, 'etd': fastest.get('etd') or ''}
