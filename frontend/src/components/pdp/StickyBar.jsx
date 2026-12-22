import { useEffect, useState } from 'react';
import { limitOf } from '../../context/CartContext.jsx';
import { assetUrl, formatPrice } from '../../lib/api.js';
import './StickyBar.css';

// Appears once the main add-to-cart button (`watch` ref) has scrolled out above the viewport.
export default function StickyBar({ product, size, stock, onSize, onAdd, onNotify, watch }) {
  const [shown, setShown] = useState(false);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting), { rootMargin: '0px 0px 100000px 0px' });
    io.observe(watch.current);
    return () => io.disconnect();
  }, [watch]);
  useEffect(() => setQty(1), [size]);

  return (
    <div className={`pdps${shown ? ' is-shown' : ''}`} role="region" aria-label="Quick add to cart">
      <div className="pdps-product">
        <img src={assetUrl(product.images?.[0])} alt="" />
        <div>
          <p>{product.name}</p>
          <p className="pdps-price">{formatPrice(product.price)}</p>
        </div>
      </div>
      <select className="pdps-size" aria-label="Size" value={size} onChange={(e) => onSize(e.target.value)}>
        {product.sizes.map((s) => (
          <option key={s.size} value={s.size}>
            {s.size}
            {s.stock < 1 ? ' - Sold out' : ''}
          </option>
        ))}
      </select>
      <div className="pdps-qty">
        <button type="button" aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
          &minus;
        </button>
        <span aria-live="polite">{qty}</span>
        <button type="button" aria-label="Increase quantity" disabled={qty >= limitOf(stock)} onClick={() => setQty(qty + 1)}>
          +
        </button>
      </div>
      <button type="button" className="pdps-add" onClick={() => (stock > 0 ? onAdd(qty) : onNotify())}>
        {stock > 0 ? 'Add to cart' : 'Notify me'}
      </button>
    </div>
  );
}
