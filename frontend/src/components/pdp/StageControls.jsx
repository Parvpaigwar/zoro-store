import { useEffect } from 'react';

// Close, previous and next controls shared by the photo and video viewers. Arrow keys work too.
export default function StageControls({ index, total, onChange, onClose, noun }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' && index < total - 1) onChange(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onChange(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, total, onChange]);

  return (
    <>
      <button type="button" className="pdpm-close" aria-label={`Close ${noun}`} onClick={onClose}>
        &times;
      </button>
      {index > 0 && (
        <button type="button" className="pdpm-nav pdpm-nav--prev" aria-label={`Previous ${noun}`} onClick={() => onChange(index - 1)} />
      )}
      {index < total - 1 && (
        <button type="button" className="pdpm-nav pdpm-nav--next" aria-label={`Next ${noun}`} onClick={() => onChange(index + 1)} />
      )}
    </>
  );
}
