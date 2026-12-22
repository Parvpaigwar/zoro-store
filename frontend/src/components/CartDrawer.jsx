import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { limitOf, useCart } from '../context/CartContext.jsx';
import { assetUrl, formatPrice } from '../lib/api.js';
import { useOverlay } from '../lib/useOverlay.js';
import './CartDrawer.css';

const FOCUSABLE = 'a[href], button:not(:disabled), input, select, textarea';

const CloseIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <path d="M2 2l12 12M14 2L2 14" />
  </svg>
);

// Right-hand panel shared by the cart, search and filter drawers. Closes on navigation.
export function Drawer({ open, onClose, label, className = '', header, children }) {
  const panel = useRef(null);
  const { key } = useLocation();
  useOverlay(open, onClose);

  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    (panel.current.querySelector('[data-autofocus]') || panel.current).focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, [open]);

  const trapTab = (e) => {
    if (e.key !== 'Tab') return;
    const nodes = [...panel.current.querySelectorAll(FOCUSABLE)].filter((n) => n.getClientRects().length);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className={`cd-root${open ? ' cd-root--open' : ''}`} inert={open ? undefined : ''}>
      <div className="cd-overlay" onClick={onClose} />
      <aside
        ref={panel}
        className={`cd-panel ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <div className="cd-head">
          <div className="cd-title">{header}</div>
          <button type="button" className="cd-close" onClick={onClose} aria-label={`Close ${label.toLowerCase()}`}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function QtyStepper({ item }) {
  const { update } = useCart();
  return (
    <div className="cd-qty" role="group" aria-label={`Quantity of ${item.name}, size ${item.size}`}>
      <button
        type="button"
        onClick={() => update(item.key, item.quantity - 1)}
        disabled={item.quantity <= 1}
        aria-label="Decrease quantity"
      >
        −
      </button>
      <span aria-live="polite">{item.quantity}</span>
      <button
        type="button"
        onClick={() => update(item.key, item.quantity + 1)}
        disabled={item.quantity >= limitOf(item.stock)}
        aria-label="Increase quantity"
      >
        +
      </button>
    </div>
  );
}

export function LimitNote({ item, className }) {
  if (item.quantity < limitOf(item.stock)) return null;
  return <p className={className}>{item.stock <= item.quantity ? `Only ${item.stock} in stock` : `Maximum ${limitOf(item.stock)} per size`}</p>;
}

function CartLine({ item }) {
  const { remove } = useCart();
  const to = `/products/${item.slug}`;
  return (
    <li className="cd-item">
      <Link className="cd-img" to={to} tabIndex={-1} aria-hidden="true">
        {item.image && <img src={assetUrl(item.image)} alt="" />}
      </Link>
      <div className="cd-info">
        <Link className="cd-name" to={to}>
          {item.name}
        </Link>
        <p className="cd-meta">Size: {item.size}</p>
        <p className="cd-meta">{formatPrice(item.price)}</p>
        <div className="cd-actions">
          <QtyStepper item={item} />
          <span className="cd-line-total">{formatPrice(item.price * item.quantity)}</span>
        </div>
        <LimitNote item={item} className="cd-stock" />
        <button
          type="button"
          className="cd-remove"
          onClick={(e) => {
            e.currentTarget.closest('[role="dialog"]')?.focus({ preventScroll: true }); // this button is about to go
            remove(item.key);
          }}
          aria-label={`Remove ${item.name}, size ${item.size}`}
        >
          <CloseIcon />
        </button>
      </div>
    </li>
  );
}

export default function CartDrawer() {
  const { items, subtotal, open, setOpen } = useCart();
  const close = () => setOpen(false);

  return (
    <Drawer
      open={open}
      onClose={close}
      label="Your bag"
      className="cd-panel--cart"
      header={<h2>Your bag</h2>}
    >
      <div className="cd-body">
        {items.length ? (
          <ul className="cd-items">
            {items.map((item) => (
              <CartLine key={item.key} item={item} />
            ))}
          </ul>
        ) : (
          <div className="cd-empty">
            <p>Your cart is empty.</p>
            <Link className="cd-shop" to="/collections/all" onClick={close}>
              Return to shop
            </Link>
          </div>
        )}
      </div>
      <div className="cd-foot">
        <p className="cd-note">
          Delivery is included when you pay online. Cash on delivery adds Rs. 150 per order.
        </p>
        <div className="cd-subtotal">
          <span>Subtotal:</span>
          <strong>{formatPrice(subtotal)}</strong>
        </div>
        {items.length ? (
          <>
            <Link className="cd-checkout" to="/checkout" onClick={close}>
              Checkout
            </Link>
            <Link className="cd-view" to="/cart" onClick={close}>
              View cart
            </Link>
          </>
        ) : (
          <button type="button" className="cd-checkout" disabled>
            Checkout
          </button>
        )}
      </div>
    </Drawer>
  );
}
