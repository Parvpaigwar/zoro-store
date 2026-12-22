import Product from '../models/Product.js';

const move = (item, delta, extra) =>
  Product.updateOne(
    { _id: item.product, ...extra },
    { $inc: { 'sizes.$.stock': delta, stock: delta } }
  );

// Puts items back on the shelf. A size that no longer exists on the product is skipped.
export const restock = (items) =>
  Promise.all(items.filter((i) => i.size).map((i) => move(i, i.quantity, { 'sizes.size': i.size })));

// Reserves every item or none. Returns the item that ran out, or null on success.
export async function reserve(items) {
  const reserved = [];
  try {
    for (const item of items) {
      const { modifiedCount } = await move(item, -item.quantity, {
        active: true,
        stock: { $gte: item.quantity },
        sizes: { $elemMatch: { size: item.size, stock: { $gte: item.quantity } } },
      });
      if (modifiedCount !== 1) {
        await restock(reserved);
        return item;
      }
      reserved.push(item);
    }
  } catch (err) {
    await restock(reserved);
    throw err;
  }
  return null;
}
