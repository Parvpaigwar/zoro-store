import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'zoro-cart-v2';

const valid = (i) => typeof i?.key === 'string' && i.productId && i.slug && i.price >= 0 && i.quantity > 0 && i.stock > 0;

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(v) ? v.filter(valid) : [];
  } catch {
    return [];
  }
}

export const MAX_PER_SIZE = 10; // the API refuses more in one order
export const limitOf = (stock) => Math.min(stock, MAX_PER_SIZE);
const clamp = (q, stock) => Math.max(1, Math.min(q, limitOf(stock)));

// Item: {key, productId, slug, name, size, price, image, stock, quantity}. One line per product + size.
export function CartProvider({ children }) {
  const [items, setItems] = useState(load);
  const [open, setOpen] = useState(false); // cart drawer
  const [searchOpen, setSearchOpen] = useState(false); // search drawer

  // Keep other open tabs in step, so one tab never overwrites another's cart.
  useEffect(() => {
    const onStorage = (e) => e.key === STORAGE_KEY && setItems(load());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    try {
      const next = JSON.stringify(items);
      if (next !== localStorage.getItem(STORAGE_KEY)) localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, [items]);

  const value = useMemo(() => {
    const add = (product, size, quantity = 1) => {
      const stock = product.sizes.find((s) => s.size === size)?.stock ?? 0;
      if (stock < 1) return;
      const key = `${product._id}:${size}`;
      setItems((prev) =>
        prev.some((i) => i.key === key)
          ? prev.map((i) => (i.key === key ? { ...i, stock, quantity: clamp(i.quantity + quantity, stock) } : i))
          : [
              ...prev,
              {
                key,
                productId: product._id,
                slug: product.slug,
                name: product.name,
                size,
                price: product.price,
                image: product.images?.[0],
                stock,
                quantity: clamp(quantity, stock),
              },
            ]
      );
      setOpen(true);
    };
    const update = (key, quantity) =>
      setItems((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: clamp(quantity, i.stock) } : i)));
    const remove = (key) => setItems((prev) => prev.filter((i) => i.key !== key));
    const clear = () => setItems([]);
    const count = items.reduce((n, i) => n + i.quantity, 0);
    const subtotal = items.reduce((n, i) => n + i.price * i.quantity, 0);
    return { items, count, subtotal, add, update, remove, clear, open, setOpen, searchOpen, setSearchOpen };
  }, [items, open, searchOpen]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
