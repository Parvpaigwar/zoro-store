import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useOverlay } from '../../lib/useOverlay.js';
import './Modal.css';

const FOCUSABLE = 'a[href], button:not(:disabled), input, select, textarea, video[controls]';

// variant: 'sheet' slides up from the bottom, 'stage' is a full-screen viewer.
export default function Modal({ label, variant = 'sheet', onClose, children }) {
  const ref = useRef(null);
  useOverlay(true, onClose);

  useEffect(() => {
    const opener = document.activeElement;
    ref.current.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  const trapTab = (e) => {
    if (e.key !== 'Tab') return;
    const nodes = ref.current.querySelectorAll(FOCUSABLE);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className={`pdpm pdpm--${variant}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pdpm-panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref} onKeyDown={trapTab}>
        {variant === 'sheet' && (
          <div className="pdpm-head">
            <h2 className="pdpm-title">{label}</h2>
            <button type="button" className="pdpm-x" aria-label="Close" onClick={onClose}>
              &times;
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
