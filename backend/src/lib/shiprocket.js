const API = 'https://apiv2.shiprocket.in/v1/external';
const TOKEN_LIFE = 8 * 24 * 60 * 60 * 1000; // tokens last 10 days

export const shiprocketEnabled = () =>
  Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD && process.env.SHIPROCKET_PICKUP_LOCATION);

let session = null; // { token, expires }

async function send(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  return { res, data: await res.json().catch(() => ({})) };
}

async function login() {
  const { res, data } = await send('POST', '/auth/login', {
    email: process.env.SHIPROCKET_EMAIL,
    password: process.env.SHIPROCKET_PASSWORD,
  });
  if (!res.ok || !data.token) throw new Error('Shiprocket login failed. Check the API user email and password');
  session = { token: data.token, expires: Date.now() + TOKEN_LIFE };
}

async function call(method, path, body) {
  if (!session || session.expires < Date.now()) await login();
  let { res, data } = await send(method, path, body, session.token);
  if (res.status === 401) {
    await login();
    ({ res, data } = await send(method, path, body, session.token));
  }
  if (!res.ok) {
    const detail = Object.values(data.errors ?? {}).flat().join(', ');
    throw new Error(`Shiprocket: ${detail || data.message || res.status}`);
  }
  return data;
}

// parcel: { weight (kg), length, breadth, height (cm) }
export async function createShipment(order, parcel) {
  const [first, ...rest] = order.customer.name.split(/\s+/);
  const a = order.shippingAddress;
  const data = await call('POST', '/orders/create/adhoc', {
    order_id: order.orderNumber,
    order_date: order.createdAt.toISOString().slice(0, 16).replace('T', ' '),
    pickup_location: process.env.SHIPROCKET_PICKUP_LOCATION,
    billing_customer_name: first,
    billing_last_name: rest.join(' '),
    billing_address: a.line1,
    billing_address_2: a.line2 || '',
    billing_city: a.city.slice(0, 30),
    billing_pincode: Number(a.pincode),
    billing_state: a.state,
    billing_country: 'India',
    billing_email: order.customer.email,
    billing_phone: Number(order.customer.phone),
    shipping_is_billing: true,
    order_items: order.items.map((i) => ({
      name: `${i.name} (${i.size})`,
      sku: `${i.slug}-${i.size}`,
      units: i.quantity,
      selling_price: i.price,
    })),
    payment_method: order.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
    sub_total: order.total,
    ...parcel,
  });
  if (!data.shipment_id) throw new Error(`Shiprocket: ${data.message || 'order was not created'}`);
  return { srOrderId: String(data.order_id), shipmentId: String(data.shipment_id) };
}

export async function assignAwb(shipmentId) {
  const data = await call('POST', '/courier/assign/awb', { shipment_id: Number(shipmentId) });
  const d = data.response?.data;
  if (!d?.awb_code) {
    throw new Error(`Shiprocket: ${d?.awb_assign_error || data.message || 'no courier could be assigned (check wallet balance)'}`);
  }
  return { awb: String(d.awb_code), courier: d.courier_name || '' };
}

export const requestPickup = (shipmentId) =>
  call('POST', '/courier/generate/pickup', { shipment_id: [Number(shipmentId)] });

export async function getLabel(shipmentId) {
  const data = await call('POST', '/courier/generate/label', { shipment_id: [Number(shipmentId)] });
  if (!data.label_url) throw new Error('Shiprocket: the label is not ready yet');
  return data.label_url;
}

export const cancelShipment = (srOrderId) => call('POST', '/orders/cancel', { ids: [Number(srOrderId)] });

const toEvent = (s) => ({
  date: s.date,
  activity: s.activity,
  location: s.location,
  label: s['sr-status-label'] && s['sr-status-label'] !== 'NA' ? s['sr-status-label'] : '',
});

// Same shape for polling and webhooks: { status, statusId, etd, events (newest first) }
export async function track(awb) {
  const { tracking_data: t } = await call('GET', `/courier/track/awb/${encodeURIComponent(awb)}`);
  if (!t?.track_status) return null; // no scans yet
  return {
    status: t.shipment_track?.[0]?.current_status || '',
    statusId: Number(t.shipment_status) || 0,
    etd: t.etd || t.shipment_track?.[0]?.edd || '',
    events: newestFirst(t.shipment_track_activities),
  };
}

export const fromWebhook = (b) => ({
  status: String(b.current_status || b.shipment_status || ''),
  statusId: Number(b.shipment_status_id) || 0,
  etd: String(b.etd || ''),
  events: newestFirst(b.scans),
});

const newestFirst = (scans) =>
  (Array.isArray(scans) ? scans : []).map(toEvent).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 60);

let pickupPincode;
// Returns { serviceable, days, etd } for the fastest courier.
export async function checkPincode(pincode, { cod = true, weight = 0.5 } = {}) {
  if (!pickupPincode) {
    const { data } = await call('GET', '/settings/company/pickup');
    pickupPincode = data?.shipping_address?.find((p) => p.pickup_location === process.env.SHIPROCKET_PICKUP_LOCATION)?.pin_code;
    if (!pickupPincode) throw new Error('Shiprocket: pickup location not found in the account');
  }
  const q = new URLSearchParams({ pickup_postcode: pickupPincode, delivery_postcode: pincode, cod: cod ? 1 : 0, weight });
  const { data } = await call('GET', `/courier/serviceability/?${q}`);
  const couriers = data?.available_courier_companies ?? [];
  if (!couriers.length) return { serviceable: false };
  const best = couriers.reduce((a, b) => (Number(b.estimated_delivery_days) < Number(a.estimated_delivery_days) ? b : a));
  return { serviceable: true, days: Number(best.estimated_delivery_days) || null, etd: best.etd || '' };
}
