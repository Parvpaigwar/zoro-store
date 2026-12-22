import { useState } from 'react';
import { ErrorNote, Loading, PageHead } from '../components/ui.jsx';
import { api, formatDate } from '../lib/api.js';
import useFetch from '../lib/useFetch.js';

export default function Alerts() {
  const { data, loading, error, setData } = useFetch(() => api.alerts(), []);
  const [failed, setFailed] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const done = async (id) => {
    setFailed(null);
    try {
      await api.deleteAlert(id);
      setData(data.filter((a) => a._id !== id));
    } catch (err) {
      setFailed(err);
    }
  };

  return (
    <>
      <PageHead title="Stock alerts" />
      <p className="muted subhead">Customers waiting for a sold-out size. Emails are not sent automatically: write to them, then remove the entry.</p>
      <ErrorNote error={failed} />
      <section className="card">
        {data.length === 0 ? <p className="pad muted">Nobody is waiting right now.</p> : (
          <table className="table">
            <thead><tr><th>Product</th><th>Size</th><th>Email</th><th>Asked</th><th>Stock now</th><th /></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a._id}>
                  <td>{a.product?.name ?? 'Deleted product'}</td>
                  <td>{a.size}</td>
                  <td><a href={`mailto:${a.email}`}>{a.email}</a></td>
                  <td>{formatDate(a.createdAt)}</td>
                  <td>{a.product?.sizes?.find((s) => s.size === a.size)?.stock ?? 0}</td>
                  <td><button type="button" className="link" onClick={() => done(a._id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
