import { Router } from 'express';
import Product from '../models/Product.js';
import collections from '../data/collections.js';
import { withRatings } from '../lib/ratings.js';

const router = Router();

// GET /api/collections/:handle  ('all' is every active product)
router.get('/:handle', async (req, res) => {
  const collection = collections.find((c) => c.handle === req.params.handle);
  if (!collection) return res.status(404).json({ message: 'Collection not found' });

  const { handle, title, description = '' } = collection;
  const filter = handle === 'all' ? { active: true } : { active: true, collections: handle };
  const products = await Product.find(filter).sort({ sortOrder: 1, createdAt: -1 });
  res.json({ handle, title, description, products: await withRatings(products) });
});

export default router;
