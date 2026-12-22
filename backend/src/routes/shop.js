import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { COD_FEE, MAX_QUANTITY } from '../lib/pricing.js';
import { razorpayEnabled } from '../lib/razorpay.js';
import { checkPincode, shiprocketEnabled } from '../lib/shiprocket.js';

const router = Router();

// GET /api/shop: what checkout needs to know
router.get('/', (_req, res) => {
  res.json({ onlinePayment: razorpayEnabled(), codFee: COD_FEE, maxQuantity: MAX_QUANTITY, deliveryCheck: shiprocketEnabled() });
});

const cache = new Map(); // pincode -> { at, result }
const limiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

// GET /api/shop/delivery/:pincode -> { serviceable, days, etd }
router.get('/delivery/:pincode', limiter, async (req, res) => {
  const { pincode } = req.params;
  if (!/^[1-9]\d{5}$/.test(pincode)) return res.status(400).json({ message: 'Please enter a valid 6-digit PIN code' });
  if (!shiprocketEnabled()) return res.status(503).json({ message: 'Delivery estimates are not available yet' });
  const hit = cache.get(pincode);
  if (hit && Date.now() - hit.at < 6 * 60 * 60 * 1000) return res.json(hit.result);
  try {
    const result = await checkPincode(pincode);
    if (cache.size > 5000) cache.clear();
    cache.set(pincode, { at: Date.now(), result });
    res.json(result);
  } catch (err) {
    console.error(err.message);
    res.status(503).json({ message: 'Delivery estimates are not available right now' });
  }
});

export default router;
