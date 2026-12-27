import { useState } from 'react';
import { api } from '../lib/api.js';
import { ConfirmButton, ErrorNote } from './ui.jsx';

/** Upload a CSV of reviews from ZORO's offline store or the parent brand, check it, then import. */
export default function ImportReviews({ onDone }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('store');
  const [file, setFile] = useState(null);
  const [found, setFound] = useState(null);
  const [products, setProducts] = useState([]);
  const [choices, setChoices] = useState({});
  const [sameProduct, setSameProduct] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (work) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const pick = (chosen) => {
    setFile(chosen);
    setFound(null);
    setError(null);
    if (!chosen) return;
    run(async () => {
      const [result, list] = await Promise.all([api.importReviews(chosen), api.products()]);
      setProducts(list.products ?? list);
      setChoices(Object.fromEntries(result.products.map((p) => [p.handle, p.slug || null])));
      setFound(result);
    });
  };

  const save = () => run(async () => {
    const result = await api.importReviews(file, {
      save: '1', kind, sameProduct: sameProduct ? '1' : '', showPeople: showPeople ? '1' : '', products: JSON.stringify(choices),
    });
    setOpen(false);
    setFile(null);
    setFound(null);
    onDone(`${result.added} reviews added${kind === 'store' ? ' to Pending' : ''}, ${result.updated} updated`);
  });

  const remove = () => run(async () => {
    const { removed } = await api.removeImportedReviews();
    onDone(`${removed} parent brand reviews removed`);
  });

  if (!open) {
    return <p><button className="btn" onClick={() => setOpen(true)}>Import reviews</button></p>;
  }

  const ready = found?.total > 0 && sameProduct && Object.values(choices).every((slug) => slug !== null);
  return (
    <section className="card import">
      <div className="card-head-inline">
        <h2>Import reviews</h2>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
      <label className="field">
        <span>Where are these reviews from?</span>
        <select className="input" value={kind} disabled={busy} onChange={(e) => { setKind(e.target.value); setShowPeople(false); }}>
          <option value="store">ZORO offline store</option>
          <option value="parent">Parent brand</option>
        </select>
      </label>
      <p className="muted small">
        {kind === 'store'
          ? 'Only reviews that real customers wrote. They wait in Pending, and show as normal ZORO reviews once you approve them. '
          : 'The store shows these separately, labelled “Parent brand customer”. '}
        Include good and bad reviews.
        Emails in the file are not saved. <a href={`${import.meta.env.BASE_URL}reviews-example.csv`} download>Download the example CSV</a>
      </p>
      <label className="field">
        <span>CSV file</span>
        <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => pick(e.target.files[0])} />
      </label>
      <ErrorNote error={error} />

      {found && (
        <>
          <p>
            <strong>{found.total} reviews found</strong>
            {found.photos > 0 && `, with ${found.photos} photos`}.
            {kind === 'parent' && found.heldBack > 0 && ` ${found.heldBack} name another brand, so they go to Rejected and the product page counts them as not shown.`}
          </p>
          {found.errorCount > 0 && (
            <div className="small">
              <p>{found.errorCount} rows will be skipped:</p>
              <ul>{found.errors.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
              {found.errorCount > found.errors.length && <p>Only the first {found.errors.length} are listed.</p>}
            </div>
          )}
          {found.products.map((p) => (
            <label className="field" key={p.handle}>
              <span>{p.handle} ({p.count} reviews, average {p.average})</span>
              <select
                className="input"
                value={choices[p.handle] ?? '?'}
                onChange={(e) => setChoices((c) => ({ ...c, [p.handle]: e.target.value }))}
              >
                <option value="?" disabled>Choose the same product</option>
                {products.map((x) => <option key={x.slug} value={x.slug}>{x.name} ({x.slug})</option>)}
                <option value="">Leave these reviews out</option>
              </select>
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={sameProduct} onChange={(e) => setSameProduct(e.target.checked)} />
            <span>These reviews are for the same garments that ZORO sells</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={showPeople} onChange={(e) => setShowPeople(e.target.checked)} />
            <span>{kind === 'store' ? 'These customers agreed that we may show their names and photos.' : 'The parent brand confirmed in writing that we may show customer names and photos.'} Otherwise every name becomes &ldquo;Customer&rdquo; and photos are left out.</span>
          </label>
          <button className="btn btn-primary" disabled={!ready || busy} onClick={save}>{busy ? 'Importing...' : 'Import reviews'}</button>
        </>
      )}
      <div className="import-remove">
        <ConfirmButton className="btn btn-ghost" confirmLabel="Yes, remove all" disabled={busy} onConfirm={remove}>Remove all parent brand reviews</ConfirmButton>
      </div>
    </section>
  );
}
