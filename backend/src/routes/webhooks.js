import crypto from 'node:crypto';
import express, { Router } from 'express';
import Order from '../models/Order.js';
import { applyTracking, markPaid } from '../lib/orders.js';
import { validWebhookSignature } from '../lib/razorpay.js';
import { fromWebhook } from '../lib/shiprocket.js';

const router = Router();

// POST /api/webhooks/payments: Razorpay events payment.captured, payment.authorized and order.paid
router.post('/payments', express.raw({ type: '*/*', limit: '200kb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !validWebhookSignature(req.body, req.get('x-razorpay-signature'))) {
    return res.status(400).json({ message: 'Invalid signature' });
  }
  const event = JSON.parse(req.body.toString());
  const razorpayOrderId = event.payload?.payment?.entity?.order_id;
  // The event is only a hint: markPaid asks Razorpay for the real payment state.
  if (typeof razorpayOrderId === 'string') await markPaid(razorpayOrderId);
  res.json({ ok: true });
});

const sameKey = (given) => {
  const expected = process.env.SHIPROCKET_WEBHOOK_TOKEN;
  if (!expected || typeof given !== 'string') return false;
  const hash = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(hash(expected), hash(given));
};

// POST /api/webhooks/courier: Shiprocket tracking. Its URL may not contain "shiprocket", "sr" or "kr".
router.post('/courier', express.json({ limit: '500kb' }), async (req, res) => {
  if (!sameKey(req.get('x-api-key'))) return res.status(401).json({ message: 'Invalid key' });
  const awb = req.body?.awb;
  const order = (typeof awb === 'string' || typeof awb === 'number') && (await Order.findOne({ 'shipment.awb': String(awb) }));
  if (order) await applyTracking(order, fromWebhook(req.body));
  res.status(200).json({ ok: true });
});

export default router;
