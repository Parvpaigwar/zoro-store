import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, assetUrl, formatPrice } from '../lib/api.js';
import { limitOf, useCart } from '../context/CartContext.jsx';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import { payOnline } from '../lib/payOnline.js';
import { site } from '../config/site.js';
import { whatsappOrderUrl } from '../lib/whatsappOrder.js';
import { rememberOrder } from '../lib/recentOrders.js';
import './Checkout.css';

const STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

const EMPTY = { email: '', phone: '', name: '', line1: '', line2: '', city: '', pincode: '', state: '' };

// Accepts 98765 43210, 098765 43210 and +91 98765 43210.
const normalizePhone = (v) => {
  const d = v.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
};

const required = (message) => (v) => (v.trim() ? '' : message);
const RULES = {
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Enter a valid email address'),
  phone: (v) => (/^[6-9]\d{9}$/.test(normalizePhone(v)) ? '' : 'Enter a valid 10-digit Indian mobile number'),
  name: required('Enter your full name'),
  line1: required('Enter your address'),
  city: required('Enter your city'),
  state: required('Select your state'),
  pincode: (v) => (/^[1-9]\d{5}$/.test(v.trim()) ? '' : 'Enter a valid 6-digit PIN code'),
};

function Field({ name, label, form, options, ...input }) {
  const { values, errors, setValue, check } = form;
  const Tag = options ? 'select' : 'input';
  const error = errors[name];
  return (
    <div className={`co-field co-field--${name}`}>
      <div className="co-control">
        <Tag
          id={`co-${name}`}
          name={name}
          placeholder={options ? undefined : ' '}
          className={options && !values[name] ? 'is-empty' : undefined}
          value={values[name]}
          onChange={(e) => setValue(name, e.target.value)}
          onBlur={() => values[name] && check(name)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `co-${name}-error` : undefined}
          aria-required={Boolean(RULES[name])}
          {...input}
        >
          {options && [<option key="" value="" disabled hidden />, ...options.map((o) => <option key={o}>{o}</option>)]}
        </Tag>
        <label htmlFor={`co-${name}`}>{label}</label>
      </div>
      {error && <p className="co-error" id={`co-${name}-error`}>{error}</p>}
    </div>
  );
}

// Cart lines are stored in the browser, so price and stock are re-read before ordering.
const fetchLive = (items) =>
  Promise.all(
    [...new Set(items.map((i) => i.slug))].map((slug) =>
      api.product(slug).then(
        (p) => [slug, p],
        (e) => [slug, e.status === 404 ? null : undefined]
      )
    )
  ).then(Object.fromEntries);

function toLine(item, live) {
  const product = live?.[item.slug];
  if (product === undefined) return { ...item, available: item.quantity };
  const available = limitOf(product?.sizes?.find((s) => s.size === item.size)?.stock ?? 0);
  return { ...item, price: product?.price ?? item.price, available };
}

function PayOption({ value, pay, onPick, label, note, price }) {
  return (
    <label className={`co-choice co-choice--pay${pay === value ? ' is-on' : ''}`}>
      <input type="radio" name="payment" value={value} checked={pay === value} onChange={() => onPick(value)} />
      <span>
        {label}
        <small>{note}</small>
      </span>
      <strong>{price}</strong>
    </label>
  );
}

function DeliveryEstimate({ pincode }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    setInfo(null);
    if (!/^[1-9]\d{5}$/.test(pincode)) return;
    let alive = true;
    api.delivery(pincode).then((d) => alive && setInfo(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [pincode]);
  if (!info) return null;
  return (
    <p className="co-note" role="status">
      {!info.serviceable
        ? `We may not be able to deliver to ${pincode} yet. We will contact you if there is a problem.`
        : info.days
          ? `Courier time to ${pincode}: about ${info.days} days after dispatch.`
          : `We deliver to ${pincode}.`}
    </p>
  );
}

export default function Checkout() {
  useTitle('Checkout');
  const navigate = useNavigate();
  const { items, update, remove, clear } = useCart();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const sending = useRef(false);
  const checkoutKey = useRef(null);
  const [method, setMethod] = useState(null);
  const { data: shop } = useFetch(() => api.shop(), []);
  const { data: live, loading } = useFetch(() => fetchLive(items), [refresh]);

  const lines = items.map((i) => toLine(i, live));
  const onlinePayment = Boolean(shop?.onlinePayment);
  const onWhatsapp = !onlinePayment && Boolean(site.whatsapp);
  const canPrepay = onlinePayment || onWhatsapp;
  const pay = canPrepay ? method ?? 'prepaid' : 'cod';
  const codFee = shop?.codFee ?? 150;
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const total = subtotal + (pay === 'cod' ? codFee : 0);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const blocked = lines.some((l) => l.available < l.quantity);

  const form = {
    values,
    errors,
    setValue: (name, value) => {
      setValues((v) => ({ ...v, [name]: value }));
      setErrors((e) => ({ ...e, [name]: '' }));
    },
    check: (name) => setErrors((e) => ({ ...e, [name]: RULES[name]?.(values[name]) || '' })),
  };

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current || blocked || loading) return;
    const found = Object.fromEntries(Object.entries(RULES).map(([k, rule]) => [k, rule(values[k])]));
    setErrors(found);
    const firstBad = Object.keys(EMPTY).find((k) => found[k]);
    if (firstBad) {
      document.getElementById(`co-${firstBad}`)?.focus();
      return;
    }

    sending.current = true;
    setBusy(true);
    setServerError('');
    const v = Object.fromEntries(Object.entries(values).map(([k, val]) => [k, val.trim()]));
    try {
      const cart = JSON.stringify([items, values, pay]);
      if (checkoutKey.current?.cart !== cart) checkoutKey.current = { cart, id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}` };
      const order = await api.createOrder({
        checkoutKey: checkoutKey.current.id,
        paymentMethod: pay,
        items: items.map(({ productId, size, quantity }) => ({ productId, size, quantity })),
        customer: { name: v.name, email: v.email, phone: normalizePhone(v.phone) },
        shippingAddress: { line1: v.line1, line2: v.line2, city: v.city, state: v.state, pincode: v.pincode },
      });
      rememberOrder(order.orderNumber);
      // An unpaid order keeps its items reserved, and its page offers to pay again.
      const paid = order.checkout ? await payOnline(order).catch(() => false) : true;
      navigate(`/order/${encodeURIComponent(order.orderNumber)}`, { replace: true, state: { placed: paid } });
      clear();
      // The order is saved first, so it is safe even if WhatsApp never opens. The pause lets the cart save.
      if (onWhatsapp) setTimeout(() => window.location.assign(whatsappOrderUrl(order)), 400);
    } catch (err) {
      sending.current = false;
      setBusy(false);
      setServerError(
        err.status ? err.message : 'We could not reach the store. Please check your connection and try again.'
      );
      if (err.status && err.status < 500) setRefresh((n) => n + 1);
    }
  };

  if (!items.length && !busy) {
    return (
      <section className="co-empty">
        <h1>Your cart is empty</h1>
        <p>Add something to your cart before checking out.</p>
        <Link className="btn-pill" to="/collections/all">Continue shopping</Link>
      </section>
    );
  }

  return (
    <div className="co">
      <h1 className="sr-only">Checkout</h1>
      <div className="co-main">
        <form className="co-form" onSubmit={submit} noValidate>
          <section>
            <h2>Contact</h2>
            <div className="co-grid">
              <Field form={form} name="email" label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" />
              <Field form={form} name="phone" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" />
            </div>
          </section>

          <section>
            <h2>Delivery</h2>
            <div className="co-grid">
              <Field form={form} name="name" label="Full name" maxLength={100} autoComplete="name" />
              <Field form={form} name="line1" label="House no., building, street" maxLength={200} autoComplete="address-line1" />
              <Field form={form} name="line2" label="Area, landmark (optional)" maxLength={200} autoComplete="address-line2" />
              <Field form={form} name="city" label="City" maxLength={100} autoComplete="address-level2" />
              <Field form={form} name="pincode" label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" />
              <Field form={form} name="state" label="State" options={STATES} autoComplete="address-level1" />
            </div>
          </section>

          <section>
            <h2>Shipping method</h2>
            <div className="co-choice">
              <span>Standard delivery across India</span>
              <strong>INCLUDED</strong>
            </div>
            {shop?.deliveryCheck && <DeliveryEstimate pincode={values.pincode.trim()} />}
          </section>

          <section>
            <h2>Payment</h2>
            <fieldset className="co-pay">
              <legend className="sr-only">Payment method</legend>
              {canPrepay && (
                <PayOption value="prepaid" pay={pay} onPick={setMethod} label="Pay online" note={onWhatsapp ? 'We send the payment details on WhatsApp. Delivery included.' : 'UPI, cards, netbanking. Delivery included.'} price={formatPrice(subtotal)} />
              )}
              <PayOption value="cod" pay={pay} onPick={setMethod} label="Cash on delivery" note={`Adds ${formatPrice(codFee)} to the order.`} price={formatPrice(subtotal + codFee)} />
            </fieldset>
            <p className="co-note">
              {onWhatsapp
                ? 'WhatsApp opens next with your order details filled in. Press send to confirm the order with us.'
                : pay === 'cod' ? `Pay ${formatPrice(total)} when your order arrives.` : 'You will pay securely through Razorpay in the next step.'}
            </p>
          </section>

          <div role="alert">
            {(serverError || blocked) && (
              <div className="co-alert">
                <p>{serverError || 'Some items in your cart are no longer available in this quantity.'}</p>
                {blocked && (
                  <button
                    type="button"
                    onClick={() => document.getElementById('co-summary').scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  >
                    Review the highlighted items to continue
                  </button>
                )}
              </div>
            )}
          </div>

          <button className="btn-pill co-submit" type="submit" disabled={busy || blocked || loading || !shop}>
            {busy ? 'Please wait…' : onWhatsapp ? 'Order on WhatsApp' : pay === 'cod' ? 'Place order' : `Pay ${formatPrice(total)}`}
          </button>
          <p className="co-terms">
            By placing your order you agree to our <Link to="/policies/terms-of-service">Terms</Link>,{' '}
            <Link to="/policies/privacy-policy">Privacy policy</Link> and{' '}
            <Link to="/policies/refund-policy">Refund policy</Link>.
          </p>
        </form>
      </div>

      <aside className="co-side" aria-label="Order summary">
        <button
          type="button"
          className="co-toggle"
          aria-expanded={summaryOpen || blocked}
          aria-controls="co-summary"
          onClick={() => setSummaryOpen((o) => !o)}
        >
          <span>
            Order summary ({count})
            <svg width="11" height="7" viewBox="0 0 11 7" aria-hidden="true">
              <path d="M1 1l4.5 4.5L10 1" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </span>
          <strong>{formatPrice(total)}</strong>
        </button>

        <div className={`co-summary${summaryOpen || blocked ? ' is-open' : ''}`} id="co-summary">
          <ul className="co-lines">
            {lines.map((l) => (
              <li key={l.key} className={l.available < l.quantity ? 'is-bad' : undefined}>
                <span className="co-thumb">
                  {l.image && <img src={assetUrl(l.image)} alt="" />}
                  <span className="co-qty" aria-label={`Quantity ${l.quantity}`}>{l.quantity}</span>
                </span>
                <span className="co-line-info">
                  <Link to={`/products/${l.slug}`}>{l.name}</Link>
                  {l.size && <small>Size {l.size}</small>}
                  {l.available < l.quantity && (
                    <span className="co-fix">
                      {l.available > 0 ? `Only ${l.available} left` : 'Sold out'}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setServerError('');
                          if (l.available > 0) update(l.key, l.available);
                          else remove(l.key);
                        }}
                      >
                        {l.available > 0 ? `Change to ${l.available}` : 'Remove'}
                      </button>
                    </span>
                  )}
                </span>
                <span>{formatPrice(l.price * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="co-totals">
            <div><dt>Subtotal</dt><dd>{formatPrice(subtotal)}</dd></div>
            <div><dt>Delivery</dt><dd>Included</dd></div>
            {pay === 'cod' && <div><dt>Cash on delivery charge</dt><dd>{formatPrice(codFee)}</dd></div>}
            <div className="co-total"><dt>Total</dt><dd>{formatPrice(total)}</dd></div>
          </dl>
          <Link className="co-edit" to="/cart">Edit cart</Link>
        </div>
      </aside>
    </div>
  );
}
