import { Router } from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import StockAlert from '../models/StockAlert.js';
import { publicWriteLimiter } from '../middleware/limit.js';
import { emailAddress, text } from '../lib/input.js';

const router = Router();

// POST /api/notify { productId, size, email }
router.post('/', publicWriteLimiter(), async (req, res) => {
  const email = emailAddress(req.body?.email);
  const productId = text(req.body?.productId);
  const size = text(req.body?.size, 20);
  if (!email) return res.status(400).json({ message: 'Please enter a valid email address' });
  if (!size) return res.status(400).json({ message: 'Please select a size' });

  const product = mongoose.isValidObjectId(productId) && (await Product.findOne({ _id: productId, active: true }));
  if (!product) return res.status(404).json({ message: 'Product not found' });
  const match = product.sizes.find((s) => s.size === size);
  if (!match) return res.status(400).json({ message: 'That size is not available for this product' });
  if (match.stock > 0) return res.status(409).json({ message: `Size ${size} is in stock right now` });

  const alert = { product: product._id, size, email };
  await StockAlert.updateOne(alert, { $setOnInsert: alert }, { upsert: true });
  res.json({ message: `You're on the list for size ${size}.` });
});

export default router;
