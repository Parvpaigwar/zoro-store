import { Link } from 'react-router-dom';
import { useTitle } from '../lib/useTitle.js';
import './NotFound.css';

export default function NotFound() {
  useTitle('Page not found');
  return (
    <section className="nf">
      <h1>404</h1>
      <p>We couldn’t find the page you were looking for.</p>
      <Link className="btn-pill" to="/collections/all">Continue shopping</Link>
      <Link className="nf-home" to="/">Back to Homepage</Link>
    </section>
  );
}
