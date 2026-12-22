import { Router } from 'express';
import ReturnRequest, { RETURN_STATUSES } from '../../models/ReturnRequest.js';

const router = Router();
const withOrder = (query) => query.populate('order', 'orderNumber customer items total status deliveredAt');

// GET /api/admin/returns?status=  (newest 500)
router.get('/', async (req, res) => {
  const filter = RETURN_STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  res.json(await withOrder(ReturnRequest.find(filter)).sort({ createdAt: -1 }).limit(500));
});

// PATCH /api/admin/returns/:id  { status }
router.patch('/:id', async (req, res) => {
  const status = req.body?.status;
  if (!RETURN_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });
  const request = await withOrder(
    ReturnRequest.findByIdAndUpdate(req.params.id, { $set: { status } }, { returnDocument: 'after' })
  ).catch((err) => {
    if (err.name === 'CastError') return null;
    throw err;
  });
  if (!request) return res.status(404).json({ message: 'Return request not found' });
  res.json(request);
});

export default router;
