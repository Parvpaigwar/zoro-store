import { Link, useParams } from 'react-router-dom';
import { policies } from '../config/policies.js';
import { useTitle } from '../lib/useTitle.js';
import NotFound from './NotFound.jsx';
import './Policy.css';

// Inline markup used in the policy text: **bold** and [label](/path or mailto:).
const rich = (text) =>
  text.split(/(\*\*.+?\*\*|\[.+?\]\(.+?\))/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[(.+)\]\((.+)\)$/);
    if (!link) return part;
    const [, label, to] = link;
    return to.startsWith('/') ? <Link key={i} to={to}>{label}</Link> : <a key={i} href={to}>{label}</a>;
  });

function PolicyContent({ policy }) {
  useTitle(policy.title);
  return (
    <article className="pol">
      <h1>{policy.title}</h1>
      {policy.updated && <p>Last updated: {policy.updated}</p>}
      {policy.sections.map(({ heading, body }, i) => (
        <section key={heading || i} className={policy.dividers ? 'pol-divided' : undefined}>
          {heading && <h2>{heading}</h2>}
          {body.map((block, j) =>
            Array.isArray(block) ? (
              <ul key={j}>{block.map((item) => <li key={item}>{rich(item)}</li>)}</ul>
            ) : (
              <p key={j}>{rich(block)}</p>
            )
          )}
        </section>
      ))}
    </article>
  );
}

export default function Policy() {
  const { handle } = useParams();
  const policy = Object.hasOwn(policies, handle) ? policies[handle] : null;
  return policy ? <PolicyContent policy={policy} /> : <NotFound />;
}
