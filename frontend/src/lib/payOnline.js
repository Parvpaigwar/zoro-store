import { site } from '../config/site.js';
import { api } from './api.js';

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
let loading;

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT;
    el.onload = resolve;
    el.onerror = () => {
      loading = undefined;
      el.remove();
      reject(new Error('The payment window could not load. Check your connection and try again.'));
    };
    document.head.append(el);
  });
  return loading;
}

// Opens Razorpay for an order. Resolves true once the server has confirmed the payment, false if it was closed.
export async function payOnline(order) {
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    new window.Razorpay({
      key: order.checkout.key,
      order_id: order.checkout.orderId,
      amount: order.checkout.amount,
      currency: 'INR',
      name: site.name,
      description: `Order ${order.orderNumber}`,
      prefill: { name: order.customer.name, email: order.customer.email, contact: `+91${order.customer.phone}` },
      theme: { color: '#000000' },
      handler: (r) =>
        api
          .confirmPayment(order.orderNumber, { paymentId: r.razorpay_payment_id, signature: r.razorpay_signature })
          .then((o) => resolve(o.status !== 'payment_pending'))
          .catch(reject),
      modal: { ondismiss: () => resolve(false) },
    }).open();
  });
}
