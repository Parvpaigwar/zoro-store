import { Router } from 'express';
import Order from '../../models/Order.js';
import { requireRole } from '../../middleware/auth.js';
import { cancelOrder, refundOrder, syncTracking } from '../../lib/orders.js';
import { assignAwb, cancelShipment, createShipment, getLabel, requestPickup, shiprocketEnabled } from '../../lib/shiprocket.js';
import { searchRegex, text } from '../../lib/input.js';

const router = Router();

// Allowed moves; delivered, returned and cancelled are final. payment_pending moves on its own when paid.
const TRANSITIONS = {
  payment_pending: ['cancelled'],
  placed: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: [],
  returned: [],
  cancelled: [],
};

const view = (order) => ({
  order,
  nextStatuses: TRANSITIONS[order.status],
  courier: { enabled: shiprocketEnabled(), parcel: defaultParcel(order) },
});

// Rough parcel size from the number of packs; the admin can correct it before booking.
function defaultParcel(order) {
  const pieces = order.items.reduce((n, i) => n + i.quantity * (Number(/(\d+)-pack/i.exec(i.name)?.[1]) || 1), 0);
  return { weight: Math.max(0.3, Math.round(pieces * 25) / 100), length: 30, breadth: 25, height: Math.max(3, pieces * 2) };
}

const asyncOrder = (fn) => async (req, res) => {
  const order = await Order.findOne({ orderNumber: req.params.orderNumber });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  try {
    await fn(order, req, res);
  } catch (err) {
    // Courier and payment errors are useful to the admin, so show them.
    if (!/^(Shiprocket|Razorpay)/.test(err.message)) throw err;
    res.status(502).json({ message: err.message });
  }
};

// GET /api/admin/orders?status=&q=&page=1&limit=20
router.get('/', async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = {};
  const status = text(req.query.status);
  const q = text(req.query.q);
  if (status) filter.status = status;
  if (q) {
    const rx = searchRegex(q);
    filter.$or = [{ orderNumber: rx }, { 'customer.name': rx }, { 'customer.email': rx }, { 'customer.phone': rx }];
  }
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ orders, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/:orderNumber', asyncOrder(async (order, _req, res) => res.json(view(await syncTracking(order)))));

// PATCH /api/admin/orders/:orderNumber  { status }
router.patch('/:orderNumber', asyncOrder(async (order, req, res) => {
  const { status } = req.body ?? {};
  if (!TRANSITIONS[order.status]?.includes(status)) {
    return res.status(400).json({ message: `Can't move an order from ${order.status} to ${status}` });
  }
  let updated;
  if (status === 'cancelled' || status === 'returned') {
    if (status === 'cancelled' && order.shipment?.srOrderId) await cancelShipment(order.shipment.srOrderId);
    updated = await cancelOrder(order, [order.status], status);
  } else {
    const set = { status };
    if (status === 'delivered') {
      set.deliveredAt = new Date();
      if (order.paymentMethod === 'cod') Object.assign(set, { 'payment.status': 'paid', 'payment.paidAt': new Date() });
    }
    // Conditional, so two admins can't both apply the same move.
    updated = await Order.findOneAndUpdate({ _id: order._id, status: order.status }, { $set: set }, { new: true });
  }
  if (!updated) return res.status(409).json({ message: 'Order was changed by someone else — refresh' });
  res.json(view(updated));
}));

// POST /api/admin/orders/:orderNumber/ship { weight, length, breadth, height }
// Books the parcel in steps and saves after each, so a failed booking continues where it stopped.
router.post('/:orderNumber/ship', asyncOrder(async (order, req, res) => {
  if (!shiprocketEnabled()) return res.status(400).json({ message: 'Add the Shiprocket details to the server settings first' });
  if (!['placed', 'confirmed'].includes(order.status)) {
    return res.status(400).json({ message: `This order is ${order.status} and can't be booked` });
  }
  if (order.paymentMethod === 'prepaid' && order.payment.status !== 'paid') {
    return res.status(400).json({ message: 'Mark the payment as received before booking the courier' });
  }
  const parcel = {};
  for (const [key, min, max] of [['weight', 0.05, 30], ['length', 1, 150], ['breadth', 1, 150], ['height', 1, 150]]) {
    parcel[key] = Number(req.body?.[key]);
    if (!(parcel[key] >= min && parcel[key] <= max)) return res.status(400).json({ message: `Please enter a valid ${key}` });
  }
  const now = new Date();
  const locked = await Order.findOneAndUpdate(
    { _id: order._id, $or: [{ 'shipment.busyUntil': null }, { 'shipment.busyUntil': { $lt: now } }] },
    { $set: { 'shipment.busyUntil': new Date(now.getTime() + 90 * 1000) } },
    { new: true }
  );
  if (!locked) return res.status(409).json({ message: 'This parcel is already being booked. Refresh in a minute' });

  const save = (fields) => {
    const set = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`shipment.${k}`, v]));
    return Order.findByIdAndUpdate(order._id, { $set: set }, { new: true });
  };
  try {
    let current = locked;
    if (!current.shipment.shipmentId) current = await save(await createShipment(current, parcel));
    if (!current.shipment.awb) current = await save(await assignAwb(current.shipment.shipmentId));
    if (!current.shipment.pickupRequested) {
      await requestPickup(current.shipment.shipmentId);
      await save({ pickupRequested: true });
    }
    await Order.updateOne({ _id: order._id, status: 'placed' }, { $set: { status: 'confirmed' } });
  } finally {
    await Order.updateOne({ _id: order._id }, { $unset: { 'shipment.busyUntil': 1 } });
  }
  res.json(view(await Order.findById(order._id)));
}));

// POST /api/admin/orders/:orderNumber/paid: records a prepaid order that was paid over WhatsApp.
router.post('/:orderNumber/paid', asyncOrder(async (order, _req, res) => {
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, paymentMethod: 'prepaid', 'payment.status': 'pending', 'payment.razorpayOrderId': null, status: { $in: ['placed', 'confirmed', 'shipped', 'delivered'] } },
    { $set: { 'payment.status': 'paid', 'payment.paidAt': new Date() } },
    { new: true }
  );
  if (!updated) return res.status(400).json({ message: "This order can't be marked as paid" });
  res.json(view(updated));
}));

router.post('/:orderNumber/label', asyncOrder(async (order, _req, res) => {
  if (!order.shipment?.awb) return res.status(400).json({ message: 'Book the parcel first' });
  res.json({ url: await getLabel(order.shipment.shipmentId) });
}));

router.post('/:orderNumber/track', asyncOrder(async (order, _req, res) => res.json(view(await syncTracking(order, true)))));

// Sends the full amount back through Razorpay. Only for orders marked refund_due.
router.post('/:orderNumber/refund', requireRole('superadmin'), asyncOrder(async (order, _req, res) => {
  const updated = await refundOrder(order);
  if (!updated) return res.status(400).json({ message: 'There is no refund due on this order' });
  res.json(view(updated));
}));

export default router;
