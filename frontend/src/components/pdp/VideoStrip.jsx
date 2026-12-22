import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import StageControls from './StageControls.jsx';
import './VideoStrip.css';

function VideoCard({ video, label, price, sound, paused, onToggleSound, onOpen }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      setInView(e.isIntersecting);
      if (e.isIntersecting) setSeen(true);
    }, { threshold: 0.25 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    el.muted = !sound;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches && !sound;
    if (seen && inView && !paused && !still) el.play().catch(() => {});
    else el.pause();
  }, [seen, inView, sound, paused]);

  return (
    <div className="pdpv-card">
      <video ref={ref} src={seen ? video.src : undefined} poster={video.poster} muted loop playsInline preload="none" tabIndex={-1} />
      <button type="button" className="pdpv-open" aria-label={`Play ${label}`} onClick={onOpen} />
      {video.caption && (
        <p className="pdpv-caption">
          {video.caption}
          <span>{price}</span>
        </p>
      )}
      <button type="button" className={`pdpv-sound${sound ? ' is-on' : ''}`} aria-pressed={sound} aria-label={`Sound for ${label}`} onClick={onToggleSound} />
    </div>
  );
}

export default function VideoStrip({ videos, heading, price }) {
  const [soundOn, setSoundOn] = useState(null);
  const [open, setOpen] = useState(null);
  if (!videos?.length) return null;

  return (
    <section className={`pdpv${videos.length < 4 ? ' pdpv--few' : ''}`} aria-label={heading}>
      <h2 className="pdpv-heading">{heading}</h2>
      <div className="pdpv-track">
        {videos.map((video, i) => (
          <VideoCard
            key={video.src}
            video={video}
            label={video.caption || `video ${i + 1}`}
            price={price}
            sound={soundOn === i}
            paused={open !== null}
            onToggleSound={() => setSoundOn(soundOn === i ? null : i)}
            onOpen={() => setOpen(i)}
          />
        ))}
      </div>
      {open !== null && (
        <Modal variant="stage" label={heading} onClose={() => setOpen(null)}>
          <video className="pdpv-main" key={videos[open].src} src={videos[open].src} poster={videos[open].poster} controls autoPlay loop playsInline />
          <StageControls index={open} total={videos.length} onChange={setOpen} onClose={() => setOpen(null)} noun="video" />
        </Modal>
      )}
    </section>
  );
}
