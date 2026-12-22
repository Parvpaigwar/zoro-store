import { useState } from 'react';
import { api } from '../../lib/api.js';
import Modal from './Modal.jsx';
import './NotifySheet.css';

export default function NotifySheet({ product, size, onClose }) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState({ state: 'idle', message: '' });

  const submit = async (e) => {
    e.preventDefault();
    setStatus({ state: 'busy', message: '' });
    try {
      const { message } = await api.notify({ productId: product._id, size, email: email.trim() });
      setStatus({ state: 'done', message: message || 'We will email you when it is back.' });
    } catch (err) {
      setStatus({ state: 'error', message: err.message });
    }
  };

  return (
    <Modal label="Notify me when available" onClose={onClose}>
      <form className="pdpn" onSubmit={submit}>
        <p>
          <strong>{product.name}</strong>, size {size}, is sold out. Leave your email and we will let you know when it is back.
        </p>
        {status.state !== 'done' && (
          <>
            <label htmlFor="pdpn-email">Email</label>
            <input id="pdpn-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="submit" className="btn-pill" disabled={status.state === 'busy'}>
              {status.state === 'busy' ? 'Sending' : 'Notify me'}
            </button>
          </>
        )}
        <p className={`pdpn-status pdpn-status--${status.state}`} role="status">
          {status.message}
        </p>
      </form>
    </Modal>
  );
}
