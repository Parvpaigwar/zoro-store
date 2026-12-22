import './Logo.css';

const O = 'M26 0h2c16 0 26 11 26 30S44 60 28 60h-2C10 60 0 49 0 30S10 0 26 0zM27 18c-5 0-8 4-8 12s3 12 8 12 8-4 8-12-3-12-8-12z';

export default function Logo({ className = '' }) {
  return (
    <svg className={`logo ${className}`} viewBox="0 0 238 60" role="img" aria-label="ZORO">
      <g transform="translate(13 0) skewX(-12)" fillRule="evenodd" strokeLinejoin="round">
        <path stroke="currentColor" strokeWidth="10" d="M5 5H49V17L27 42H49V55H4V43L26 18H5z" />
        <path transform="translate(57 0)" d={O} />
        <path
          transform="translate(114 0)"
          stroke="currentColor"
          strokeWidth="10"
          d="M5 5H33C45 5 49 13 49 21C49 29 45 34 40 36L50 55H37L28 40H20V55H5zM15 13H36V31H15z"
        />
        <path transform="translate(171 0)" d={O} />
      </g>
    </svg>
  );
}
