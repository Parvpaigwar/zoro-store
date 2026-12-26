import { useState } from 'react';
import CourierCard from '../components/CourierCard.jsx';
import { Link, useParams } from 'react-router-dom';
import { ConfirmButton, ErrorNote, Loading, PageHead, StatusBadge, Toast } from '../components/ui.jsx';
import { api, assetUrl, formatDate, formatPrice } from '../lib/api.js';
import useFetch from '../lib/useFetch.js';

const ACTION_LABEL = { confirmed: 'Confirm order', shipped: 'Mark as shipped', delivered: 'Mark as delivered', returned: 'Came back undelivered' };
const PAYMENT = { pending: 'not paid yet', paid: 'paid', refund_due: 'refund due', refunding: 'refund in progress, check Razorpay', refunded: 'refunded' };

export default function OrderDetail() {
  const { orderNumber } = useParams();
  const { data, loading, error, setData } = useFetch(() => api.order(orderNumber), [orderNumber]);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const { order, nextStatuses } = data;
  const a = order.shippingAddress;

  const run = async (action, message) => {
    setBusy(true);
    setActionError(null);
    try {
      setData(await action());
      setToast(message);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const move = (status) => run(() => api.setOrderStatus(order.orderNumber, status), `Order ${status}`);
  const forward = nextStatuses.filter((s) => s !== 'cancelled');

  return (
    <>
      <PageHead title={<span className="mono">{order.orderNumber}</span>}>
        <Link to="/orders" className="btn btn-ghost">Back</Link>
      </PageHead>
      <p className="muted subhead">Placed {formatDate(order.createdAt)} · <StatusBadge status={order.status} /></p>
      <ErrorNote error={actionError} />

      <div className="form-grid">
        <div className="form-main">
          <section className="card">
            <div className="card-head"><h2>Items</h2></div>
            <table className="table">
              <tbody>
                {order.items.map((i) => (
                  <tr key={`${i.slug}-${i.size || ''}`}>
                    <td className="prod-cell">
                      <img src={assetUrl(i.image)} alt="" />
                      <span><strong>{i.name}</strong>{i.size && <span className="small block">Size {i.size}</span>}<span className="muted small block">{formatPrice(i.price)} × {i.quantity}</span></span>
                    </td>
                    <td className="num">{formatPrice(i.price * i.quantity)}</td>
                  </tr>
                ))}
                <tr><td className="muted">Subtotal</td><td className="num">{formatPrice(order.subtotal)}</td></tr>
                <tr><td className="muted">Delivery</td><td className="num">Included</td></tr>
                {order.codFee > 0 && <tr><td className="muted">Cash on delivery charge</td><td className="num">{formatPrice(order.codFee)}</td></tr>}
                <tr className="row-total"><td>Total · {order.paymentMethod === 'cod' ? 'Cash on delivery' : 'Prepaid'} · {PAYMENT[order.payment?.status]}</td><td className="num">{formatPrice(order.total)}</td></tr>
              </tbody>
            </table>
          </section>
        </div>

        <div className="form-side">
          <section className="card pad">
            <h2>Fulfilment</h2>
            {nextStatuses.length === 0 ? (
              <p className="muted small">This order is {order.status}. No further actions.</p>
            ) : (
              <div className="stack">
                {forward.map((s) => (
                  <button key={s} className="btn btn-primary btn-block" disabled={busy} onClick={() => move(s)}>{ACTION_LABEL[s]}</button>
                ))}
                {nextStatuses.includes('cancelled') && (
                  <>
                    <ConfirmButton className="btn btn-ghost btn-block" confirmLabel="Yes, cancel order" disabled={busy} onConfirm={() => move('cancelled')}>
                      Cancel order
                    </ConfirmButton>
                    <p className="muted small">Cancelling puts the items back in stock.</p>
                  </>
                )}
              </div>
            )}
          </section>

          {order.paymentMethod === 'prepaid' && order.payment?.status === 'pending' && !order.payment.razorpayOrderId && !['cancelled', 'returned'].includes(order.status) && (
            <section className="card pad">
              <h2>Payment</h2>
              <p className="muted small">Collect {formatPrice(order.total)} on WhatsApp, check that it reached your account, then mark it here.</p>
              <ConfirmButton className="btn btn-primary btn-block" confirmLabel={`Yes, ${formatPrice(order.total)} received`} disabled={busy} onConfirm={() => run(() => api.markPaid(order.orderNumber), 'Payment recorded')}>
                Payment received
              </ConfirmButton>
            </section>
          )}

          {order.payment?.status === 'refund_due' && (
            <section className="card pad">
              <h2>Refund</h2>
              <p className="muted small">This order was closed after the customer paid {formatPrice(order.total)}.{!order.payment.razorpayPaymentId && ' Send the money back yourself first, then record it here.'}</p>
              <ConfirmButton className="btn btn-primary btn-block" confirmLabel={order.payment.razorpayPaymentId ? `Yes, refund ${formatPrice(order.total)}` : 'Yes, I sent it back'} disabled={busy} onConfirm={() => run(() => api.refundOrder(order.orderNumber), order.payment.razorpayPaymentId ? 'Refund sent' : 'Refund recorded')}>
                {order.payment.razorpayPaymentId ? 'Refund through Razorpay' : 'Mark refund as sent'}
              </ConfirmButton>
            </section>
          )}

          <CourierCard key={order.orderNumber} data={data} busy={busy} run={run} />

          <section className="card pad">
            <h2>Customer</h2>
            <p>
              <strong>{order.customer.name}</strong><br />
              <a href={`mailto:${order.customer.email}`}>{order.customer.email}</a><br />
              <a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a><br />
              <a href={`https://wa.me/91${order.customer.phone}`} target="_blank" rel="noreferrer">Open WhatsApp chat</a>
            </p>
            <h2>Ship to</h2>
            <p>
              {a.line1}{a.line2 ? <><br />{a.line2}</> : null}<br />
              {a.city}, {a.state} {a.pincode}
            </p>
          </section>
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast('')} />
    </>
  );
}
