import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { api, assetUrl, formatPrice } from '../lib/api.js';
import { Drawer } from './CartDrawer.jsx';
import './SearchDrawer.css';

const LIMIT = 6;
const IDLE = { status: 'idle', products: [] };

export default function SearchDrawer() {
  const { searchOpen, setSearchOpen } = useCart();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(IDLE);
  const navigate = useNavigate();
  const close = () => setSearchOpen(false);

  const q = query.trim();
  const allResults = q ? `/search?q=${encodeURIComponent(q)}` : '/collections/all';

  useEffect(() => {
    if (!q) {
      setResult(IDLE);
      return;
    }
    let current = true;
    setResult({ status: 'loading', products: [] });
    const timer = setTimeout(() => {
      api
        .products({ q })
        .then((products) => current && setResult({ status: 'done', products }))
        .catch(() => current && setResult({ status: 'error', products: [] }));
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q]);

  const submit = (e) => {
    e.preventDefault();
    if (!q) return;
    close();
    navigate(allResults);
  };

  const { status, products } = result;
  const message = {
    idle: '',
    loading: 'Searching…',
    error: 'Search is unavailable right now. Please try again.',
    done: products.length
      ? `${products.length} ${products.length === 1 ? 'result' : 'results'} for “${q}”`
      : `No products found for “${q}”`,
  }[status];

  return (
    <Drawer open={searchOpen} onClose={close} label="Search" className="sd-panel">
      <form className="sd-form" role="search" onSubmit={submit}>
        <input
          className="sd-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          aria-label="Search products"
          autoComplete="off"
          enterKeyHint="search"
          data-autofocus
        />
      </form>
      <div className="cd-body sd-body">
        <p className="sd-message" role="status">
          {message}
        </p>
        <ul className="sd-grid">
          {status === 'loading' &&
            [0, 1, 2].map((n) => (
              <li key={n} className="sd-skeleton" aria-hidden="true">
                <span className="sd-img" />
              </li>
            ))}
          {products.slice(0, LIMIT).map((p) => (
            <li key={p._id}>
              <Link className="sd-item" to={`/products/${p.slug}`} onClick={close}>
                <span className="sd-img">{p.images?.[0] && <img src={assetUrl(p.images[0])} alt="" />}</span>
                <span className="sd-name">{p.name}</span>
                <span className="sd-price">{formatPrice(p.price)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <Link className="sd-all" to={allResults} onClick={close}>
        View All
        <svg viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
          <path d="M1 6h15M11 1l5 5-5 5" />
        </svg>
      </Link>
    </Drawer>
  );
}
