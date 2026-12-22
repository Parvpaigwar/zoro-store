import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorNote, Loading, PageHead, StatusBadge, Toast } from '../components/ui.jsx';
import { RETURN_STATUSES, api, formatDate } from '../lib/api.js';
import useFetch from '../lib/useFetch.js';

export default function Returns() {
  const { data: returns, loading, error, reload } = useFetch(() => api.returns(), []);
  const [filter, setFilter] = useState('');
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const shown = returns?.filter((r) => !filter || r.status === filter);

  const change = async (id, status) => {
    setBusy(id);
    setActionError(null);
    try {
      await api.setReturnStatus(id, status);
      setToast(`Request ${status}`);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHead title="Returns" />
      <div className="toolbar">
        <div className="tabs">
          {['', ...RETURN_STATUSES].map((s) => (
            <button key={s} className={filter === s ? 'is-active' : ''} onClick={() => setFilter(s)}>{s || 'All'}</button>
          ))}
        </div>
      </div>

      <ErrorNote error={error || actionError} />
      {loading && !returns && <Loading />}
      {shown && (
        <div className="card">
          {shown.length === 0 && <p className="empty">No {filter} return requests.</p>}
          {shown.map((r) => (
            <article key={r._id} className="entry">
              <div className="entry-main">
                <Link to={`/orders/${r.orderNumber}`} className="mono">{r.orderNumber}</Link>{' '}
                <StatusBadge status={r.status} />
                <span className="badge">{r.type}{r.exchangeSize && ` for ${r.exchangeSize}`}</span>
                <p><strong className="block">{r.reason}</strong>{r.details}</p>
                <div className="muted small"><a href={`mailto:${r.email}`}>{r.email}</a> · {formatDate(r.createdAt)}</div>
              </div>
              <div className="entry-side">
                <select className="input" aria-label={`Status for ${r.orderNumber}`} value={r.status} disabled={busy === r._id} onChange={(e) => change(r._id, e.target.value)}>
                  {RETURN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </article>
          ))}
        </div>
      )}
      <Toast message={toast} onDone={() => setToast('')} />
    </>
  );
}
