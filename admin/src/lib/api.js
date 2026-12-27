const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const STORE_URL = (import.meta.env.VITE_STORE_URL || (import.meta.env.DEV ? 'http://localhost:5173' : window.location.origin)).replace(/\/$/, '');
const TOKEN_KEY = 'zoro-admin-token';

export const assetUrl = (p) => {
  if (!p || /^https?:/.test(p)) return p;
  return `${/^\/(media|videos)\//.test(p) ? STORE_URL : API_BASE}${p}`; // the storefront serves /media and /videos
};

export const token = {
  get: () => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t) => {
    try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

async function request(path, { body, method = 'GET', form } = {}) {
  const headers = {};
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API_BASE}/api/admin${path}`, {
    method,
    headers,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/login')) onUnauthorized();
  if (!res.ok) throw new Error(data.message || 'Something went wrong');
  return data;
}

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return s ? `?${s}` : '';
};

/** Sends a file from the browser to Cloudinary; returns the links to store (see backend/store/cloudinary.py). */
async function toCloudinary({ cloud, fields }, file, kind, maxMb) {
  if (!file.type.startsWith(`${kind}/`)) throw new Error(`${file.name} is not ${kind === 'image' ? 'an image' : 'a video'}`);
  if (file.size > maxMb * 1024 * 1024) throw new Error(`${file.name} is over ${maxMb} MB`);
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', file);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${kind}/upload`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Cloudinary: ${data.error?.message || 'upload failed'}`);
  const base = `https://res.cloudinary.com/${cloud}/${kind}/upload`;
  const name = `v${data.version}/${data.public_id}`;
  if (kind === 'image') return { src: `${base}/f_auto,q_auto,c_limit,w_1600/${name}` };
  return { src: `${base}/q_auto,c_limit,w_720/${name}.mp4`, poster: `${base}/so_0,f_auto,q_auto,c_limit,w_720/${name}.jpg` };
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/auth/me'),
  changePassword: (currentPassword, newPassword) =>
    request('/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),

  stats: () => request('/stats'),

  products: (params = {}) => request(`/products${qs(params)}`),
  product: (id) => request(`/products/${id}`),
  createProduct: (body) => request('/products', { method: 'POST', body }),
  updateProduct: (id, body) => request(`/products/${id}`, { method: 'PUT', body }),
  deleteProduct: (id) => request(`/products/${id}`, { method: 'DELETE' }),
  uploadImages: async (files) => {
    const target = await request('/uploads/sign', { method: 'POST' });
    if (target.enabled) return { paths: (await Promise.all([...files].map((f) => toCloudinary(target, f, 'image', 8)))).map((x) => x.src) };
    const form = new FormData();
    [...files].forEach((f) => form.append('images', f));
    return request('/products/upload', { method: 'POST', form });
  },
  uploadVideo: async (file) => {
    const target = await request('/uploads/sign', { method: 'POST' });
    if (!target.enabled) throw new Error('Add the Cloudinary keys to upload videos');
    return toCloudinary(target, file, 'video', 40);
  },

  orders: (params = {}) => request(`/orders${qs(params)}`),
  order: (orderNumber) => request(`/orders/${encodeURIComponent(orderNumber)}`),
  setOrderStatus: (orderNumber, status) =>
    request(`/orders/${encodeURIComponent(orderNumber)}`, { method: 'PATCH', body: { status } }),

  shipOrder: (orderNumber, parcel) => request(`/orders/${encodeURIComponent(orderNumber)}/ship`, { method: 'POST', body: parcel }),
  orderLabel: (orderNumber) => request(`/orders/${encodeURIComponent(orderNumber)}/label`, { method: 'POST', body: {} }),
  trackOrder: (orderNumber) => request(`/orders/${encodeURIComponent(orderNumber)}/track`, { method: 'POST', body: {} }),
  markPaid: (orderNumber) => request(`/orders/${encodeURIComponent(orderNumber)}/paid`, { method: 'POST', body: {} }),
  refundOrder: (orderNumber) => request(`/orders/${encodeURIComponent(orderNumber)}/refund`, { method: 'POST', body: {} }),

  alerts: () => request('/alerts'),
  deleteAlert: (id) => request(`/alerts/${id}`, { method: 'DELETE' }),

  reviews: (status) => request(`/reviews${qs({ status })}`).then((d) => d.reviews ?? d),
  setReviewStatus: (id, status) => request(`/reviews/${id}`, { method: 'PATCH', body: { status } }),
  importReviews: (file, options = {}) => {
    const form = new FormData();
    form.append('file', file);
    Object.entries(options).forEach(([k, v]) => form.append(k, v));
    return request('/reviews/import', { method: 'POST', form });
  },
  removeImportedReviews: () => request('/reviews/import', { method: 'DELETE' }),
  deleteReview: (id) => request(`/reviews/${id}`, { method: 'DELETE' }),

  returns: () => request('/returns').then((d) => d.returns ?? d),
  setReturnStatus: (id, status) => request(`/returns/${id}`, { method: 'PATCH', body: { status } }),

  admins: () => request('/admins'),
  createAdmin: (body) => request('/admins', { method: 'POST', body }),
  updateAdmin: (id, body) => request(`/admins/${id}`, { method: 'PATCH', body }),
  deleteAdmin: (id) => request(`/admins/${id}`, { method: 'DELETE' }),

  dbSchema: () => request('/database'),
  dbRows: (table, params) => request(`/database/tables/${encodeURIComponent(table)}${qs(params)}`),
  dbInsert: (table, values) => request(`/database/tables/${encodeURIComponent(table)}`, { method: 'POST', body: { values } }),
  dbUpdate: (table, key, changes) => request(`/database/tables/${encodeURIComponent(table)}`, { method: 'PATCH', body: { key, changes } }),
  dbDelete: (table, key) => request(`/database/tables/${encodeURIComponent(table)}`, { method: 'DELETE', body: { key } }),
  dbQuery: (sql) => request('/database/query', { method: 'POST', body: { sql } }),
};

export const formatPrice = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
export const formatDate = (d) =>
  new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const slugify = (s) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const COLLECTIONS = {
  essentials: 'Essentials',
  'limited-drop': 'Limited drop',
  tanks: 'Tanks',
  tshirts: 'T-shirts',
};
export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'];
export const RETURN_STATUSES = ['requested', 'approved', 'rejected', 'completed'];
export const ORDER_STATUSES = ['payment_pending', 'placed', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled'];
