import { Link } from 'react-router-dom';
import { site } from '../config/site.js';
import { useTitle } from '../lib/useTitle.js';
import './Contact.css';

export default function Contact() {
  useTitle('Contact us');
  const { whatsapp, email, instagram } = site;
  const direct = whatsapp || email;
  return (
    <section className="ctc">
      <h1>We’re Here For You</h1>
      <p>Have a question about your order, sizing, shipping, or anything else? Our support team is happy to help.</p>
      {whatsapp ? (
        <a className="ctc-btn" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">WhatsApp Support</a>
      ) : email ? (
        <a className="ctc-btn" href={`mailto:${email}`}>Email Support</a>
      ) : (
        <Link className="ctc-btn" to="/pages/returns">Returns &amp; Exchanges</Link>
      )}
      <div className="ctc-note">
        {whatsapp && <p>WhatsApp: +{whatsapp}</p>}
        {email && <p>Email: <a href={`mailto:${email}`}>{email}</a></p>}
        {!direct && <p>For help with a delivered order, send a request from the returns page.</p>}
        {instagram && <p><a href={instagram} target="_blank" rel="noreferrer">Instagram</a></p>}
      </div>
      <div className="ctc-home">
        <Link to="/">← Back to Homepage</Link>
      </div>
    </section>
  );
}
