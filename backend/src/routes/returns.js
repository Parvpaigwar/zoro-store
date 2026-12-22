import { Router } from 'express';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import ReturnRequest from '../models/ReturnRequest.js';
import { publicWriteLimiter } from '../middleware/limit.js';
import { emailAddress, text } from '../lib/input.js';

const router = Router();
const RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// POST /api/returns { orderNumber, email, type, exchangeSize?, reason, details }
router.post('/', publicWriteLimiter(), async (req, res) => {
  const body = req.body ?? {};
  const orderNumber = text(body.orderNumber, 40).toUpperCase();
  const email = emailAddress(body.email);
  const type = text(body.type);
  const exchangeSize = type === 'exchange' ? text(body.exchangeSize, 20) : '';
  const reason = text(body.reason, 200);
  const details = text(body.details, 2000);

  if (!orderNumber || !email) return res.status(400).json({ message: 'Please enter your order number and email' });
  if (!['return', 'exchange'].includes(type)) return res.status(400).json({ message: 'Please choose return or exchange' });
  if (type === 'exchange' && !exchangeSize) return res.status(400).json({ message: 'Please choose the size you want instead' });
  if (!reason) return res.status(400).json({ message: 'Please tell us the reason (up to 200 characters)' });
  if (body.details && !details) return res.status(400).json({ message: 'Please keep the details under 2000 characters' });

  // Same answer for an unknown order and a wrong email, so order numbers can't be probed.
  const order = await Order.findOne({ orderNumber, 'customer.email': email });
  if (!order) return res.status(404).json({ message: "We couldn't find an order with that number and email" });

  if (order.status !== 'delivered') {
    return res.status(400).json({ message: 'Returns can be requested once the order has been delivered' });
  }
  const deliveredAt = order.deliveredAt ?? order.updatedAt; // delivered is final, so updatedAt is the delivery time
  if (Date.now() - deliveredAt.getTime() > RETURN_WINDOW_MS) {
    return res.status(400).json({ message: 'The 7-day return window for this order has closed' });
  }
  if (exchangeSize) {
    const ordered = { $in: order.items.map((i) => i.product) };
    if (!(await Product.exists({ _id: ordered, 'sizes.size': exchangeSize }))) {
      return res.status(400).json({ message: 'That size is not available for the items in this order' });
    }
  }
  if (await ReturnRequest.exists({ order: order._id, status: { $in: ['requested', 'approved'] } })) {
    return res.status(409).json({ message: 'There is already an open request for this order' });
  }

  await ReturnRequest.create({ order: order._id, orderNumber, email, type, exchangeSize, reason, details });
  res.status(201).json({ message: `We've received your ${type} request and will contact you about the next step.` });
});

export default router;
