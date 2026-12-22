import { Router } from 'express';
import StockAlert from '../../models/StockAlert.js';

const router = Router();

// GET /api/admin/alerts: people waiting for a sold-out size
router.get('/', async (_req, res) => {
  res.json(await StockAlert.find().sort({ createdAt: -1 }).limit(500).populate('product', 'name slug images sizes'));
});

router.delete('/:id', async (req, res) => {
  const alert = await StockAlert.findByIdAndDelete(req.params.id).catch(() => null);
  if (!alert) return res.status(404).json({ message: 'Not found' });
  res.json({ ok: true });
});

export default router;
