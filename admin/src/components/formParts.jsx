import { useRef, useState } from 'react';
import { api, assetUrl } from '../lib/api.js';

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

const replaceAt = (list, i, value) => list.map((x, j) => (j === i ? value : x));
const removeAt = (list, i) => list.filter((_, j) => j !== i);
const move = (list, i, dir) => {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

/** Titled card holding a list the admin can add to and remove from. */
export function ListSection({ title, hint, items, blank, onChange, children }) {
  return (
    <section className="card pad">
      <div className="card-head-inline">
        <h2>{title}</h2>
        <button type="button" className="link" aria-label={`Add to ${title}`} onClick={() => onChange([...items, blank])}>+ Add</button>
      </div>
      {items.length === 0 && <p className="muted small">{hint}</p>}
      {items.map((item, i) => (
        <div key={i}>
          {children(
            item,
            (patch) => onChange(replaceAt(items, i, typeof patch === 'string' ? patch : { ...item, ...patch })),
            <button type="button" className="btn btn-ghost" onClick={() => onChange(removeAt(items, i))}>Remove</button>
          )}
        </div>
      ))}
    </section>
  );
}

/** A list of short-title + long-text pairs: info sections, FAQs. */
export function TextPairs({ title, hint, items, onChange, headKey, bodyKey, headLabel, bodyLabel }) {
  return (
    <ListSection title={title} hint={hint} items={items} blank={{ [headKey]: '', [bodyKey]: '' }} onChange={onChange}>
      {(item, update, removeButton) => (
        <div className="detail-block">
          <div className="repeat-row">
            <input
              className="input" placeholder={headLabel} aria-label={headLabel}
              value={item[headKey]} onChange={(e) => update({ [headKey]: e.target.value })}
            />
            {removeButton}
          </div>
          <textarea
            className="input" rows={3} placeholder={bodyLabel} aria-label={bodyLabel}
            value={item[bodyKey]} onChange={(e) => update({ [bodyKey]: e.target.value })}
          />
        </div>
      )}
    </ListSection>
  );
}

/** `onChange` takes an updater so uploads finishing late never undo other edits. */
export function ImageGrid({ images, onChange, onError, onUploading, mainLabel }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const upload = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    onUploading(true);
    onError(null);
    try {
      const { paths } = await api.uploadImages(files);
      onChange((list) => [...list, ...paths]);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
      onUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="img-grid">
      {images.map((src, i) => (
        <div key={`${src}-${i}`} className="img-tile">
          <img src={assetUrl(src)} alt="" />
          {i === 0 && mainLabel && <span className="img-main">{mainLabel}</span>}
          <div className="img-actions">
            <button type="button" onClick={() => onChange((l) => move(l, i, -1))} disabled={i === 0} aria-label="Move left">←</button>
            <button type="button" onClick={() => onChange((l) => move(l, i, 1))} disabled={i === images.length - 1} aria-label="Move right">→</button>
            <button type="button" onClick={() => onChange((l) => removeAt(l, i))} aria-label="Remove">✕</button>
          </div>
        </div>
      ))}
      <label
        className={`img-drop ${busy ? 'is-busy' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
      >
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
        {busy ? 'Uploading…' : <>+ Add images<span className="muted small block">or drop here</span></>}
      </label>
    </div>
  );
}
