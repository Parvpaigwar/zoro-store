import 'dotenv/config';
import { connectDB, disconnectDB } from '../config/db.js';
import Product, { totalStock } from '../models/Product.js';
import products from './products.js';

// Adds missing products. Existing ones keep their admin edits and stock unless force is set.
export async function seedProducts({ force = false } = {}) {
  for (const p of products) {
    // Raw updates skip save hooks, so derive the total and validate here. It keeps _id, so carts stay valid.
    const doc = { ...p, stock: totalStock(p.sizes) };
    await new Product(doc).validate();
    if (force) await Product.replaceOne({ slug: p.slug }, doc, { upsert: true });
    else await Product.updateOne({ slug: p.slug }, { $setOnInsert: doc }, { upsert: true });
  }
  return products.length;
}

// Run directly: `npm run seed`
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.env.MONGO_URI) {
    console.error('Set MONGO_URI in backend/.env to seed a persistent database.');
    console.error('(Without it, the dev server auto-seeds its in-memory DB on start.)');
    process.exit(1);
  }
  await connectDB();
  const n = await seedProducts({ force: process.argv.includes('--force') });
  console.log(`✓ Seeded ${n} products`);
  await disconnectDB();
}
