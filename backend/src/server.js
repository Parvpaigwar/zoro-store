import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { connectDB } from './config/db.js';
import { seedProducts } from './data/seed.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import collectionRoutes from './routes/collections.js';
import notifyRoutes from './routes/notify.js';
import returnRoutes from './routes/returns.js';
import shopRoutes from './routes/shop.js';
import webhookRoutes from './routes/webhooks.js';
import subscribeRoutes from './routes/subscribe.js';
import adminRoutes from './routes/admin/index.js';
import { ensureSuperAdmin } from './config/auth.js';
import { releaseAllUnpaid } from './lib/orders.js';
import Product from './models/Product.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 5000;
const production = process.env.NODE_ENV === 'production';
if (production) app.set('trust proxy', 1); // real client IPs behind the host's proxy, for rate limits

app.use(
  cors({
    origin: [process.env.CLIENT_URL || 'http://localhost:5173', process.env.ADMIN_URL || 'http://localhost:5174'],
  })
);
app.use('/api/webhooks', webhookRoutes); // before express.json: signatures need the raw body
app.use(express.json({ limit: '100kb' }));
app.use(morgan('dev'));

if (process.env.UPLOAD_DIR) app.use('/images/products', express.static(process.env.UPLOAD_DIR, { maxAge: '7d' }));
app.use('/images', express.static(path.join(__dirname, '..', 'public', 'images'), { maxAge: '7d' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/collections', collectionRoutes);
app.use('/api/notify', notifyRoutes);
app.use('/api/returns', returnRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/subscribe', subscribeRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found' }));

if (production) {
  // One server for everything: the admin panel at /admin and the storefront everywhere else.
  const root = path.join(__dirname, '..', '..');
  for (const [base, dir] of [['/admin', 'admin/dist'], ['/', 'frontend/dist']]) {
    const dist = path.join(root, dir);
    app.use(base, express.static(dist, { index: false, setHeaders: (res, file) => {
      if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    } }));
    app.use(base, (req, res, next) => {
      if (req.method !== 'GET' || path.extname(req.path)) return next();
      res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'));
    });
  }
}

// Express 5 forwards rejected async handlers here.
app.use((err, _req, res, _next) => {
  // Malformed JSON, oversized bodies and bad URLs are the client's fault.
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: 'Invalid request' });
  console.error(err);
  res.status(500).json({ message: 'Something went wrong' });
});

const { inMemory } = await connectDB();
if (inMemory || (await Product.estimatedDocumentCount()) === 0) {
  const n = await seedProducts();
  console.log(`✓ Seeded ${n} products`);
}

await ensureSuperAdmin();

setInterval(() => releaseAllUnpaid().catch((err) => console.error(err.message)), 5 * 60 * 1000).unref();

app.listen(PORT, () => console.log(`✓ API running on http://localhost:${PORT}`));
