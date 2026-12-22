import { Link } from 'react-router-dom';
import { LimitNote, QtyStepper } from '../components/CartDrawer.jsx';
import { useCart } from '../context/CartContext.jsx';
import { assetUrl, formatPrice } from '../lib/api.js';
import { useTitle } from '../lib/useTitle.js';
import './Cart.css';

function EmptyCart() {
  return (
    <section className="cart-empty">
      <svg viewBox="0 0 66 74" fill="none" stroke="currentColor" strokeWidth="5" aria-hidden="true">
        <path d="M3 20h60v36c0 9-6 15-15 15H18C9 71 3 65 3 56zM17 34V18a16 16 0 0 1 32 0v16" strokeLinejoin="round" />
        <path d="M26 42l14 14M40 42L26 56" />
      </svg>
      <h1>Your cart is empty.</h1>
      <p>Add something to your cart before heading to checkout. You will find everything on our shop page.</p>
      <Link className="btn-pill cart-shop" to="/collections/all">
        Return to shop
      </Link>
    </section>
  );
}

export default function Cart() {
  useTitle('Your Shopping Cart');
  const { items, subtotal, remove } = useCart();
  if (!items.length) return <EmptyCart />;

  return (
    <section className="cart-page">
      <h1 className="cart-heading">Shopping cart</h1>
      <div className="cart-row cart-row--head" aria-hidden="true">
        <span>Product</span>
        <span>Price</span>
        <span>Quantity</span>
        <span>Total</span>
      </div>
      <ul className="cart-items">
        {items.map((item) => (
          <li key={item.key} className="cart-row">
            <div className="cart-product">
              <Link className="cart-img" to={`/products/${item.slug}`} tabIndex={-1} aria-hidden="true">
                {item.image && <img src={assetUrl(item.image)} alt="" />}
              </Link>
              <div>
                <Link className="cart-name" to={`/products/${item.slug}`}>
                  {item.name}
                </Link>
                <p>Size: {item.size}</p>
                <button
                  type="button"
                  className="cart-remove"
                  onClick={() => remove(item.key)}
                  aria-label={`Remove ${item.name}, size ${item.size}`}
                >
                  Remove
                </button>
              </div>
            </div>
            <span className="cart-price">{formatPrice(item.price)}</span>
            <div className="cart-qty">
              <QtyStepper item={item} />
              <LimitNote item={item} className="cart-stock" />
            </div>
            <span className="cart-total">{formatPrice(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="cart-foot">
        <p className="cart-note">Delivery is included when you pay online. Cash on delivery adds Rs. 150 per order.</p>
        <div className="cart-subtotal">
          <span>Subtotal:</span>
          <strong>{formatPrice(subtotal)}</strong>
        </div>
        <Link className="cart-checkout" to="/checkout">
          Checkout
        </Link>
        <Link className="cart-continue" to="/collections/all">
          Continue shopping
        </Link>
      </div>
    </section>
  );
}
