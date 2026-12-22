import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { site } from '../config/site.js';
import { useCart } from '../context/CartContext.jsx';
import { useOverlay } from '../lib/useOverlay.js';
import Logo from './Logo.jsx';
import './Header.css';

const menuLinks = [
  ...site.nav,
  { label: 'LOOKBOOK', to: '/pages/lookbook' },
  { label: 'SIZE GUIDE', to: '/pages/size-guide' },
  { label: 'RETURNS & EXCHANGES', to: '/pages/returns' },
  { label: 'CONTACT', to: '/pages/contact-us' },
];

function MobileMenu({ open, onClose }) {
  const panel = useRef(null);
  const closeButton = useRef(null);
  useOverlay(open, onClose);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    closeButton.current.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, [open]);

  // Close when the desktop navigation takes over.
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 1025px)');
    desktop.addEventListener('change', onClose);
    return () => desktop.removeEventListener('change', onClose);
  }, [open, onClose]);

  const trapFocus = (e) => {
    if (e.key !== 'Tab') return;
    const items = panel.current.querySelectorAll('a, button');
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={panel}
      id="mobile-menu"
      className={`hdr-menu ${open ? 'is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      onKeyDown={trapFocus}
    >
      <div className="hdr-menu-top">
        <span>MENU</span>
        <button ref={closeButton} type="button" onClick={onClose}>CLOSE</button>
      </div>
      <nav aria-label="Mobile">
        {menuLinks.map(({ label, to, badge }) => (
          <Link key={label} to={to} className="hdr-menu-link" onClick={onClose}>
            {label}
            {badge && <span className="hdr-menu-badge">{badge}</span>}
          </Link>
        ))}
      </nav>
      {site.whatsapp && (
        <p className="hdr-menu-help">
          CAN WE HELP YOU?
          <a href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noreferrer">
            WhatsApp Support: +{site.whatsapp}
          </a>
        </p>
      )}
    </div>
  );
}

export default function Header() {
  const { pathname } = useLocation();
  const { count, setOpen, setSearchOpen } = useCart();
  const header = useRef(null);
  const [stuck, setStuck] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 0 && header.current.getBoundingClientRect().top <= 0);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const classes = ['hdr', pathname === '/' && 'hdr--home', stuck && 'is-stuck'].filter(Boolean).join(' ');

  return (
    <>
      <header ref={header} className={classes}>
        <div className="hdr-bar">
          <Link to="/" className="hdr-logo" aria-label={`${site.name} home`}>
            <Logo />
          </Link>

          <nav className="hdr-nav" aria-label="Main">
            {site.nav.map(({ label, to, badge }) => (
              <Link key={label} to={to}>
                {label}
                {badge && <span className="hdr-badge">{badge}</span>}
              </Link>
            ))}
          </nav>

          <div className="hdr-actions">
            <button type="button" className="hdr-action" aria-haspopup="dialog" onClick={() => setSearchOpen(true)}>
              <svg className="hdr-search-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                <circle cx="7.5" cy="7.5" r="6.5" />
                <path d="m12.3 12.3 5 5" strokeLinecap="round" />
              </svg>
              Search
            </button>
            <button
              type="button"
              className="hdr-action"
              aria-haspopup="dialog"
              aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}
              onClick={() => setOpen(true)}
            >
              Cart <span className="hdr-count">{count}</span>
            </button>
            <button
              type="button"
              className="hdr-burger"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen(true)}
            >
              <svg viewBox="0 0 14 8" stroke="currentColor" aria-hidden="true">
                <path d="M0 .5h14M0 4h14M0 7.5h14" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
