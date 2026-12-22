import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { recentOrders } from '../lib/recentOrders.js';
import { useTitle } from '../lib/useTitle.js';
import './TrackOrder.css';

export default function TrackOrder() {
  useTitle('Track order');
  const navigate = useNavigate();
  const [number, setNumber] = useState('');
  const recent = recentOrders();

  const submit = (e) => {
    e.preventDefault();
    const n = number.trim().toUpperCase();
    if (n) navigate(`/order/${encodeURIComponent(n)}`);
  };

  return (
    <section className="track">
      <h1>Track your order</h1>
      <p>Enter the order number from your confirmation page.</p>
      <form onSubmit={submit}>
        <label className="sr-only" htmlFor="track-number">Order number</label>
        <input id="track-number" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="ZR…" autoComplete="off" autoCapitalize="characters" spellCheck="false" required />
        <button className="btn-pill" type="submit">Track order</button>
      </form>
      {recent.length > 0 && (
        <div className="track-recent">
          <h2>Ordered on this device</h2>
          <ul>
            {recent.map((n) => (
              <li key={n}><Link to={`/order/${encodeURIComponent(n)}`}>{n}</Link></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
