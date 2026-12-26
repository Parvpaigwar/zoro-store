import Order from '../models/Order.js';
import { restock } from './stock.js';
import { capturePayment, listPayments, razorpayEnabled, refundPayment } from './razorpay.js';
import { shiprocketEnabled, track } from './shiprocket.js';

const PAYMENT_WINDOW = 30 * 60 * 1000; // stock is held this long for an unpaid online order
const TRACKING_AGE = 15 * 60 * 1000;

// Asks Razorpay for a successful payment on this order, capturing it if it is only authorised.
async function findPayment(order) {
  const payments = await listPayments(order.payment.razorpayOrderId);
  const usable = payments.filter((p) => p.amount === order.total * 100 && p.currency === 'INR');
  const captured = usable.find((p) => p.status === 'captured');
  if (captured) return captured;
  const authorised = usable.find((p) => p.status === 'authorized');
  return authorised ? capturePayment(authorised) : null;
}

// Safe to call many times (browser, webhook and timer all do). Returns the current order.
export async function markPaid(razorpayOrderId) {
  const order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId });
  if (!order || order.payment.status !== 'pending') return order;
  const payment = await findPayment(order);
  if (!payment) return order;

  const paid = { 'payment.razorpayPaymentId': payment.id, 'payment.paidAt': new Date() };
  const placed = await Order.findOneAndUpdate(
    { _id: order._id, status: 'payment_pending', 'payment.status': 'pending' },
    { $set: { ...paid, status: 'placed', 'payment.status': 'paid' } },
    { new: true }
  );
  if (placed) return placed;
  // Paid after the order was cancelled: its stock is gone, so the money has to go back.
  await Order.updateOne(
    { _id: order._id, status: 'cancelled', 'payment.status': 'pending' },
    { $set: { ...paid, 'payment.status': 'refund_due' } }
  );
  return Order.findById(order._id);
}

// Cancels an unpaid online order once its payment window has passed.
export async function releaseUnpaid(order) {
  if (Date.now() - order.createdAt.getTime() < PAYMENT_WINDOW || !razorpayEnabled()) return order;
  try {
    const checked = await markPaid(order.payment.razorpayOrderId);
    if (checked.status !== 'payment_pending') return checked;
  } catch (err) {
    console.error(err.message); // can't tell whether it was paid, so keep the order for now
    return order;
  }
  return (await cancelOrder(order, ['payment_pending'])) ?? Order.findById(order._id);
}

export async function releaseAllUnpaid() {
  const old = { status: 'payment_pending', createdAt: { $lt: new Date(Date.now() - PAYMENT_WINDOW) } };
  for (const order of await Order.find(old).limit(50)) await releaseUnpaid(order);
}

// Closes an order and restocks it once. Returns null when its status had already changed.
export async function cancelOrder(order, from, to = 'cancelled') {
  const paid = order.payment?.status === 'paid';
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: { $in: from } },
    { $set: { status: to, ...(paid && { 'payment.status': 'refund_due' }) } },
    { new: true }
  );
  if (updated) await restock(order.items);
  return updated;
}

export async function refundOrder(order) {
  // Claim first, so a double click can't refund twice.
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, 'payment.status': 'refund_due' },
    { $set: { 'payment.status': 'refunding' } },
    { new: true }
  );
  if (!claimed) return null;
  // Paid over WhatsApp: the admin sends the money back and this only records it.
  if (!claimed.payment.razorpayPaymentId) {
    return Order.findByIdAndUpdate(order._id, { $set: { 'payment.status': 'refunded' } }, { new: true });
  }
  try {
    await refundPayment(claimed.payment.razorpayPaymentId, claimed.total * 100);
  } catch (err) {
    // A clear refusal can be retried; after a timeout the refund may exist, so leave it for a manual check.
    if (err.message.startsWith('Razorpay')) await Order.updateOne({ _id: order._id }, { $set: { 'payment.status': 'refund_due' } });
    throw err;
  }
  return Order.findByIdAndUpdate(order._id, { $set: { 'payment.status': 'refunded' } }, { new: true });
}

// Shiprocket status ids
const DELIVERED = 7;
const RETURNED = 10; // RTO delivered back to us
const MOVING = new Set([6, 17, 18, 38, 42]); // shipped, out for delivery, in transit, at destination hub, picked up

export async function applyTracking(order, info) {
  const set = { 'shipment.syncedAt': new Date() };
  if (info) {
    set['shipment.status'] = info.status;
    set['shipment.statusId'] = info.statusId;
    if (info.etd) set['shipment.etd'] = info.etd;
    if (info.events.length) set['shipment.events'] = info.events;
  }
  await Order.updateOne({ _id: order._id }, { $set: set });
  if (info?.statusId === DELIVERED) {
    await Order.updateOne(
      { _id: order._id, status: { $in: ['placed', 'confirmed', 'shipped'] } },
      { $set: { status: 'delivered', deliveredAt: new Date(), ...(order.paymentMethod === 'cod' && { 'payment.status': 'paid', 'payment.paidAt': new Date() }) } }
    );
  } else if (info?.statusId === RETURNED) {
    await cancelOrder(order, ['placed', 'confirmed', 'shipped'], 'returned');
  } else if (MOVING.has(info?.statusId)) {
    await Order.updateOne({ _id: order._id, status: { $in: ['placed', 'confirmed'] } }, { $set: { status: 'shipped' } });
  }
  return Order.findById(order._id);
}

// Refreshes tracking when it is stale. Never fails the page if Shiprocket is down.
export async function syncTracking(order, force = false) {
  const s = order.shipment;
  if (!s?.awb || !shiprocketEnabled() || ['delivered', 'returned', 'cancelled'].includes(order.status)) return order;
  if (!force && s.syncedAt && Date.now() - s.syncedAt.getTime() < TRACKING_AGE) return order;
  try {
    return await applyTracking(order, await track(s.awb));
  } catch (err) {
    if (force) throw err;
    console.error(err.message);
    return order;
  }
}
