import { useRef, useState } from 'react';
import { assetUrl } from '../../lib/api.js';
import Modal from './Modal.jsx';
import StageControls from './StageControls.jsx';
import './Gallery.css';

export default function Gallery({ product }) {
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(null);
  const images = product.images || [];

  const onScroll = () => {
    const el = track.current;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };
  const goTo = (i) => track.current.scrollTo({ left: i * track.current.clientWidth, behavior: 'smooth' });

  return (
    <div className="pdpg">
      <div className="pdpg-track" ref={track} onScroll={onScroll} role="group" aria-label={`${product.name} photos`}>
        {images.map((src, i) => (
          <button type="button" className="pdpg-slide" key={src} aria-label={`Enlarge photo ${i + 1} of ${images.length}`} onClick={() => setZoom(i)}>
            <img src={assetUrl(src)} alt={`${product.name}, photo ${i + 1}`} loading={i ? 'lazy' : 'eager'} fetchpriority={i ? undefined : 'high'} />
          </button>
        ))}
      </div>
      {!product.inStock && <span className="pdpg-sold">Sold Out</span>}
      {product.modelNote && <p className="pdpg-note">{product.modelNote}</p>}
      {images.length > 1 && (
        <div className="pdpg-dots">
          {images.map((src, i) => (
            <button
              type="button"
              key={src}
              className={`pdpg-dot${i === index ? ' is-on' : ''}`}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index || undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}
      {zoom !== null && (
        <Modal variant="stage" label={`${product.name} photos`} onClose={() => setZoom(null)}>
          <img className="pdpg-zoom" src={assetUrl(images[zoom])} alt={`${product.name}, photo ${zoom + 1}`} />
          <StageControls index={zoom} total={images.length} onChange={setZoom} onClose={() => setZoom(null)} noun="photo" />
        </Modal>
      )}
    </div>
  );
}
