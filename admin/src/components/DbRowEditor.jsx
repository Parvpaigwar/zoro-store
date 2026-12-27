import { useEffect, useRef, useState } from 'react';
import { ConfirmButton, ErrorNote } from './ui.jsx';
import { api } from '../lib/api.js';

/** Side panel to add, change or delete one row. Only the columns that were changed are sent. */
export default function DbRowEditor({ table, row, onClose, onDone }) {
  const [changes, setChanges] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const panel = useRef(null);
  const primary = table.columns.find((c) => c.primary).name;
  const changed = Object.keys(changes).length > 0;

  useEffect(() => {
    panel.current.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (name, value) =>
    setChanges((all) => {
      const next = { ...all, [name]: value };
      if (row && row[name] === value) delete next[name];
      return next;
    });
  const unset = (name) => setChanges(({ [name]: _, ...rest }) => rest);

  const run = async (action, message) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone(message);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    if (row) run(() => api.dbUpdate(table.name, row[primary], changes), 'Row saved');
    else run(() => api.dbInsert(table.name, changes), 'Row added');
  };

  return (
    <>
      <div className="db-scrim" onClick={() => !changed && onClose()} />
      <form className="db-editor" role="dialog" aria-modal="true" aria-label={row ? 'Edit row' : 'Add row'} tabIndex={-1} ref={panel} onSubmit={save}>
        <header>
          <strong>{row ? 'Edit row' : 'Add row'} · <span className="mono">{table.name}</span></strong>
          <button type="button" className="link" onClick={onClose}>Close</button>
        </header>
        <div className="db-fields">
          <p className="muted small">
            This changes the database directly. Stock, refunds and customer emails are not updated for you.
            {!row && ' Columns you leave untouched get their default value.'}
          </p>
          {table.columns.map((c) => {
            const touched = c.name in changes;
            const value = touched ? changes[c.name] : row?.[c.name] ?? null;
            const locked = c.secret || (row && c.primary);
            const long = /^(text|json)/.test(c.type) && (c.type.startsWith('json') || (value || '').length > 60);
            const Input = long ? 'textarea' : 'input';
            return (
              <div className="field" key={c.name}>
                <label htmlFor={`db-${c.name}`}>{c.name} <small>{c.type}{c.references && ` → ${c.references.table}`}{touched && row && ' · changed'}</small></label>
                {c.type === 'boolean' && !locked ? (
                  <select id={`db-${c.name}`} className="input" value={value ?? ''} onChange={(e) => (e.target.value ? set(c.name, e.target.value) : unset(c.name))}>
                    {value === null && <option value="">{row ? 'NULL' : 'Default'}</option>}
                    <option>true</option>
                    <option>false</option>
                  </select>
                ) : (
                  <Input
                    id={`db-${c.name}`}
                    className="input mono"
                    rows={long ? Math.min(12, Math.max(3, Math.ceil((value || '').length / 50))) : undefined}
                    value={value ?? ''}
                    placeholder={row || touched ? 'NULL' : 'Default'}
                    disabled={locked}
                    onChange={(e) => set(c.name, e.target.value)}
                  />
                )}
                {!locked && (
                  <span className="db-field-actions">
                    {c.nullable && !(value === null && (row || touched)) && <button type="button" className="link" onClick={() => set(c.name, null)}>Set NULL</button>}
                    {touched && <button type="button" className="link" onClick={() => unset(c.name)}>Undo</button>}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <footer>
          <ErrorNote error={error} />
          <button className="btn btn-primary" disabled={busy || !changed}>{busy ? 'Saving…' : row ? 'Save changes' : 'Add row'}</button>
          {row && (
            <ConfirmButton className="btn btn-ghost" confirmLabel="Yes, delete for good" disabled={busy} onConfirm={() => run(() => api.dbDelete(table.name, row[primary]), 'Row deleted')}>
              Delete row
            </ConfirmButton>
          )}
        </footer>
      </form>
    </>
  );
}
