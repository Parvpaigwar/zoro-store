import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmButton, ErrorNote, Loading, PageHead, StatusBadge, Toast } from '../components/ui.jsx';
import { REVIEW_STATUSES, api, formatDate } from '../lib/api.js';
import useFetch from '../lib/useFetch.js';
import ImportReviews from '../components/ImportReviews.jsx';

export default function Reviews() {
  const [params, setParams] = useSearchParams();
  const status = REVIEW_STATUSES.includes(params.get('status')) ? params.get('status') : 'pending';
  const { data: reviews, loading, error, reload } = useFetch(() => api.reviews(status), [status]);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  const act = async (id, action, message) => {
    setBusy(id);
    setActionError(null);
    try {
      await action();
      setToast(message);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHead title="Reviews" />
      <div className="toolbar">
        <div className="tabs">
          {REVIEW_STATUSES.map((s) => (
            <button key={s} className={status === s ? 'is-active' : ''} onClick={() => setParams({ status: s }, { replace: true })}>{s}</button>
          ))}
        </div>
      </div>

      <ImportReviews onDone={(message) => { setToast(message); reload(); }} />

      <ErrorNote error={error || actionError} />
      {loading && !reviews && <Loading />}
      {reviews && (
        <div className="card">
          {reviews.length === 0 && <p className="empty">No {status} reviews.</p>}
          {reviews.map((r) => (
            <article key={r._id} className="entry">
              <div className="entry-main">
                <span className="stars" role="img" aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                <StatusBadge status={r.status || status} />
                {r.verified && <span className="badge">Verified buyer</span>}
                {r.source === 'parent' && <span className="badge">Parent brand customer</span>}
                <p>{r.title && <strong className="block">{r.title}</strong>}{r.body}</p>
                <div className="muted small">
                  {r.name}{r.email && ` · ${r.email}`}{r.size && ` · Size ${r.size}`} · {formatDate(r.createdAt)}
                </div>
                <ReviewProduct product={r.product} />
              </div>
              <div className="entry-side">
                {status !== 'approved' && (
                  <button className="btn btn-primary" disabled={busy === r._id} onClick={() => act(r._id, () => api.setReviewStatus(r._id, 'approved'), 'Review approved')}>Approve</button>
                )}
                {status !== 'rejected' && (
                  <button className="btn" disabled={busy === r._id} onClick={() => act(r._id, () => api.setReviewStatus(r._id, 'rejected'), 'Review rejected')}>Reject</button>
                )}
                {!r.source && (
                  <ConfirmButton className="btn btn-ghost" confirmLabel="Yes, delete" disabled={busy === r._id} onConfirm={() => act(r._id, () => api.deleteReview(r._id), 'Review deleted')}>
                    Delete
                  </ConfirmButton>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <Toast message={toast} onDone={() => setToast('')} />
    </>
  );
}

function ReviewProduct({ product }) {
  if (!product) return null;
  const id = product._id || product;
  return <Link className="small" to={`/products/${id}`}>{product.name || 'View product'}</Link>;
}
