import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTitle } from '../lib/useTitle.js';
import './SizeGuide.css';

const SLIM = {
  tip: 'Between sizes? Size down for a more fitted look.',
  height: '160–195 cm',
  fit: 'True to size · Slim fit',
  rows: [['XS', 50, 59], ['S', 60, 68], ['M', 69, 76], ['L', 77, 85], ['XL', 86, 100]],
};
const CHARTS = [
  { title: 'Tees', ...SLIM },
  { title: 'Henley & Quarter Zip', ...SLIM },
  {
    title: 'Rib Tanks',
    tip: 'Stuck between two sizes? Go with the smaller one.',
    height: '160–190 cm',
    fit: 'True to size · Fitted cut',
    rows: [['XS', 46, 54], ['S', 55, 68], ['M', 69, 83], ['L', 84, 95], ['XL', 96, 113]],
  },
];
const UNITS = { kg: 1, lbs: 2.20462 };

export default function SizeGuide() {
  useTitle('Size guide');
  const [unit, setUnit] = useState('kg');
  const convert = (kg) => Math.round(kg * UNITS[unit]);
  return (
    <section className="szg">
      <h1>Size Guide</h1>
      <p className="szg-lead">Find your size at a glance.</p>
      <div className="szg-units" role="group" aria-label="Weight unit">
        {Object.keys(UNITS).map((u) => (
          <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>
            {u === 'kg' ? 'KGS' : 'LBS'}
          </button>
        ))}
      </div>
      <div className="szg-charts">
        {CHARTS.map(({ title, tip, height, fit, rows }) => (
          <div key={title} className="szg-chart">
            <h2>{title}</h2>
            <p>{tip}</p>
            <table>
              <caption className="sr-only">{title} sizes by body weight</caption>
              <thead>
                <tr><th scope="col">Size</th><th scope="col">Weight</th></tr>
              </thead>
              <tbody>
                {rows.map(([size, min, max]) => (
                  <tr key={size}><th scope="row">{size}</th><td>{convert(min)}–{convert(max)} {unit}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="szg-foot">Fits height {height}<br />{fit}</p>
          </div>
        ))}
      </div>
      <p className="szg-help">
        Received the wrong fit? You can <Link to="/pages/returns">request a size exchange</Link> within 7 days of delivery.
      </p>
    </section>
  );
}
