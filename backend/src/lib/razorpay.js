import crypto from 'node:crypto';

const API = 'https://api.razorpay.com/v1';
const keyId = () => process.env.RAZORPAY_KEY_ID || '';
const keySecret = () => process.env.RAZORPAY_KEY_SECRET || '';

export const razorpayEnabled = () => Boolean(keyId() && keySecret());
export const razorpayKeyId = keyId;

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${keyId()}:${keySecret()}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay: ${data.error?.description || res.status}`);
  return data;
}

export const createPaymentOrder = (order) =>
  call('POST', '/orders', { amount: order.total * 100, currency: 'INR', receipt: order.orderNumber });

export const listPayments = async (razorpayOrderId) =>
  (await call('GET', `/orders/${encodeURIComponent(razorpayOrderId)}/payments`)).items ?? [];

export const capturePayment = (payment) =>
  call('POST', `/payments/${encodeURIComponent(payment.id)}/capture`, {
    amount: payment.amount,
    currency: payment.currency,
  });

export const refundPayment = (paymentId, amountPaise) =>
  call('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise });

const matches = (message, secret, signature) => {
  if (!secret || typeof signature !== 'string') return false;
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(message).digest('hex'));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

export const validCheckoutSignature = (razorpayOrderId, paymentId, signature) =>
  matches(`${razorpayOrderId}|${paymentId}`, keySecret(), signature);

// rawBody must be the untouched request bytes.
export const validWebhookSignature = (rawBody, signature) =>
  matches(rawBody, process.env.RAZORPAY_WEBHOOK_SECRET, signature);
