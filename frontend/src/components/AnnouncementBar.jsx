import { useEffect, useState } from 'react';
import { site } from '../config/site.js';
import './AnnouncementBar.css';

const KEY = 'zoro-announcement-closed';
const messages = site.announcements;

function wasClosed() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export default function AnnouncementBar() {
  const [closed, setClosed] = useState(wasClosed);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (closed || paused || messages.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % messages.length), 3000);
    return () => clearInterval(id);
  }, [closed, paused]);

  if (closed || !messages.length) return null;

  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* storage unavailable */
    }
  };

  const previous = (index - 1 + messages.length) % messages.length;
  const state = (i) => (i === index ? 'is-current' : i === previous ? 'is-previous' : '');

  return (
    <div
      className="ann-bar"
      role="region"
      aria-label="Announcements"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="ann-track">
        {messages.map((text, i) => (
          <p key={text} className={`ann-item ${state(i)}`} aria-hidden={i !== index}>
            {text}
          </p>
        ))}
      </div>
      <button type="button" className="ann-close" onClick={close} aria-label="Close announcements">
        close
      </button>
    </div>
  );
}
