import { Router } from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import { publicWriteLimiter } from '../middleware/limit.js';
import { reserve, restock } from '../lib/stock.js';
import { emailAddress, text } from '../lib/input.js';
import { COD_FEE, MAX_QUANTITY } from '../lib/pricing.js';
import { createPaymentOrder, razorpayEnabled, razorpayKeyId, validCheckoutSignature } from '../lib/razorpay.js';
import { markPaid, releaseUnpaid, syncTracking } from '../lib/orders.js';

const router = Router();

const MAX_LINES = 50;

// Anyone holding an order number can view the order, so it must not be guessable (60 random bits).
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const makeOrderNumber = () => 'ZR' + Array.from(crypto.randomBytes(12), (b) => ALPHABET[b % 32]).join('');

// Returns { customer, shippingAddress } or { error }.
function readContact(body) {
  const c = body.customer ?? {};
  const a = body.shippingAddress ?? {};
  const customer = {
    name: text(c.name, 100),
    email: emailAddress(c.email),
    phone: text(c.phone, 20).replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''),
  };
  const shippingAddress = {
    line1: text(a.line1, 200),
    line2: text(a.line2, 200),
    city: text(a.city, 100),
    state: text(a.state, 100),
    pincode: text(a.pincode, 10).replace(/\s/g, ''),
  };
  let error;
  const tooLong = [c.name, a.line1, a.line2, a.city].some((v) => typeof v === 'string' && v.trim() && !text(v, v === c.name || v === a.city ? 100 : 200));
  if (tooLong) error = 'Your name or address is too long. Please shorten it';
  else if (!customer.name) error = 'Please enter your name';
  else if (!customer.email) error = 'Please enter a valid email address';
  else if (!/^[6-9]\d{9}$/.test(customer.phone)) error = 'Please enter a valid 10-digit mobile number';
  else if (!shippingAddress.line1 || !shippingAddress.city || !shippingAddress.state) {
    error = 'Please enter your full delivery address';
  } else if (!/^[1-9]\d{5}$/.test(shippingAddress.pincode)) error = 'Please enter a valid 6-digit PIN code';
  return { customer, shippingAddress, error };
}

// Merges duplicate product + size lines. Returns { lines } or { error }.
function readItems(items) {
  if (!Array.isArray(items) || items.length === 0) return { error: 'Your cart is empty' };
  if (items.length > MAX_LINES) return { error: 'Your cart has too many items' };
  const lines = new Map();
  for (const item of items) {
    const productId = text(item?.productId);
    const size = text(item?.size, 20);
    const quantity = item?.quantity;
    if (!mongoose.isValidObjectId(productId)) return { error: 'A product in your cart is no longer available' };
    if (!size) return { error: 'Please select a size' };
    if (!Number.isInteger(quantity) || quantity < 1) return { error: 'Invalid quantity' };
    const key = `${productId}:${size}`;
    const total = quantity + (lines.get(key)?.quantity ?? 0);
    if (total > MAX_QUANTITY) return { error: `You can order up to ${MAX_QUANTITY} of each size` };
    lines.set(key, { productId, size, quantity: total });
  }
  return { lines: [...lines.values()] };
}

// POST /api/orders  — prices are always recalculated server-side from the DB.
router.post('/', publicWriteLimiter(), async (req, res) => {
  const body = req.body ?? {};
  const { lines, error: itemsError } = readItems(body.items);
  if (itemsError) return res.status(400).json({ message: itemsError });
  const { customer, shippingAddress, error: contactError } = readContact(body);
  if (contactError) return res.status(400).json({ message: contactError });

  const paymentMethod = body.paymentMethod === 'prepaid' ? 'prepaid' : 'cod';
  if (paymentMethod === 'prepaid' && !razorpayEnabled()) {
    return res.status(400).json({ message: 'Online payment is not available right now. Please choose cash on delivery' });
  }

  // A retry after a dropped connection gets the order that was already created.
  const checkoutKey = text(body.checkoutKey, 64) || undefined;
  const existing = checkoutKey && (await Order.findOne({ checkoutKey }));
  if (existing) return res.json(withCheckout(existing));

  const products = await Product.find({ _id: { $in: lines.map((l) => l.productId) }, active: true });
  const byId = new Map(products.map((p) => [p.id, p]));

  const items = [];
  for (const { productId, size, quantity } of lines) {
    const product = byId.get(productId);
    if (!product) return res.status(400).json({ message: 'A product in your cart is no longer available' });
    const match = product.sizes.find((s) => s.size === size);
    if (!match) return res.status(400).json({ message: `${product.name} is not available in size ${size}` });
    if (match.stock < quantity) {
      const left = match.stock > 0 ? `Only ${match.stock} left of` : 'Sold out:';
      return res.status(409).json({ message: `${left} ${product.name}, size ${size}` });
    }
    items.push({
      product: product._id,
      name: product.name,
      slug: product.slug,
      image: product.images[0],
      size,
      price: product.price,
      quantity,
    });
  }

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const codFee = paymentMethod === 'cod' ? COD_FEE : 0;
  const order = new Order({
    orderNumber: makeOrderNumber(),
    checkoutKey,
    paymentMethod,
    codFee,
    status: paymentMethod === 'prepaid' ? 'payment_pending' : 'placed',
    items,
    customer,
    shippingAddress,
    subtotal,
    shipping: 0,
    total: subtotal + codFee,
  });
  await order.validate();

  const soldOut = await reserve(items);
  if (soldOut) return res.status(409).json({ message: `${soldOut.name}, size ${soldOut.size} just sold out` });

  try {
    if (paymentMethod === 'prepaid') order.payment.razorpayOrderId = (await createPaymentOrder(order)).id;
    await order.save();
  } catch (err) {
    await restock(items);
    if (err.code === 11000 && checkoutKey) {
      const first = await Order.findOne({ checkoutKey });
      if (first) return res.json(withCheckout(first));
    }
    if (paymentMethod === 'prepaid' && err.message?.startsWith('Razorpay')) {
      console.error(err.message);
      return res.status(502).json({ message: 'We could not start the payment. Please try again or choose cash on delivery' });
    }
    throw err;
  }
  res.status(201).json(withCheckout(order));
});

// Adds what the browser needs to open Razorpay while a payment is outstanding.
function withCheckout(order) {
  const json = order.toJSON();
  if (order.status === 'payment_pending' && razorpayEnabled()) {
    json.checkout = { key: razorpayKeyId(), orderId: order.payment.razorpayOrderId, amount: order.total * 100 };
  }
  return json;
}

// POST /api/orders/:orderNumber/payment { paymentId, signature }: called by the browser after Razorpay succeeds.
router.post('/:orderNumber/payment', publicWriteLimiter(), async (req, res) => {
  const order = await Order.findOne({ orderNumber: req.params.orderNumber.toUpperCase(), paymentMethod: 'prepaid' });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  const paymentId = text(req.body?.paymentId, 64);
  if (!validCheckoutSignature(order.payment.razorpayOrderId, paymentId, text(req.body?.signature, 128))) {
    return res.status(400).json({ message: 'We could not verify this payment' });
  }
  res.json(withCheckout(await markPaid(order.payment.razorpayOrderId)));
});

// GET /api/orders/:orderNumber
router.get('/:orderNumber', async (req, res) => {
  const order = await Order.findOne({ orderNumber: req.params.orderNumber.toUpperCase() });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  const fresh = order.status === 'payment_pending' ? await releaseUnpaid(order) : await syncTracking(order);
  res.json(withCheckout(fresh));
});

export default router;
