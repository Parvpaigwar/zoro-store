import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { payOnline } from '../lib/payOnline.js';
import { site } from '../config/site.js';
import { whatsappOrderUrl } from '../lib/whatsappOrder.js';
import Tracking from '../components/Tracking.jsx';
import { api, assetUrl, formatPrice } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import './OrderConfirmation.css';

const STEPS = ['placed', 'confirmed', 'shipped', 'delivered'];

const PREPAID_LABEL = {
  pending: 'Online payment not completed',
  paid: 'Paid online',
  refund_due: 'Refund being arranged',
  refunding: 'Refund being arranged',
  refunded: 'Refunded',
};

function PayAgain({ order, onDone }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const pay = async () => {
    setBusy(true);
    setMessage('');
    try {
      if (await payOnline(order)) return onDone();
      setMessage('The payment was not completed.');
    } catch (err) {
      setMessage(err.message);
    }
    setBusy(false);
  };
  return (
    <div className="oc-pay">
      <button type="button" className="btn-pill" disabled={busy} onClick={pay}>
        {busy ? 'Please wait…' : `Pay ${formatPrice(order.total)}`}
      </button>
      <p role="alert">{message}</p>
    </div>
  );
}

export default function OrderConfirmation() {
  const { orderNumber } = useParams();
  const justPlaced = Boolean(useLocation().state?.placed);
  const [version, setVersion] = useState(0);
  const { data: order, error, loading } = useFetch(() => api.order(orderNumber), [orderNumber, version]);
  useTitle(`Order ${orderNumber}`);

  if (loading) return <p className="oc-message" role="status">Loading your order…</p>;
  if (error) {
    const missing = error.status === 404;
    return (
      <section className="oc-message">
        <h1>{missing ? 'Order not found' : 'We could not load your order'}</h1>
        <p>
          {missing
            ? 'Please check the order number and try again.'
            : `Your order number is ${orderNumber}. Refresh this page in a moment.`}
        </p>
        <Link className="btn-pill" to="/collections/all">Continue shopping</Link>
      </section>
    );
  }

  const { customer, shippingAddress: address, items, status } = order;
  const cancelled = status === 'cancelled' || status === 'returned';
  const unpaid = status === 'payment_pending';
  const prepaid = order.paymentMethod === 'prepaid';
  const awaitingWhatsapp = Boolean(site.whatsapp) && status === 'placed' && order.payment?.status === 'pending' && !order.payment.razorpayOrderId;
  const reached = STEPS.indexOf(status);

  return (
    <div className="oc">
      <header className="oc-head">
        {!cancelled && !unpaid && (
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="26" cy="26" r="25" />
            <path d="M16 27l7 7 14-16" />
          </svg>
        )}
        <p>Order {order.orderNumber}</p>
        <h1>{unpaid ? 'Payment not completed' : justPlaced ? `Thank you, ${customer.name.split(' ')[0]}` : 'Your order'}</h1>
        <p className="oc-sub">
          {status === 'returned'
            ? 'This parcel could not be delivered and came back to us.'
            : cancelled
            ? 'This order has been cancelled.'
            : unpaid
            ? 'We are holding your items for a short time. Pay now to place the order. If money has already left your account, refresh this page in a minute.'
            : awaitingWhatsapp
            ? 'Send us your order on WhatsApp so we can confirm it. Save your order number too.'
            : 'Save your order number. You will need it for a return or exchange.'}
        </p>
      </header>

      {unpaid && order.checkout && <PayAgain order={order} onDone={() => setVersion((v) => v + 1)} />}

      {awaitingWhatsapp && (
        <div className="oc-pay">
          <a className="btn-pill" href={whatsappOrderUrl(order)}>Send order on WhatsApp</a>
        </div>
      )}

      {!cancelled && !unpaid && (
        <ol className="oc-steps">
          {STEPS.map((step, i) => (
            <li key={step} className={i <= reached ? 'is-done' : undefined} aria-current={i === reached ? 'step' : undefined}>
              {step}
            </li>
          ))}
        </ol>
      )}

      <Tracking order={order} />

      <section className="oc-card">
        <h2>Items</h2>
        <ul>
          {items.map((item) => (
            <li key={`${item.product}:${item.size}`}>
              {item.image ? <img src={assetUrl(item.image)} alt="" /> : <span />}
              <span>
                <Link to={`/products/${item.slug}`}>{item.name}</Link>
                <small>{item.size && `Size ${item.size} · `}Qty {item.quantity}</small>
              </span>
              <span>{formatPrice(item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl>
          <div><dt>Subtotal</dt><dd>{formatPrice(order.subtotal)}</dd></div>
          <div><dt>Delivery</dt><dd>Included</dd></div>
          {order.codFee > 0 && <div><dt>Cash on delivery charge</dt><dd>{formatPrice(order.codFee)}</dd></div>}
          <div className="oc-total"><dt>Total</dt><dd>{formatPrice(order.total)}</dd></div>
        </dl>
      </section>

      <section className="oc-card oc-info">
        <div>
          <h2>Delivering to</h2>
          <address>
            {customer.name}<br />
            {address.line1}<br />
            {address.line2 && <>{address.line2}<br /></>}
            {address.city}, {address.state} {address.pincode}
          </address>
        </div>
        <div>
          <h2>Contact</h2>
          <p>{customer.email}</p>
          <p>{customer.phone}</p>
        </div>
        <div>
          <h2>Payment</h2>
          <p>{prepaid ? (order.payment?.status === 'pending' && !unpaid ? 'Prepaid, payment not received yet' : PREPAID_LABEL[order.payment?.status]) : 'Cash on delivery'}</p>
          {!prepaid && !cancelled && status !== 'delivered' && <p>Please keep {formatPrice(order.total)} ready.</p>}
        </div>
      </section>

      <div className="oc-actions">
        <Link className="btn-pill" to="/collections/all">Continue shopping</Link>
        {status === 'delivered' && (
          <Link className="btn-pill btn-pill--ghost" to={`/pages/returns?order=${encodeURIComponent(order.orderNumber)}`}>
            Return or exchange
          </Link>
        )}
      </div>
    </div>
  );
}
