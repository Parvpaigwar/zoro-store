import { useState } from 'react';
import Modal from './Modal.jsx';
import './SizeGuideSheet.css';

const toLbs = (kg) => Math.round(kg * 2.2046);

export default function SizeGuideSheet({ guide, onClose }) {
  const [unit, setUnit] = useState('kg');
  const range = ({ minKg, maxKg }) => (unit === 'kg' ? `${minKg}–${maxKg} kg` : `${toLbs(minKg)}–${toLbs(maxKg)} lbs`);
  // Bold the lead-in question, e.g. "Between sizes? Size down for..."
  const [, lead, rest] = /^([^?]*\?)?(.*)$/s.exec(guide.note || '');

  return (
    <Modal label="Size Guide" onClose={onClose}>
      <div className="pdpsg">
        {guide.title && <p className="pdpsg-eyebrow">{guide.title}</p>}
        <h3 className="pdpsg-headline">Find your size at a glance.</h3>
        {guide.note && (
          <p className="pdpsg-sub">
            {lead && <strong>{lead}</strong>}
            {rest}
          </p>
        )}
        <div className="pdpsg-units" role="group" aria-label="Weight unit">
          {['kg', 'lb'].map((u) => (
            <button type="button" key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}>
              {u === 'kg' ? 'KGS' : 'LBS'}
            </button>
          ))}
        </div>
        <div className="pdpsg-grid">
          {guide.rows.map((row) => (
            <div className="pdpsg-card" key={row.size}>
              <span className="pdpsg-size">{row.size}</span>
              <span className="pdpsg-label">Weight</span>
              <span className="pdpsg-range">{range(row)}</span>
            </div>
          ))}
          {guide.height && (
            <div className="pdpsg-card pdpsg-card--height">
              <span className="pdpsg-label">Height</span>
              <span className="pdpsg-range">{guide.height}</span>
            </div>
          )}
        </div>
        {guide.fitNote && <p className="pdpsg-foot">{guide.fitNote}</p>}
      </div>
    </Modal>
  );
}
