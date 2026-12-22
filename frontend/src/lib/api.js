const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

// Product images (/images/...) come from the API host; /media and /videos are served by the storefront.
export const assetUrl = (path) => (path?.startsWith('/images/') ? `${API_BASE}${path}` : path);

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || 'Something went wrong'), { status: res.status });
  return data;
}
const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });
const enc = encodeURIComponent;

export const api = {
  products: (params = {}) => request(`/products?${new URLSearchParams(params)}`), // {collection, q, featured}
  product: (slug) => request(`/products/${enc(slug)}`),
  collection: (handle) => request(`/collections/${enc(handle)}`), // {handle,title,description,products}
  reviews: (slug, params = {}) => request(`/products/${enc(slug)}/reviews?${new URLSearchParams(params)}`), // {sort,q,page}
  createReview: (slug, body) => post(`/products/${enc(slug)}/reviews`, body),
  notify: (body) => post('/notify', body), // {productId,size,email}
  createOrder: (body) => post('/orders', body),
  order: (orderNumber) => request(`/orders/${enc(orderNumber)}`),
  createReturn: (body) => post('/returns', body), // {orderNumber,email,type,reason,details}
  shop: () => request('/shop'), // {onlinePayment, codFee, maxQuantity, deliveryCheck}
  delivery: (pincode) => request(`/shop/delivery/${enc(pincode)}`), // {serviceable, days, etd}
  confirmPayment: (orderNumber, body) => post(`/orders/${enc(orderNumber)}/payment`, body), // {paymentId, signature}
  subscribe: (email) => post('/subscribe', { email }),
};

// Matches the reference format: "Rs. 1,799.00"
export const formatPrice = (n) =>
  'Rs. ' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
