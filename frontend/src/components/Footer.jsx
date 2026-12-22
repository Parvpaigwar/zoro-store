import { Link } from 'react-router-dom';
import { site } from '../config/site.js';
import Logo from './Logo.jsx';
import './Footer.css';

const groups = [
  {
    title: 'COMPANY',
    links: [
      { label: 'About Us', to: '/pages/about-us' },
      { label: 'Contact', to: '/pages/contact-us' },
    ],
  },
  {
    title: 'CUSTOMER CARE',
    links: [
      { label: 'Track Order', to: '/pages/track-order' },
      { label: 'Returns & Exchanges', to: '/pages/returns' },
      { label: 'Shipping Policy', to: '/policies/shipping-policy' },
      { label: 'Returns & Refunds', to: '/policies/refund-policy' },
    ],
  },
  {
    title: 'LEGAL',
    links: [
      { label: 'Privacy Policy', to: '/policies/privacy-policy' },
      { label: 'Terms Of Service', to: '/policies/terms-of-service' },
    ],
  },
  {
    title: 'SOCIAL',
    links: [
      { label: 'Instagram', href: site.instagram },
      { label: 'Waitlist', href: site.waitlist },
    ].filter((link) => link.href),
  },
].filter((group) => group.links.length);

export default function Footer() {
  return (
    <footer className="ftr">
      {groups.map(({ title, links }) => (
        <details key={title} className="ftr-group">
          <summary>
            {title}
            <span className="ftr-plus" aria-hidden="true">+</span>
          </summary>
          <div className="ftr-links">
            {links.map(({ label, to, href }) =>
              to ? (
                <Link key={label} to={to}>{label}</Link>
              ) : (
                <a key={label} href={href} target="_blank" rel="noreferrer">{label}</a>
              )
            )}
          </div>
        </details>
      ))}
      <div className="ftr-brand">
        <Logo className="ftr-logo" />
        <p>© {new Date().getFullYear()} {site.shortName}</p>
      </div>
    </footer>
  );
}
