import { Link } from 'react-router-dom';
import { assetUrl, formatPrice } from '../lib/api.js';
import './ProductCard.css';

export default function ProductCard({ product }) {
  const to = `/products/${product.slug}`;
  const [main, hover] = product.images || [];
  const soldOut = !product.inStock;
  const badge = soldOut ? 'Sold Out' : product.preorder ? 'Pre-Order' : '';

  return (
    <article className="pc-card">
      <Link className="pc-tile" to={to} tabIndex={-1} aria-hidden="true">
        {main && <img className="pc-img" src={assetUrl(main)} alt="" loading="lazy" />}
        {hover && <img className="pc-img pc-img--hover" src={assetUrl(hover)} alt="" loading="lazy" />}
        {badge && <span className={`pc-badge${soldOut ? '' : ' pc-badge--preorder'}`}>{badge}</span>}
        {product.sizes?.length > 0 && (
          <span className="pc-sizes">
            {product.sizes.map((s) => (
              <span key={s.size} className={s.stock > 0 ? undefined : 'pc-size--out'}>
                {s.size}
              </span>
            ))}
          </span>
        )}
      </Link>
      <h3 className="pc-name">
        <Link to={to}>
          {product.name}
          {soldOut && <span className="sr-only"> (sold out)</span>}
        </Link>
      </h3>
      <p className="pc-price">
        {product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}
        {formatPrice(product.price)}
      </p>
    </article>
  );
}
