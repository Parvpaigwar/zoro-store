import Review from '../models/Review.js';

const round = (n) => Math.round(n * 10) / 10;

// Average, count and star histogram of a product's approved reviews.
export async function reviewSummary(productId) {
  const rows = await Review.aggregate([
    { $match: { product: productId, status: 'approved' } },
    { $group: { _id: '$rating', n: { $sum: 1 } } },
  ]);
  const histogram = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const { _id, n } of rows) histogram[_id] = n;
  const count = rows.reduce((sum, r) => sum + r.n, 0);
  const total = rows.reduce((sum, r) => sum + r._id * r.n, 0);
  return { average: count ? round(total / count) : 0, count, histogram };
}

// Product JSON with rating attached, using one query for the whole list.
export async function withRatings(products) {
  const rows = await Review.aggregate([
    { $match: { product: { $in: products.map((p) => p._id) }, status: 'approved' } },
    { $group: { _id: '$product', average: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  const byId = new Map(rows.map((r) => [String(r._id), { average: round(r.average), count: r.count }]));
  return products.map((p) => ({ ...p.toJSON(), rating: byId.get(p.id) ?? { average: 0, count: 0 } }));
}
