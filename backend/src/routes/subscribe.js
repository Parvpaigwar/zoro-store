import { Router } from 'express';
import Subscriber from '../models/Subscriber.js';
import { publicWriteLimiter } from '../middleware/limit.js';
import { emailAddress } from '../lib/input.js';

const router = Router();

// POST /api/subscribe { email }
router.post('/', publicWriteLimiter(), async (req, res) => {
  const email = emailAddress(req.body?.email);
  if (!email) return res.status(400).json({ message: 'Please enter a valid email address' });
  await Subscriber.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true });
  res.json({ message: "You're subscribed — welcome to ZORO!" });
});

export default router;
