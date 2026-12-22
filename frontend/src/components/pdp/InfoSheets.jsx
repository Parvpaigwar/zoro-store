import { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from './Modal.jsx';
import './InfoSheets.css';

function Faqs({ items }) {
  return (
    <dl className="pdpi-faqs">
      {items.map(({ q, a }) => (
        <div key={q}>
          <dt>{q}</dt>
          <dd>{a}</dd>
        </div>
      ))}
    </dl>
  );
}

// Plain text with blank-line paragraphs; lines ending in ":" are headings.
function Description({ product }) {
  return (
    <>
      {(product.description || '').split(/\n\s*\n/).map((block, i) => (
        <p className="pdpi-para" key={i}>
          {block.split('\n').map((line, j) => (
            <span key={j}>{/:\s*$/.test(line) ? <strong>{line}</strong> : line}</span>
          ))}
        </p>
      ))}
      {product.details?.map(({ title, body }) => (
        <p className="pdpi-para" key={title}>
          <strong>{title}</strong>
          <span>{body}</span>
        </p>
      ))}
    </>
  );
}

export default function InfoSheets({ product }) {
  const [open, setOpen] = useState(null);
  const sections = [
    { row: 'Product description', body: <Description product={product} />, show: product.description },
    { row: 'Frequently asked questions', body: <Faqs items={product.faqs || []} />, show: product.faqs?.length },
    {
      row: '7 day easy returns',
      title: 'Returns & exchanges',
      body: (
        <>
          <Faqs items={product.returnsFaqs || []} />
          <Link className="pdpi-link" to="/pages/returns">
            Start a return or exchange
          </Link>
        </>
      ),
      show: product.returnsFaqs?.length,
    },
  ].filter((s) => s.show);
  const active = sections.find((s) => s.row === open);

  return (
    <div className="pdpi">
      {sections.map(({ row }) => (
        <button type="button" className="pdpi-row" key={row} aria-haspopup="dialog" onClick={() => setOpen(row)}>
          {row}
          <span aria-hidden="true">+</span>
        </button>
      ))}
      {active && (
        <Modal label={active.title || active.row} onClose={() => setOpen(null)}>
          <div className="pdpi-content">{active.body}</div>
        </Modal>
      )}
    </div>
  );
}
