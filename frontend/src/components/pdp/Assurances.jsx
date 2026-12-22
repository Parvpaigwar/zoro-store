import { useRef, useState } from 'react';
import './Assurances.css';

const facts = [
  {
    text: ['Delivery included', 'on prepaid'],
    icon: (
      <svg viewBox="-1 -1 48 34" fill="currentColor" stroke="currentColor" strokeWidth=".6" aria-hidden="true">
        <path d="M8.83116 31.1964C7.22228 31.1964 5.85871 30.6343 4.74045 29.5101C3.62072 28.386 3.06085 27.0209 3.06085 25.415H0V0H32.8141V7.99136H37.9126L45.5636 18.2745V25.415H41.9922C41.9922 27.0209 41.4294 28.386 40.3038 29.5101C39.1781 30.6343 37.8109 31.1956 36.202 31.1942C34.5931 31.1927 33.2303 30.6313 32.1135 29.5101C30.9967 28.3889 30.4369 27.0239 30.4339 25.415H14.6192C14.6192 27.0298 14.0563 28.397 12.9307 29.5168C11.8051 30.6365 10.4378 31.1964 8.82895 31.1964M8.83779 28.9864C9.83229 28.9864 10.6758 28.6401 11.3682 27.9477C12.0607 27.2552 12.4069 26.411 12.4069 25.415C12.4069 24.419 12.0607 23.5755 11.3682 22.8846C10.6758 22.1936 9.83229 21.8473 8.83779 21.8458C7.84329 21.8444 6.99981 22.1906 6.30734 22.8846C5.61487 23.5785 5.26864 24.422 5.26864 25.415C5.26864 26.408 5.61487 27.2515 6.30734 27.9455C6.99981 28.6394 7.84329 28.9878 8.83779 28.9864ZM2.20779 23.205H3.63766C3.95148 22.2297 4.59164 21.3913 5.55815 20.69C6.52466 19.9887 7.61787 19.6366 8.83779 19.6336C10.0017 19.6336 11.0817 19.9784 12.0777 20.6679C13.0722 21.356 13.7263 22.2017 14.0401 23.205H30.5997V2.21H2.20779V23.205ZM36.2086 28.9864C37.2031 28.9864 38.0466 28.6401 38.7391 27.9477C39.4316 27.2537 39.7778 26.4095 39.7778 25.415C39.7778 24.4205 39.4316 23.577 38.7391 22.8846C38.0466 22.1921 37.2031 21.8458 36.2086 21.8458C35.2141 21.8458 34.3707 22.1921 33.6782 22.8846C32.9857 23.577 32.6395 24.4205 32.6395 25.415C32.6395 26.4095 32.9857 27.253 33.6782 27.9455C34.3707 28.6379 35.2141 28.9864 36.2086 28.9864ZM32.8097 18.785H43.2232L36.7214 10.2014H32.8097V18.785Z" />
      </svg>
    ),
  },
  {
    text: ['7-day easy', 'returns'],
    icon: (
      <svg viewBox="-1 -1 41 41" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M26.0662 37.6267H16.4329C9.1674 37.6267 5.53371 37.6267 3.27758 35.3686C1.02146 33.1106 1.01953 29.4788 1.01953 22.2134V8.72669M1.01953 8.72669H37.6262M1.01953 8.72669L2.17553 7.18535C4.44514 4.16049 5.57995 2.64805 7.20606 1.83307C8.83409 1.02002 10.7242 1.02002 14.5062 1.02002H24.1395C27.9216 1.02002 29.8116 1.02002 31.4397 1.83307C33.0658 2.64805 34.2006 4.16049 36.4702 7.18535L37.6262 8.72669M37.6262 8.72669V22.2134" />
        <path d="M27.0296 22.2114C27.0296 22.2114 22.2129 25.7584 22.2129 27.0281C22.2129 28.2978 27.0296 31.8448 27.0296 31.8448M23.1762 27.0281H32.3279C33.7334 27.0281 35.0812 27.5864 36.0751 28.5802C37.0689 29.574 37.6272 30.9219 37.6272 32.3274C37.6272 33.7329 37.0689 35.0807 36.0751 36.0746C35.0812 37.0684 33.7334 37.6267 32.3279 37.6267" />
      </svg>
    ),
  },
  {
    text: ['Cash on delivery', 'available'],
    icon: (
      <svg viewBox="1 6 22 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.25 7.5h19.5v9H2.25z" />
        <circle cx="12" cy="12" r="2.2" />
        <path d="M5.5 12h.01M18.5 12h.01" />
      </svg>
    ),
  },
];

const slides = [
  ['Delivery Included', 'Across India when you pay online'],
  ['Cash on Delivery Accepted', 'Adds Rs. 150 per order'],
  ['7-Day Easy Returns', 'Returns and size exchanges within 7 days of delivery'],
];

export default function Assurances() {
  const [index, setIndex] = useState(0);
  const startX = useRef(0);

  const onSwipeEnd = (x) => {
    const diff = x - startX.current;
    if (Math.abs(diff) > 50) setIndex((index + (diff < 0 ? 1 : -1) + slides.length) % slides.length);
  };

  return (
    <>
      <ul className="pdpa-strip">
        {facts.map(({ text, icon }) => (
          <li key={text[0]}>
            {icon}
            <span>
              {text[0]}
              <br />
              {text[1]}
            </span>
          </li>
        ))}
      </ul>
      <div
        className="pdpa-slider"
        onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => onSwipeEnd(e.changedTouches[0].clientX)}
      >
        <div className="pdpa-slides" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map(([title, sub], i) => (
            <div className="pdpa-slide" key={title} aria-hidden={i !== index}>
              <strong>{title}</strong>
              <span>{sub}</span>
            </div>
          ))}
        </div>
        <div className="pdpa-dots">
          {slides.map(([title], i) => (
            <button type="button" key={title} className={i === index ? 'is-on' : undefined} aria-label={title} aria-pressed={i === index} onClick={() => setIndex(i)} />
          ))}
        </div>
      </div>
    </>
  );
}
