import { Router } from 'express';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Review from '../models/Review.js';
import { publicWriteLimiter } from '../middleware/limit.js';
import { reviewSummary } from '../lib/ratings.js';
import { emailAddress, searchRegex, text } from '../lib/input.js';

// Mounted at /api/products/:slug/reviews
const router = Router({ mergeParams: true });
const PAGE_SIZE = 10;
const SORTS = {
  recent: { createdAt: -1, _id: -1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 },
};

async function loadProduct(req, res, next) {
  req.product = await Product.findOne({ slug: req.params.slug, active: true });
  if (!req.product) return res.status(404).json({ message: 'Product not found' });
  next();
}

// GET ?sort=recent|highest|lowest&q=&page=
router.get('/', loadProduct, async (req, res) => {
  const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const key = text(req.query.sort);
  const sort = Object.hasOwn(SORTS, key) ? SORTS[key] : SORTS.recent;
  const q = text(req.query.q);
  const filter = { product: req.product._id, status: 'approved' };
  if (q) {
    const rx = searchRegex(q);
    filter.$or = [{ title: rx }, { body: rx }, { name: rx }];
  }
  const [summary, total, reviews] = await Promise.all([
    reviewSummary(req.product._id),
    Review.countDocuments(filter),
    Review.find(filter)
      .select('name rating title body size verified createdAt')
      .sort(sort)
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
  ]);
  res.json({ ...summary, reviews, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
});

// POST { name, email, rating, title, body, size }  (held until an admin approves it)
router.post('/', publicWriteLimiter(), loadProduct, async (req, res) => {
  const input = req.body ?? {};
  const name = text(input.name, 60);
  const email = emailAddress(input.email);
  const title = text(input.title, 120);
  const body = text(input.body, 2000);
  const size = text(input.size, 20);
  const rating = input.rating;

  if (!name) return res.status(400).json({ message: 'Please enter your name (up to 60 characters)' });
  if (!email) return res.status(400).json({ message: 'Please enter a valid email address' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ message: 'Please choose a rating from 1 to 5' });
  }
  if (input.title && !title) return res.status(400).json({ message: 'Please keep the title under 120 characters' });
  if (!body) return res.status(400).json({ message: 'Please write a review (up to 2000 characters)' });
  if (size && !req.product.sizes.some((s) => s.size === size)) {
    return res.status(400).json({ message: 'Please choose a valid size' });
  }

  const product = req.product._id;
  const bought = await Order.exists({ 'customer.email': email, 'items.product': product, status: { $ne: 'cancelled' } });
  await Review.create({ product, name, email, rating, title, body, size, verified: Boolean(bought) });
  res.status(201).json({ message: 'Thank you! Your review will appear once it has been approved.' });
});

export default router;
