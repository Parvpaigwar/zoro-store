import { Router } from 'express';
import Review, { REVIEW_STATUSES } from '../../models/Review.js';

const router = Router();
const forAdmin = (query) => query.select('+email').populate('product', 'name slug images');

// GET /api/admin/reviews?status=pending|approved|rejected  (newest 500)
router.get('/', async (req, res) => {
  const filter = REVIEW_STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  res.json(await forAdmin(Review.find(filter)).sort({ createdAt: -1 }).limit(500));
});

// PATCH /api/admin/reviews/:id  { status }
router.patch('/:id', async (req, res) => {
  const status = req.body?.status;
  if (!REVIEW_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });
  const review = await forAdmin(
    Review.findByIdAndUpdate(req.params.id, { $set: { status } }, { returnDocument: 'after' })
  ).catch(ignoreBadId);
  if (!review) return res.status(404).json({ message: 'Review not found' });
  res.json(review);
});

router.delete('/:id', async (req, res) => {
  const review = await Review.findByIdAndDelete(req.params.id).catch(ignoreBadId);
  if (!review) return res.status(404).json({ message: 'Review not found' });
  res.json({ ok: true });
});

function ignoreBadId(err) {
  if (err.name === 'CastError') return null;
  throw err;
}

export default router;
