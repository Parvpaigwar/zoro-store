import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Field, ImageGrid, ListSection, TextPairs } from '../components/formParts.jsx';
import { ConfirmButton, ErrorNote, Loading, PageHead, Toast } from '../components/ui.jsx';
import { COLLECTIONS, STORE_URL, api, slugify } from '../lib/api.js';

const SIZE_GUIDE = { title: '', note: '', rows: [], height: '', fitNote: '' };
const BLANK = {
  name: '', slug: '', tagline: '', description: '', category: '', collections: [],
  price: '', compareAtPrice: '', unitNote: '', packLabel: '', color: '', modelNote: '',
  sizes: [], preorder: false, sortOrder: 0, featured: false, active: false,
  images: [], swatchImages: [], videos: [], highlights: [], details: [],
  sizeGuide: SIZE_GUIDE, faqs: [], returnsFaqs: [],
};

const toForm = (p) => ({
  ...Object.fromEntries(Object.entries(BLANK).map(([k, blank]) => [k, p[k] ?? blank])),
  sizeGuide: { ...SIZE_GUIDE, ...p.sizeGuide },
});

const numberOrNull = (v) => (v === '' || v == null ? null : Number(v));
const sumStock = (sizes) => sizes.reduce((n, s) => n + (Number(s.stock) || 0), 0);
const withText = (list, a, b) => list.filter((x) => x[a]?.trim() && x[b]?.trim());

const toBody = (form) => {
  const sizes = form.sizes
    .filter((s) => s.size.trim())
    .map((s) => ({ ...s, size: s.size.trim(), stock: Number(s.stock) || 0 }));
  return {
    ...form,
    price: Number(form.price),
    compareAtPrice: form.compareAtPrice === '' ? '' : Number(form.compareAtPrice),
    sizes,
    sortOrder: Number(form.sortOrder),
    highlights: form.highlights.map((h) => h.trim()).filter(Boolean),
    details: withText(form.details, 'title', 'body'),
    faqs: withText(form.faqs, 'q', 'a'),
    returnsFaqs: withText(form.returnsFaqs, 'q', 'a'),
    videos: form.videos.filter((v) => v.src?.trim()),
    sizeGuide: {
      ...form.sizeGuide,
      rows: form.sizeGuide.rows
        .filter((r) => r.size?.trim())
        .map((r) => ({ ...r, minKg: numberOrNull(r.minKg), maxKg: numberOrNull(r.maxKg) })),
    },
  };
};

// Only edited fields are sent, so a save never overwrites anything else,
// including stock that changed because of orders placed in the meantime.
const changedFields = (before, after) =>
  Object.fromEntries(Object.entries(after).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));

function VideoUpload({ onUploaded, onError, onUploading }) {
  const [busy, setBusy] = useState(false);
  const latest = useRef(onUploaded); // so edits made during the upload are kept
  latest.current = onUploaded;
  const upload = async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onUploading(true);
    onError(null);
    try {
      const links = await api.uploadVideo(file);
      latest.current(links);
    } catch (err) {
      onError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
      onUploading(false);
    }
  };
  return (
    <label className="field">
      <span>{busy ? 'Uploading…' : 'Upload video'}</span>
      <input type="file" accept="video/mp4,video/quicktime,video/webm" disabled={busy} onChange={upload} />
    </label>
  );
}

export default function ProductForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [form, setForm] = useState(isNew ? BLANK : null);
  const [saved, setSaved] = useState(null); // the product as last loaded or saved
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0); // uploads in progress
  const [toast, setToast] = useState('');

  const load = (product) => {
    const next = toForm(product);
    setForm(next);
    setSaved(next);
  };

  useEffect(() => {
    api.products().then((ps) => setCategories([...new Set(ps.map((p) => p.category))].sort())).catch(() => {});
    if (isNew) return;
    api
      .product(id)
      .then(load)
      .catch(setError);
  }, [id, isNew]);

  if (!form) return error ? <ErrorNote error={error} /> : <Loading />;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const onName = (v) => setForm((f) => ({ ...f, name: v, slug: slugTouched ? f.slug : slugify(v) }));

  const setImages = (key) => (update) => setForm((f) => ({ ...f, [key]: update(f[key]) }));
  const trackUpload = (busy) => setUploads((n) => n + (busy ? 1 : -1));
  const setGuide = (patch) => setForm((f) => ({ ...f, sizeGuide: { ...f.sizeGuide, ...patch } }));
  const toggleCollection = (handle, on) =>
    set('collections', on ? [...form.collections, handle] : form.collections.filter((c) => c !== handle));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = toBody(form);
    try {
      if (isNew) {
        const created = await api.createProduct(body);
        load(created);
        setSlugTouched(true);
        navigate(`/products/${created._id}`, { replace: true });
        setToast('Product created');
      } else {
        const updated = await api.updateProduct(id, changedFields(toBody(saved), body));
        load(updated);
        setToast('Saved');
      }
    } catch (err) {
      setError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <PageHead title={isNew ? 'New product' : form.name || 'Edit product'}>
        {!isNew && form.active && (
          <a className="btn btn-ghost" href={`${STORE_URL}/products/${form.slug}`} target="_blank" rel="noreferrer">View on store ↗</a>
        )}
        <Link to="/products" className="btn btn-ghost">Back</Link>
        <button className="btn btn-primary" disabled={saving || uploads > 0}>{saving ? 'Saving…' : 'Save'}</button>
      </PageHead>

      <ErrorNote error={error} />

      <div className="form-grid">
        <div className="form-main">
          <section className="card pad">
            <h2>Basics</h2>
            <Field label="Name"><input className="input" value={form.name} onChange={(e) => onName(e.target.value)} required /></Field>
            <Field label="URL slug" hint={`${STORE_URL.replace(/^https?:\/\//, '')}/products/${form.slug || '…'}`}>
              <input
                className="input"
                value={form.slug}
                onChange={(e) => { setSlugTouched(true); set('slug', slugify(e.target.value)); }}
                pattern="[a-z0-9\-]+"
                required
              />
            </Field>
            <Field label="Tagline" hint="One short line shown under the price.">
              <input className="input" value={form.tagline} onChange={(e) => set('tagline', e.target.value)} />
            </Field>
            <Field label="Description">
              <textarea className="input" rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </Field>
          </section>

          <section className="card pad">
            <div className="card-head-inline">
              <h2>Images</h2>
              <span className="muted small">First image is the thumbnail. JPG, PNG or WebP, up to 8MB.</span>
            </div>
            <ImageGrid images={form.images} mainLabel="Main" onChange={setImages('images')} onError={setError} onUploading={trackUpload} />
          </section>

          <section className="card pad">
            <div className="card-head-inline">
              <h2>Colour swatches</h2>
              <span className="muted small">Small colour pictures on the product page.</span>
            </div>
            <ImageGrid images={form.swatchImages} onChange={setImages('swatchImages')} onError={setError} onUploading={trackUpload} />
          </section>

          <ListSection
            title="Videos" hint="Short clips shown on the product page. Upload a file up to 40 MB, or paste a link."
            items={form.videos} blank={{ src: '', poster: '', caption: '' }} onChange={(v) => set('videos', v)}
          >
            {(v, update, removeButton) => (
              <div className="detail-block">
                <div className="repeat-row">
                  <input className="input" placeholder="Video, e.g. /videos/clip.mp4" aria-label="Video" value={v.src} onChange={(e) => update({ src: e.target.value })} />
                  {removeButton}
                </div>
                <VideoUpload onUploaded={update} onError={setError} onUploading={trackUpload} />
                <div className="repeat-row">
                  <input className="input" placeholder="Cover image, e.g. /videos/clip.jpg" aria-label="Cover image" value={v.poster || ''} onChange={(e) => update({ poster: e.target.value })} />
                  <input className="input" placeholder="Caption" aria-label="Caption" value={v.caption || ''} onChange={(e) => update({ caption: e.target.value })} />
                </div>
              </div>
            )}
          </ListSection>

          <ListSection
            title="Highlights" hint="Short bullet points shown on the product page."
            items={form.highlights} blank="" onChange={(v) => set('highlights', v)}
          >
            {(h, update, removeButton) => (
              <div className="repeat-row">
                <input className="input" aria-label="Highlight" value={h} onChange={(e) => update(e.target.value)} />
                {removeButton}
              </div>
            )}
          </ListSection>

          <TextPairs
            title="Info sections" hint="Fold-out sections like Details, Shipping, Care."
            items={form.details} onChange={(v) => set('details', v)}
            headKey="title" bodyKey="body" headLabel="Title (e.g. Care)" bodyLabel="Text"
          />

          <section className="card pad">
            <h2>Size guide</h2>
            <div className="field-pair">
              <Field label="Title"><input className="input" value={form.sizeGuide.title} onChange={(e) => setGuide({ title: e.target.value })} /></Field>
              <Field label="Height"><input className="input" value={form.sizeGuide.height} onChange={(e) => setGuide({ height: e.target.value })} /></Field>
            </div>
            <Field label="Note"><input className="input" value={form.sizeGuide.note} onChange={(e) => setGuide({ note: e.target.value })} /></Field>
            <Field label="Fit note"><input className="input" value={form.sizeGuide.fitNote} onChange={(e) => setGuide({ fitNote: e.target.value })} /></Field>
            <SizeRows
              items={form.sizeGuide.rows} onChange={(rows) => setGuide({ rows })} addLabel="Add weight row"
              columns={[['minKg', 'From (kg)'], ['maxKg', 'To (kg)']]}
            />
          </section>

          <TextPairs
            title="FAQs" hint="Questions about this product."
            items={form.faqs} onChange={(v) => set('faqs', v)}
            headKey="q" bodyKey="a" headLabel="Question" bodyLabel="Answer"
          />
          <TextPairs
            title="Returns FAQs" hint="Questions about returns and exchanges."
            items={form.returnsFaqs} onChange={(v) => set('returnsFaqs', v)}
            headKey="q" bodyKey="a" headLabel="Question" bodyLabel="Answer"
          />
        </div>

        <div className="form-side">
          <section className="card pad">
            <h2>Visibility</h2>
            <label className="check">
              <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} />
              <span>Live on store<span className="muted small block">Hidden products can't be seen or bought.</span></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} />
              <span>Featured</span>
            </label>
            <Field label="Sort order" hint="Lower shows first.">
              <input className="input" type="number" value={form.sortOrder} onChange={(e) => set('sortOrder', e.target.value)} />
            </Field>
          </section>

          <section className="card pad">
            <h2>Pricing</h2>
            <Field label="Price (₹)"><input className="input" type="number" min="0" value={form.price} onChange={(e) => set('price', e.target.value)} required /></Field>
            <Field label="Compare-at price (₹)" hint="Optional. Only set this if the item was really sold at this price.">
              <input className="input" type="number" min="0" value={form.compareAtPrice} onChange={(e) => set('compareAtPrice', e.target.value)} />
            </Field>
            <Field label="Unit note" hint="Shown by the price, e.g. Rs. 599 per tank.">
              <input className="input" value={form.unitNote} onChange={(e) => set('unitNote', e.target.value)} />
            </Field>
            <label className="check">
              <input type="checkbox" checked={form.preorder} onChange={(e) => set('preorder', e.target.checked)} />
              <span>Preorder</span>
            </label>
          </section>

          <section className="card pad">
            <div className="card-head-inline">
              <h2>Sizes & stock</h2>
              {form.sizes.length > 0 && <span className="muted small">{sumStock(form.sizes)} in stock</span>}
            </div>
            {form.sizes.length === 0 && (
              <p className="muted small">Customers can only order a size listed here. For a one-size item, add a size called "One size".</p>
            )}
            <SizeRows items={form.sizes} onChange={(v) => set('sizes', v)} addLabel="Add size" columns={[['stock', 'Stock']]} />
          </section>

          <section className="card pad">
            <h2>Variant</h2>
            <Field label="Colour"><input className="input" value={form.color} onChange={(e) => set('color', e.target.value)} /></Field>
            <Field label="Pack label" hint="e.g. Pack of 3. Leave empty for a single item."><input className="input" value={form.packLabel} onChange={(e) => set('packLabel', e.target.value)} /></Field>
            <Field label="Model note" hint="The model's height, weight and size worn."><input className="input" value={form.modelNote} onChange={(e) => set('modelNote', e.target.value)} /></Field>
          </section>

          <section className="card pad">
            <h2>Organise</h2>
            <Field label="Category" hint="Pick one or type a new one.">
              <input className="input" list="cats" value={form.category} onChange={(e) => set('category', e.target.value)} required />
              <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <fieldset className="checks">
              <legend>Collections</legend>
              {[...new Set([...Object.keys(COLLECTIONS), ...form.collections])].map((handle) => (
                <label key={handle} className="check">
                  <input type="checkbox" checked={form.collections.includes(handle)} onChange={(e) => toggleCollection(handle, e.target.checked)} />
                  <span>{COLLECTIONS[handle] || handle}</span>
                </label>
              ))}
            </fieldset>
          </section>

          {!isNew && (
            <section className="card pad danger-zone">
              <h2>Delete</h2>
              <p className="muted small">Removes the product from the store. Past orders keep their own copy of it.</p>
              <ConfirmButton
                confirmLabel="Yes, delete"
                onConfirm={async () => {
                  try {
                    await api.deleteProduct(id);
                    navigate('/products', { replace: true });
                  } catch (err) {
                    setError(err);
                  }
                }}
              >
                Delete product
              </ConfirmButton>
            </section>
          )}
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast('')} />
    </form>
  );
}

/** Rows of a size plus one or more numbers. */
function SizeRows({ items, onChange, columns, addLabel }) {
  const update = (i, patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const blank = { size: '', ...Object.fromEntries(columns.map(([key]) => [key, ''])) };
  return (
    <div className="size-rows">
      {items.length > 0 && (
        <div className="size-head muted small" aria-hidden="true">
          <span>Size</span>
          {columns.map(([key, label]) => <span key={key}>{label}</span>)}
        </div>
      )}
      {items.map((row, i) => (
        <div key={i} className="repeat-row">
          <input className="input" placeholder="Size" aria-label="Size" value={row.size} onChange={(e) => update(i, { size: e.target.value })} required />
          {columns.map(([key, label]) => (
            <input
              key={key} className="input" type="number" min="0" step={key === 'stock' ? 1 : 'any'}
              placeholder={label} aria-label={`${label}, size ${row.size}`}
              value={row[key] ?? ''} onChange={(e) => update(i, { [key]: e.target.value })}
            />
          ))}
          <button type="button" className="btn btn-ghost" aria-label={`Remove size ${row.size}`} onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => onChange([...items, blank])}>+ {addLabel}</button>
    </div>
  );
}
