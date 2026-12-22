import './Tracking.css';

// "2023-05-19 11:59:16" -> "19 May, 11:59 am"; anything else is shown as it came.
function when(value) {
  const d = new Date(String(value || '').replace(' ', 'T'));
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
const day = (value) => {
  const d = new Date(String(value || '').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
};

export default function Tracking({ order }) {
  const s = order.shipment;
  if (!s?.awb) return null;
  const eta = order.status === 'delivered' ? '' : day(s.etd);
  return (
    <section className="trk" aria-label="Delivery tracking">
      <div className="trk-head">
        <h2>{s.status || 'Preparing for pickup'}</h2>
        {eta && <p>Expected by {eta}</p>}
        <p>
          {s.courier && `${s.courier} · `}Tracking number {s.awb}
        </p>
      </div>
      {s.events?.length > 0 ? (
        <ol className="trk-events">
          {s.events.map((e, i) => (
            <li key={`${e.date}-${i}`}>
              <b>{e.activity || e.label}</b>
              <span>{[e.location, when(e.date)].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="trk-none">Courier updates will appear here after the parcel is picked up.</p>
      )}
      <a className="trk-link" href={`https://shiprocket.co/tracking/${encodeURIComponent(s.awb)}`} target="_blank" rel="noreferrer">
        View on the courier tracking site
      </a>
    </section>
  );
}
