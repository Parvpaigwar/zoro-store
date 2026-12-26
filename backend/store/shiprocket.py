import time
from urllib.parse import quote

from django.conf import settings
from django.utils.timezone import localtime

from .services import ServiceError, send

API = 'https://apiv2.shiprocket.in/v1/external'
TOKEN_LIFE = 8 * 24 * 3600  # tokens last 10 days
_session = {'token': None, 'expires': 0}
_pickup = {}


def enabled():
    return bool(settings.SHIPROCKET_EMAIL and settings.SHIPROCKET_PASSWORD and settings.SHIPROCKET_PICKUP_LOCATION)


def _login():
    credentials = {'email': settings.SHIPROCKET_EMAIL, 'password': settings.SHIPROCKET_PASSWORD}
    response, data = send('Shiprocket', 'POST', API + '/auth/login', 20, json=credentials)
    if not response.ok or not data.get('token'):
        raise ServiceError('Shiprocket login failed. Check the API user email and password')
    _session.update(token=data['token'], expires=time.time() + TOKEN_LIFE)


def _call(method, path, body=None, params=None):
    def attempt():
        headers = {'Authorization': f"Bearer {_session['token']}"}
        return send('Shiprocket', method, API + path, 20, json=body, params=params, headers=headers)

    if _session['expires'] < time.time():
        _login()
    response, data = attempt()
    if response.status_code == 401:
        _login()
        response, data = attempt()
    if not response.ok:
        errors = data.get('errors')
        parts = [m for v in errors.values() for m in (v if isinstance(v, list) else [v])] if isinstance(errors, dict) else []
        raise ServiceError(f"Shiprocket: {', '.join(map(str, parts)) or data.get('message') or response.status_code}")
    return data


def create_shipment(order, parcel):
    """parcel: weight (kg), length, breadth, height (cm)"""
    first, _, last = order.customer_name.partition(' ')
    data = _call('POST', '/orders/create/adhoc', {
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
            {'name': f'{i.name} ({i.size})', 'sku': f'{i.slug}-{i.size}', 'units': i.quantity, 'selling_price': i.price}
            for i in order.items.all()
        ],
        'payment_method': 'COD' if order.payment_method == 'cod' else 'Prepaid',
        'sub_total': order.total,
        **parcel,
    })
    if not data.get('shipment_id'):
        raise ServiceError(f"Shiprocket: {data.get('message') or 'order was not created'}")
    return {'sr_order_id': str(data['order_id']), 'shipment_id': str(data['shipment_id'])}


def assign_awb(shipment_id):
    data = _call('POST', '/courier/assign/awb', {'shipment_id': int(shipment_id)})
    response = data.get('response')
    d = (response.get('data') if isinstance(response, dict) else None) or {}
    if not d.get('awb_code'):
        reason = d.get('awb_assign_error') or data.get('message') or 'no courier could be assigned (check wallet balance)'
        raise ServiceError(f'Shiprocket: {reason}')
    return {'awb': str(d['awb_code']), 'courier': d.get('courier_name') or ''}


def request_pickup(shipment_id):
    return _call('POST', '/courier/generate/pickup', {'shipment_id': [int(shipment_id)]})


def label(shipment_id):
    data = _call('POST', '/courier/generate/label', {'shipment_id': [int(shipment_id)]})
    if not data.get('label_url'):
        raise ServiceError('Shiprocket: the label is not ready yet')
    return data['label_url']


def cancel(sr_order_id):
    return _call('POST', '/orders/cancel', {'ids': [int(sr_order_id)]})


def _whole(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _events(scans):
    """Newest first."""
    events = []
    for s in scans if isinstance(scans, list) else []:
        if isinstance(s, dict):
            label_ = s.get('sr-status-label')
            events.append({
                'date': str(s.get('date') or ''),
                'activity': str(s.get('activity') or ''),
                'location': str(s.get('location') or ''),
                'label': str(label_) if label_ and label_ != 'NA' else '',
            })
    return sorted(events, key=lambda e: e['date'], reverse=True)[:60]


def track(awb):
    """{status, status_id, etd, events}, or None before the first scan. Same shape as from_webhook."""
    t = _call('GET', f'/courier/track/awb/{quote(awb, safe="")}').get('tracking_data') or {}
    if not t.get('track_status'):
        return None
    latest = (t.get('shipment_track') or [{}])[0] or {}
    return {
        'status': latest.get('current_status') or '',
        'status_id': _whole(t.get('shipment_status')),
        'etd': t.get('etd') or latest.get('edd') or '',
        'events': _events(t.get('shipment_track_activities')),
    }


def from_webhook(b):
    return {
        'status': str(b.get('current_status') or b.get('shipment_status') or ''),
        'status_id': _whole(b.get('shipment_status_id')),
        'etd': str(b.get('etd') or ''),
        'events': _events(b.get('scans')),
    }


def check_pincode(pincode):
    """{serviceable, days, etd} for the fastest courier."""
    location = settings.SHIPROCKET_PICKUP_LOCATION
    if location not in _pickup:
        places = (_call('GET', '/settings/company/pickup').get('data') or {}).get('shipping_address') or []
        found = next((p.get('pin_code') for p in places if p.get('pickup_location') == location), None)
        if not found:
            raise ServiceError('Shiprocket: pickup location not found in the account')
        _pickup[location] = found
    params = {'pickup_postcode': _pickup[location], 'delivery_postcode': pincode, 'cod': 1, 'weight': 0.5}
    data = _call('GET', '/courier/serviceability/', params=params).get('data') or {}
    couriers = data.get('available_courier_companies') or []
    if not couriers:
        return {'serviceable': False}
    best = min(couriers, key=lambda c: _whole(c.get('estimated_delivery_days')) or 999)
    return {'serviceable': True, 'days': _whole(best.get('estimated_delivery_days')) or None, 'etd': best.get('etd') or ''}
