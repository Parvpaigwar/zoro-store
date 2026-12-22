import { useState } from 'react';
import { ConfirmButton } from './ui.jsx';
import { api } from '../lib/api.js';

const FIELDS = [['weight', 'Weight (kg)'], ['length', 'Length (cm)'], ['breadth', 'Width (cm)'], ['height', 'Height (cm)']];

export default function CourierCard({ data, busy, run }) {
  const { order, courier } = data;
  const [parcel, setParcel] = useState(courier?.parcel ?? {});
  const [labelError, setLabelError] = useState('');
  const s = order.shipment ?? {};
  const booked = s.awb && s.pickupRequested;
  const canBook = !booked && ['placed', 'confirmed'].includes(order.status);
  if (!canBook && !s.awb) return null;

  const openLabel = async () => {
    setLabelError('');
    const tab = window.open('', '_blank'); // opened now so pop-up blockers allow it
    try {
      const { url } = await api.orderLabel(order.orderNumber);
      if (tab) tab.location = url;
      else window.location.assign(url);
    } catch (err) {
      tab?.close();
      setLabelError(err.message);
    }
  };

  return (
    <section className="card pad">
      <h2>Courier</h2>
      {s.awb && (
        <>
          <p>
            <strong>{s.courier || 'Courier'}</strong><br />
            <span className="mono small">{s.awb}</span><br />
            <span className="muted small">{s.status || 'Waiting for pickup'}{s.etd ? ` · expected ${s.etd}` : ''}</span>
          </p>
          <div className="stack">
            <button type="button" className="btn btn-primary btn-block" onClick={openLabel}>Open shipping label</button>
            <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => run(() => api.trackOrder(order.orderNumber), 'Tracking updated')}>Refresh tracking</button>
          </div>
          {labelError && <p className="text-danger small">{labelError}</p>}
        </>
      )}
      {canBook && !courier?.enabled && <p className="muted small">Add the Shiprocket details to the server settings to book couriers from here.</p>}
      {canBook && courier?.enabled && (
        <>
          {!s.awb && FIELDS.map(([key, label]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input className="input" type="number" min="0" step={key === 'weight' ? '0.01' : '1'} value={parcel[key] ?? ''} onChange={(e) => setParcel({ ...parcel, [key]: e.target.value })} />
            </label>
          ))}
          <ConfirmButton className="btn btn-primary btn-block" confirmLabel="Yes, book and charge my wallet" disabled={busy} onConfirm={() => run(() => api.shipOrder(order.orderNumber, { ...courier.parcel, ...parcel }), 'Pickup booked')}>
            {s.shipmentId ? 'Continue booking' : 'Book with Shiprocket'}
          </ConfirmButton>
          <p className="muted small">Shiprocket charges your wallet for the courier.</p>
        </>
      )}
    </section>
  );
}
