import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorNote, Loading, PageHead, Toast } from '../components/ui.jsx';
import DbDiagram from '../components/DbDiagram.jsx';
import DbQuery from '../components/DbQuery.jsx';
import DbRowEditor from '../components/DbRowEditor.jsx';
import { api } from '../lib/api.js';
import useFetch from '../lib/useFetch.js';

const VIEWS = { tables: 'Tables', relations: 'Relations', sql: 'SQL' };
const OPS = {
  contains: 'contains', eq: 'is', neq: 'is not', gt: '>', gte: '≥', lt: '<', lte: '≤', null: 'is empty (NULL)', notnull: 'is not NULL',
};
const size = (bytes) => (bytes < 1048576 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

export default function Database() {
  const [params, setParams] = useSearchParams();
  const { data: schema, error, reload } = useFetch(() => api.dbSchema(), []);
  const [find, setFind] = useState('');
  const view = VIEWS[params.get('view')] ? params.get('view') : 'tables';
  const table = schema && (schema.tables.find((t) => t.name === params.get('table')) || schema.tables.find((t) => t.editable) || schema.tables[0]);
  const openTable = (name, filter = {}) => setParams({ table: name, ...filter });

  return (
    <div className="db">
      <PageHead title="Database">
        {schema && <span className="muted small">{schema.database} · PostgreSQL {schema.version}</span>}
      </PageHead>
      <div className="toolbar">
        <div className="tabs">
          {Object.entries(VIEWS).map(([key, label]) => (
            <button key={key} className={view === key ? 'is-active' : ''} onClick={() => setParams(key === 'tables' ? {} : { view: key })}>{label}</button>
          ))}
        </div>
      </div>
      <ErrorNote error={error} />
      {!schema && !error && <Loading />}
      {schema && view === 'relations' && <DbDiagram tables={schema.tables} onOpen={openTable} />}
      {schema && view === 'sql' && <DbQuery tables={schema.tables} />}
      {table && view === 'tables' && (
        <div className="db-split">
          <aside className="card db-list">
            <input className="input input-sm" type="search" placeholder="Find a table" aria-label="Find a table" value={find} onChange={(e) => setFind(e.target.value)} />
            {schema.tables.filter((t) => t.name.includes(find.trim().toLowerCase())).map((t) => (
              <button key={t.name} className={t.name === table.name ? 'is-active' : ''} aria-current={t.name === table.name || undefined} onClick={() => openTable(t.name)}>
                <span>{t.name}</span><span className="muted">{t.rows}</span>
              </button>
            ))}
          </aside>
          <TableView key={table.name} table={table} tables={schema.tables} params={params} setParams={setParams} openTable={openTable} onChanged={reload} />
        </div>
      )}
    </div>
  );
}

function TableView({ table, tables, params, setParams, openTable, onChanged }) {
  const structure = params.get('tab') === 'structure';
  return (
    <section className="db-main">
      <div className="db-title">
        <strong className="mono">{table.name}</strong>
        <span className="muted small">{table.rows} rows · {table.columns.length} columns · {size(table.bytes)}</span>
        <div className="tabs">
          <button className={structure ? '' : 'is-active'} onClick={() => setParams({ table: table.name })}>Data</button>
          <button className={structure ? 'is-active' : ''} onClick={() => setParams({ table: table.name, tab: 'structure' })}>Structure</button>
        </div>
      </div>
      {structure
        ? <Structure table={table} tables={tables} openTable={openTable} />
        : <Data table={table} params={params} setParams={setParams} openTable={openTable} onChanged={onChanged} />}
    </section>
  );
}

function Data({ table, params, setParams, openTable, onChanged }) {
  const query = Object.fromEntries(['column', 'op', 'value', 'sort', 'dir', 'page'].map((k) => [k, params.get(k) || '']));
  const { data, error, loading, reload } = useFetch(() => api.dbRows(table.name, query), [table.name, JSON.stringify(query)]);
  const [editing, setEditing] = useState(null); // a row as {column: value}, or 'new'
  const [toast, setToast] = useState('');
  const primary = table.columns.filter((c) => c.primary);
  const editable = table.editable && primary.length === 1;

  const update = (changes) => {
    const next = { ...query, page: '', ...changes };
    setParams({ table: table.name, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '')) });
  };
  const sortBy = (name) => {
    if (query.sort !== name) update({ sort: name, dir: 'asc' });
    else if (query.dir !== 'desc') update({ sort: name, dir: 'desc' });
    else update({ sort: '', dir: '' });
  };
  const done = (message) => {
    setEditing(null);
    setToast(message);
    reload();
    onChanged();
  };

  return (
    <>
      <div className="db-bar">
        <Filter key={`${query.column}|${query.op}|${query.value}`} table={table} query={query} onApply={update} />
        <button className="btn btn-sm" onClick={reload}>Refresh</button>
        {editable
          ? <button className="btn btn-sm btn-primary" onClick={() => setEditing('new')}>Add row</button>
          : <span className="muted small">{table.name === 'store_admin' ? 'View only. Use the Team page to change accounts.' : 'View only'}</span>}
      </div>
      <ErrorNote error={error} />
      {!data && loading && <Loading />}
      {data && !error && (
        <>
          <div className="card db-scroll" aria-busy={loading}>
            <table className="db-grid">
              <thead>
                <tr>
                  {editable && <th aria-label="Edit" />}
                  {table.columns.map((c) => (
                    <th key={c.name} aria-sort={query.sort === c.name ? (query.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                      <button disabled={c.secret} onClick={() => sortBy(c.name)}>
                        {c.primary && <Key>PK</Key>}{c.references && <Key>FK</Key>}
                        {c.name}{query.sort === c.name && (query.dir === 'desc' ? ' ↓' : ' ↑')}
                        <small>{c.type}</small>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, n) => (
                  <tr key={primary.length ? primary.map((c) => row[data.columns.indexOf(c.name)]).join('|') : n}>
                    {editable && (
                      <td><button className="link" onClick={() => setEditing(Object.fromEntries(data.columns.map((c, i) => [c, row[i]])))}>Edit</button></td>
                    )}
                    {row.map((value, i) => {
                      const { name, references } = table.columns[i];
                      return (
                        <td key={name} title={value ?? undefined}>
                          {value === null ? <i className="db-null">NULL</i>
                            : references ? (
                              <button className="db-fk" title={`Open in ${references.table}`} onClick={() => openTable(references.table, { column: references.column, op: 'eq', value })}>{value} →</button>
                            ) : value.slice(0, 200)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <p className="empty">No rows{query.column ? ' match this filter' : ''}.</p>}
          </div>
          <div className="db-pages">
            <span className="muted small">{data.total} rows · page {data.page} of {data.pages}</span>
            <button className="btn btn-sm" disabled={data.page <= 1} onClick={() => update({ page: String(data.page - 1) })}>Previous</button>
            <button className="btn btn-sm" disabled={data.page >= data.pages} onClick={() => update({ page: String(data.page + 1) })}>Next</button>
          </div>
        </>
      )}
      {editing && <DbRowEditor table={table} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={done} />}
      <Toast message={toast} onDone={() => setToast('')} />
    </>
  );
}

function Filter({ table, query, onApply }) {
  const columns = table.columns.filter((c) => !c.secret);
  const [column, setColumn] = useState(query.column || columns[0].name);
  const [op, setOp] = useState(OPS[query.op] ? query.op : 'contains');
  const [value, setValue] = useState(query.value);
  const needsValue = op !== 'null' && op !== 'notnull';
  return (
    <form className="db-filter" onSubmit={(e) => { e.preventDefault(); onApply({ column, op, value: needsValue ? value : '' }); }}>
      <select className="input input-sm" aria-label="Column" value={column} onChange={(e) => setColumn(e.target.value)}>
        {columns.map((c) => <option key={c.name}>{c.name}</option>)}
      </select>
      <select className="input input-sm" aria-label="Condition" value={op} onChange={(e) => setOp(e.target.value)}>
        {Object.entries(OPS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      {needsValue && <input className="input input-sm" aria-label="Value" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} />}
      <button className="btn btn-sm">Filter</button>
      {query.column && <button type="button" className="link" onClick={() => onApply({ column: '', op: '', value: '' })}>Clear</button>}
    </form>
  );
}

function Structure({ table, tables, openTable }) {
  const incoming = useMemo(
    () => tables.flatMap((t) => t.columns.filter((c) => c.references?.table === table.name).map((c) => ({ table: t.name, column: c.name, to: c.references.column }))),
    [table, tables]
  );
  return (
    <>
      <div className="card db-scroll">
        <table className="db-grid">
          <thead><tr><th>Column</th><th>Type</th><th>Can be NULL</th><th>Default</th><th>Linked to</th></tr></thead>
          <tbody>
            {table.columns.map((c) => (
              <tr key={c.name}>
                <td>{c.primary && <Key>PK</Key>}{c.references && <Key>FK</Key>}{c.name}</td>
                <td>{c.type}</td>
                <td>{c.nullable ? 'Yes' : 'No'}</td>
                <td>{c.default || '-'}</td>
                <td>{c.references ? <button className="db-fk" onClick={() => openTable(c.references.table)}>{c.references.table}.{c.references.column} →</button> : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card pad db-block">
        <h2>Tables that link here</h2>
        {incoming.length === 0 && <p className="muted">None</p>}
        {incoming.map((r) => (
          <div key={r.table + r.column} className="mono"><button className="db-fk" onClick={() => openTable(r.table)}>{r.table}.{r.column} →</button> {r.to}</div>
        ))}
      </div>
      <div className="card pad db-block">
        <h2>Indexes</h2>
        {table.indexes.map((i) => <div key={i.name} className="mono db-index">{i.definition}</div>)}
      </div>
    </>
  );
}

const Key = ({ children }) => <span className="db-key">{children}</span>;
