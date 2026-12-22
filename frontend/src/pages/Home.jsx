import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard.jsx';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useTitle } from '../lib/useTitle.js';
import './Home.css';

// Fixes the hero height in pixels and recalculates only when the width changes,
// so a collapsing mobile address bar cannot resize it.
function useLockedHeight(getHeight) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    let lastWidth = 0;
    let timer;
    const lock = () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      ref.current?.style.setProperty('--home-h', `${getHeight(lastWidth, window.innerHeight)}px`);
    };
    const onRotate = () => {
      lastWidth = 0;
      clearTimeout(timer);
      timer = setTimeout(lock, 300);
    };
    lock();
    window.addEventListener('resize', lock);
    window.addEventListener('orientationchange', onRotate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', lock);
      window.removeEventListener('orientationchange', onRotate);
    };
  }, [getHeight]);
  return ref;
}

const heroHeight = (w, h) => (w < 750 ? Math.max(500, Math.round(h * 0.75)) : Math.max(580, Math.round(h * 0.85)));
const editorialHeight = (w, h) =>
  w < 750 ? Math.min(760, Math.round(h * 0.88)) : Math.max(580, Math.min(760, Math.round(h * 0.8)));

function Arrow() {
  return (
    <svg className="home-ed-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">
      <path d="M4 12L12 4M5 4h7v7" />
    </svg>
  );
}

export default function Home() {
  useTitle();
  const heroRef = useLockedHeight(heroHeight);
  const editorialRef = useLockedHeight(editorialHeight);
  const { data, error, loading } = useFetch(() => api.collection('essentials'), []);
  const products = data?.products ?? [];

  return (
    <>
      <section className="home-hero" ref={heroRef}>
        <Link className="home-hero-link" to="/products/perfect-fit-tee" tabIndex={-1} aria-hidden="true" />
        <img
          className="home-hero-img"
          src="/media/hero-tee.webp"
          alt="Model wearing the black Perfect Slim Tee"
          fetchpriority="high"
        />
        <div className="home-hero-overlay" />
        <div className="home-hero-content">
          <h1 className="home-hero-title">
            The perfect
            <br />
            slim tee
          </h1>
          <p className="home-hero-text">
            Fitted through the chest and arms, relaxed through the midsection for everyday comfort.
          </p>
          <Link className="home-hero-btn" to="/products/perfect-fit-tee">
            GET THE PERFECT TEE
          </Link>
        </div>
      </section>

      <section className="home-new" aria-labelledby="home-new-title" aria-busy={loading}>
        <h2 className="home-new-title" id="home-new-title">
          NEW ARRIVALS
        </h2>
        {!loading && products.length === 0 ? (
          <p className="pc-message" role={error ? 'alert' : undefined}>
            {error ? 'We could not load the products. Please refresh the page.' : 'New products are coming soon.'}
          </p>
        ) : (
          <div className="pc-grid">
            {loading
              ? Array.from({ length: 8 }, (_, i) => <div className="pc-skeleton" key={i} />)
              : products.map((p) => <ProductCard key={p._id} product={p} />)}
          </div>
        )}
      </section>

      <section className="home-ed" ref={editorialRef}>
        <div className="home-ed-img" />
        <div className="home-ed-overlay" />
        <div className="home-ed-content">
          <h2 className="home-ed-title">
            Built for the
            <br />
            physique you're
            <br />
            building<span>.</span>
          </h2>
          <p className="home-ed-text">Premium essentials. Made to complement your physique.</p>
          <div className="home-ed-actions">
            <Link className="home-ed-btn home-ed-btn--primary" to="/collections/all">
              SHOP NEW DROPS <Arrow />
            </Link>
            <Link className="home-ed-btn home-ed-btn--secondary" to="/products/perfect-fit-tee">
              SHOP TEES <Arrow />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
