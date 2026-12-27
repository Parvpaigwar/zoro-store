import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import Modal from './pdp/Modal.jsx';
import StageControls from './pdp/StageControls.jsx';
import './Reviews.css';

const RATINGS = [5, 4, 3, 2, 1];
const LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };
const SORTS = [
  ['photos', 'Photos First'],
  ['recent', 'Most Recent'],
  ['highest', 'Highest Rating'],
  ['lowest', 'Lowest Rating'],
];
const EMPTY_FORM = { name: '', email: '', rating: 0, title: '', body: '', size: '' };

const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });

// A Google Drive share link opens a web page, not the picture, so ask Drive for the picture itself.
const photoUrl = (url, width) => {
  const id = url.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]+)/)?.[1];
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${width}` : url;
};

function Stars({ value, className = '' }) {
  return (
    <span className={`rev-stars ${className}`} role="img" aria-label={`${value} out of 5 stars`}>
      <span aria-hidden="true">★★★★★</span>
      <span className="rev-stars-on" style={{ width: `${(value / 5) * 100}%` }} aria-hidden="true">★★★★★</span>
    </span>
  );
}

function StarInput({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const name = useId();
  const shown = hover || value;
  return (
    <fieldset className="rev-rate">
      <legend>Your rating *</legend>
      <div className="rev-rate-row" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? 'is-on' : ''} onMouseEnter={() => setHover(n)}>
            <input
              className="sr-only"
              type="radio"
              name={name}
              value={n}
              required
              checked={value === n}
              onChange={() => onChange(n)}
            />
            <span aria-hidden="true">★</span>
            <span className="sr-only">{`${n} star${n > 1 ? 's' : ''}, ${LABELS[n]}`}</span>
          </label>
        ))}
        <span className="rev-rate-label" aria-hidden="true">{LABELS[shown]}</span>
      </div>
    </fieldset>
  );
}

function ReviewForm({ product, onDone, onCancel }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstField = useRef(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => firstField.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const trimmed = Object.fromEntries(
      Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
    );
    try {
      await api.createReview(product.slug, trimmed);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="rev-form" onSubmit={submit}>
      <h3>Write a review</h3>
      <div className="rev-form-row">
        <label>
          Name *
          <input ref={firstField} value={form.name} onChange={set('name')} required maxLength={60} pattern=".*\S.*" autoComplete="name" />
        </label>
        <label>
          Email *
          <input type="email" value={form.email} onChange={set('email')} required maxLength={120} autoComplete="email" />
        </label>
      </div>
      <p className="rev-form-hint">Your email is never shown. Use the one from your order to get the verified badge.</p>
      <StarInput value={form.rating} onChange={(rating) => setForm((f) => ({ ...f, rating }))} />
      <div className="rev-form-row">
        <label>
          Review title
          <input value={form.title} onChange={set('title')} maxLength={100} />
        </label>
        {product.sizes?.length > 0 && (
          <label>
            Size purchased
            <select value={form.size} onChange={set('size')}>
              <option value="">Select a size</option>
              {product.sizes.map(({ size }) => <option key={size}>{size}</option>)}
            </select>
          </label>
        )}
      </div>
      <label>
        Review *
        <textarea rows={5} value={form.body} onChange={set('body')} required maxLength={2000} />
      </label>
      {error && <p className="rev-error" role="alert">{error}</p>}
      <div className="rev-form-actions">
        <button className="rev-btn" type="submit" disabled={busy}>{busy ? 'Submitting...' : 'Submit review'}</button>
        <button className="rev-btn rev-btn--ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function PhotoPopup({ review, start, onClose }) {
  const [index, setIndex] = useState(start);
  const { photos } = review;
  return (
    <Modal variant="stage" label={`Customer photos from ${review.name}`} onClose={onClose}>
      <img
        key={photos[index]}
        className="rev-popup-img"
        src={photoUrl(photos[index], 1600)}
        alt={`Customer photo ${index + 1} from ${review.name}`}
        referrerPolicy="no-referrer"
      />
      <StageControls index={index} total={photos.length} onChange={setIndex} onClose={onClose} noun="photo" />
    </Modal>
  );
}

function Review({ review }) {
  const [open, setOpen] = useState(null);
  return (
    <li className="rev-item">
      <div className="rev-item-head">
        <span className="rev-avatar" aria-hidden="true">{review.name?.trim()[0]?.toUpperCase()}</span>
        <div>
          <Stars value={review.rating} />
          <p className="rev-name">{review.name}</p>
        </div>
        <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
      </div>
      {review.verified && <p className="rev-verified">VERIFIED CUSTOMER</p>}
      {review.source === 'parent' && <p className="rev-source">Parent brand customer</p>}
      {review.about && <p className="rev-source">Review of <Link to={`/products/${review.about.slug}`}>{review.about.name}</Link></p>}
      {review.size && <p className="rev-size">SIZE {review.size}</p>}
      {review.title && <h3 className="rev-item-title">{review.title}</h3>}
      <p className="rev-body">{review.body}</p>
      {review.photos?.length > 0 && (
        <div className="rev-photos">
          {review.photos.map((src, i) => (
            <button key={src} type="button" onClick={() => setOpen(i)}>
              <img
                src={photoUrl(src, 400)}
                alt={`Customer photo ${i + 1} from ${review.name}`}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e) => { e.currentTarget.parentElement.hidden = true; }}
              />
            </button>
          ))}
        </div>
      )}
      {open !== null && <PhotoPopup review={review} start={open} onClose={() => setOpen(null)} />}
    </li>
  );
}

function Pagination({ page, pages, onPage }) {
  if (pages < 2) return null;
  const start = Math.max(1, Math.min(page - 1, pages - 2));
  const numbers = [start, start + 1, start + 2].filter((n) => n <= pages);
  return (
    <nav className="rev-pages" aria-label="Reviews pages">
      {page > 1 && <button type="button" className="rev-pages-arrow" onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>}
      {numbers.map((n) => (
        <button key={n} type="button" onClick={() => onPage(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}>
          {n}
        </button>
      ))}
      {page < pages && (
        <>
          <button type="button" className="rev-pages-arrow" onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
          <button type="button" className="rev-pages-arrow rev-pages-last" onClick={() => onPage(pages)} aria-label="Last page">›</button>
        </>
      )}
    </nav>
  );
}

function ReviewsBlock({ product }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ q: '', sort: 'photos', page: 1, from: '' });
  const [totals, setTotals] = useState({ own: 0, parent: 0 });
  const [data, setData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [formState, setFormState] = useState('closed');
  const top = useRef(null);
  const tipId = useId();

  useEffect(() => {
    const q = search.trim();
    const timer = setTimeout(() => setQuery((s) => (s.q === q ? s : { ...s, q, page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    api
      .reviews(product.slug, query)
      .then((res) => {
        if (!alive) return;
        if (!query.q) setTotals((t) => ({ own: query.from ? t.own : res.count, parent: res.parentCount }));
        // Start on the parent brand's reviews while the store has none of its own.
        if (!summary && !query.from && !res.count && res.parentCount) {
          setQuery((s) => ({ ...s, from: 'parent' }));
          return;
        }
        setData(res);
        if (!query.q) setSummary(res); // totals describe all reviews, not the search results
        setStatus('ready');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [product.slug, query, attempt]);

  const count = summary?.count || 0;
  const average = Number(summary?.average || 0);
  const reviews = data?.reviews || [];
  const parent = query.from === 'parent';

  const show = (from) => {
    if (from === query.from) return;
    setData(null);
    setSearch('');
    setQuery((s) => ({ ...s, q: '', page: 1, from }));
  };

  const goTo = (page) => {
    setQuery((s) => ({ ...s, page }));
    top.current?.scrollIntoView({ block: 'start' });
  };

  const writeButton = formState === 'closed' && (
    <button className="rev-btn" type="button" onClick={() => setFormState('open')}>Write a review</button>
  );

  return (
    <section className="rev" id="reviews" aria-labelledby="rev-heading">
      <div className="rev-intro">
        <h2 id="rev-heading">REVIEWS</h2>
        {totals.parent > 0 && (
          <div className="rev-tabs">
            {[['', `ZORO customers (${totals.own})`], ['parent', `Parent brand customers (${totals.parent})`]].map(([from, label]) => (
              <button key={from} type="button" aria-pressed={query.from === from} onClick={() => show(from)}>{label}</button>
            ))}
          </div>
        )}
        {parent && (
          <p className="rev-origin">
            Reviews from our parent brand&rsquo;s store, for the same product.
            {data?.notShown > 0 && ` ${data.notShown} more ${data.notShown === 1 ? 'is' : 'are'} not shown.`}
          </p>
        )}
        {!parent && product.rating?.shared && (
          <p className="rev-origin">Reviews from across our store. Reviews of another product say which one.</p>
        )}
        {count > 0 && (
          <>
            <div className="rev-score">
              <strong>{average.toFixed(1)}</strong>
              <Stars value={average} className="rev-stars--gold" />
            </div>
            <div className="rev-collected">
              Collected from {count} customer{count === 1 ? '' : 's'}
              <span className="rev-info">
                <button type="button" aria-label="About these reviews" aria-describedby={tipId}>i</button>
                <span className="rev-tip" role="tooltip" id={tipId}>
                  {parent
                    ? 'These customers bought from our parent brand, not from ZORO. Their words and ratings are unchanged.'
                    : 'Every review is checked before it is published. Verified customers have ordered the product they reviewed from us.'}
                </span>
              </span>
            </div>
          </>
        )}
      </div>

      {count > 0 && (
        <>
          <div className="rev-search">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reviews and topics"
              aria-label="Search reviews and topics"
            />
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M16.65 16.65 21 21" />
            </svg>
          </div>

          <div className="rev-summary">
            <div className="rev-summary-avg">
              <p><Stars value={average} /> {average.toFixed(2)} out of 5</p>
              <p>Based on {count} review{count === 1 ? '' : 's'}</p>
            </div>
            <ul className="rev-hist" aria-label="Rating breakdown">
              {RATINGS.map((n) => {
                const total = summary.histogram?.[n] || 0;
                return (
                  <li key={n}>
                    <Stars value={n} />
                    <span className="rev-hist-bar"><span style={{ width: `${(total / count) * 100}%` }} /></span>
                    <span className="rev-hist-count">{total}<span className="sr-only"> reviews</span></span>
                  </li>
                );
              })}
            </ul>
            <div className="rev-summary-cta">{writeButton}</div>
          </div>
        </>
      )}

      <div className="rev-main" ref={top}>
        {status === 'ready' && count === 0 && formState === 'closed' && (
          <div className="rev-empty">
            <p>Be the first to write a review</p>
            {writeButton}
          </div>
        )}

        {formState === 'open' && (
          <ReviewForm product={product} onDone={() => setFormState('sent')} onCancel={() => setFormState('closed')} />
        )}
        {formState === 'sent' && (
          <p className="rev-sent" role="status">Thank you! Your review has been submitted and will appear after approval.</p>
        )}

        {count > 0 && (
          <div className="rev-sort">
            <select
              value={query.sort}
              onChange={(e) => setQuery((s) => ({ ...s, sort: e.target.value, page: 1 }))}
              aria-label="Sort reviews"
            >
              {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        )}

        {status === 'error' && (
          <p className="rev-note" role="alert">
            Reviews could not be loaded. <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </p>
        )}
        {status === 'loading' && !data && <p className="rev-note" role="status">Loading reviews...</p>}
        {status === 'ready' && count > 0 && reviews.length === 0 && (
          <p className="rev-note" role="status">No reviews match your search.</p>
        )}

        {status !== 'error' && reviews.length > 0 && (
          <>
            <ul className="rev-list" aria-busy={status === 'loading'}>
              {reviews.map((r) => <Review key={r._id} review={r} />)}
            </ul>
            <Pagination page={data.page} pages={data.pages} onPage={goTo} />
          </>
        )}
      </div>
    </section>
  );
}

export default function Reviews({ product }) {
  return product?.slug ? <ReviewsBlock key={product.slug} product={product} /> : null;
}
