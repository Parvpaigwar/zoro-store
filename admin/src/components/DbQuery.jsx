import { useState } from 'react';
import { ErrorNote } from './ui.jsx';
import { api } from '../lib/api.js';

export default function DbQuery({ tables }) {
  const [sql, setSql] = useState('SELECT * FROM store_order ORDER BY created_at DESC LIMIT 20');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.dbQuery(sql));
    } catch (err) {
      setResult(null);
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card pad db-sql">
        <textarea
          className="input mono"
          rows={8}
          spellCheck={false}
          aria-label="SQL query"
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (!busy) run();
            }
          }}
        />
        <div className="db-bar">
          <button className="btn btn-primary" disabled={busy || !sql.trim()} onClick={run}>{busy ? 'Running…' : 'Run'}</button>
          <span className="muted small">⌘/Ctrl + Enter. SELECT only: to change data, edit the row under Tables.</span>
        </div>
        <div className="db-chips">
          {tables.filter((t) => t.name !== 'store_admin').map((t) => (
            <button key={t.name} className="badge" onClick={() => setSql(`SELECT * FROM ${t.name} LIMIT 50`)}>{t.name}</button>
          ))}
        </div>
      </div>
      <ErrorNote error={error} />
      {result && (
        <>
          <p className="muted small" role="status">{result.more ? `First ${result.rows.length} rows` : `${result.rows.length} rows`}</p>
          <div className="card db-scroll">
            <table className="db-grid">
              <thead><tr>{result.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
              <tbody>
                {result.rows.map((row, n) => (
                  <tr key={n}>{row.map((v, i) => <td key={i} title={v === null ? undefined : String(v)}>{v === null ? <i className="db-null">NULL</i> : String(v).slice(0, 200)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
