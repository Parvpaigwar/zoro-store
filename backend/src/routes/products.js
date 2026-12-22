import { Router } from 'express';
import Product from '../models/Product.js';
import { withRatings } from '../lib/ratings.js';
import { searchRegex, text } from '../lib/input.js';
import reviewRoutes from './reviews.js';

const router = Router();
const SEARCH_FIELDS = ['name', 'tagline', 'category', 'color', 'packLabel'];

// GET /api/products?collection=&category=&q=&featured=true
router.get('/', async (req, res) => {
  const filter = { active: true };
  const collection = text(req.query.collection);
  const category = text(req.query.category);
  const words = text(req.query.q).split(/\s+/).filter(Boolean).slice(0, 8);
  if (collection && collection !== 'all') filter.collections = collection;
  if (category) filter.category = category;
  if (req.query.featured === 'true') filter.featured = true;
  // Every word has to match somewhere.
  if (words.length) {
    filter.$and = words.map((w) => ({ $or: SEARCH_FIELDS.map((f) => ({ [f]: searchRegex(w) })) }));
  }
  const products = await Product.find(filter).sort({ sortOrder: 1, createdAt: -1 });
  res.json(await withRatings(products));
});

// GET /api/products/categories
router.get('/categories', async (_req, res) => {
  const categories = await Product.distinct('category', { active: true });
  res.json(categories.sort());
});

router.use('/:slug/reviews', reviewRoutes);

// GET /api/products/:slug
router.get('/:slug', async (req, res) => {
  const product = await Product.findOne({ slug: req.params.slug, active: true });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  const [json] = await withRatings([product]);
  res.json(json);
});

export default router;
