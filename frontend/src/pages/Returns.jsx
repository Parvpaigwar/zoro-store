import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useTitle } from '../lib/useTitle.js';
import './Returns.css';

const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const REASONS = ['Item is damaged or defective', 'Received the wrong item', 'Size or fit issue', 'Changed my mind', 'Other'];
const POLICY = [
  ['7-day window', 'Send your request within 7 days of receiving your order.'],
  ['Unworn, tags on', 'Items must be unused, unwashed and in original condition with all tags attached.'],
  ['Damaged or wrong item', 'Tell us within 48 hours of delivery and keep clear photos or videos of the issue.'],
  ['Size exchange', 'One size exchange per order, subject to stock. We may offer store credit instead.'],
  ['Refunds', 'Approved refunds are processed within 10 business days, after we receive and inspect the item.'],
];

const RULES = {
  orderNumber: (v) => (v.orderNumber.trim() ? '' : 'Enter your order number'),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()) ? '' : 'Enter the email used on your order'),
  reason: (v) => (v.reason ? '' : 'Select a reason'),
  exchangeSize: (v) => (v.type === 'return' || v.exchangeSize ? '' : 'Select the size you want'),
  details: (v) => (v.reason !== 'Other' || v.details.trim() ? '' : 'Tell us what went wrong'),
};

function Field({ name, label, error, children }) {
  return (
    <div className="ret-field">
      <label htmlFor={`ret-${name}`}>{label}</label>
      {children}
      {error && <p className="ret-error" id={`ret-${name}-error`}>{error}</p>}
    </div>
  );
}

export default function Returns() {
  useTitle('Returns & Exchanges');
  const [params] = useSearchParams();
  const [values, setValues] = useState({
    type: 'return', orderNumber: params.get('order') || '', email: '', reason: '', exchangeSize: '', details: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const sending = useRef(false);

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: '' }));
  };
  const bind = (name) => ({
    id: `ret-${name}`,
    name,
    value: values[name],
    onChange: (e) => set(name, e.target.value),
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `ret-${name}-error` : undefined,
  });

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current) return;
    const found = Object.fromEntries(Object.entries(RULES).map(([k, rule]) => [k, rule(values)]));
    setErrors(found);
    const firstBad = Object.keys(RULES).find((k) => found[k]);
    if (firstBad) {
      document.getElementById(`ret-${firstBad}`)?.focus();
      return;
    }

    sending.current = true;
    setBusy(true);
    setServerError('');
    const { exchangeSize, ...rest } = values;
    try {
      const res = await api.createReturn({
        ...rest,
        orderNumber: values.orderNumber.trim().toUpperCase(),
        email: values.email.trim(),
        details: values.details.trim(),
        ...(values.type === 'exchange' && { exchangeSize }),
      });
      setDone(res.message || 'We have received your request.');
      window.scrollTo(0, 0);
    } catch (err) {
      setServerError(
        err.status ? err.message : 'We could not reach the store. Please check your connection and try again.'
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="ret">
        <section className="ret-card ret-done" role="status">
          <h1>Request received</h1>
          <p>{done}</p>
          <p>Keep the item unworn with its tags and packaging until your request has been reviewed.</p>
          <Link className="btn-pill" to="/collections/all">Continue shopping</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="ret">
      <header className="ret-head">
        <p className="ret-eyebrow">ZORO / Self-Serve</p>
        <h1>Returns &amp; exchanges</h1>
        <p>Something not right? Send us a request within 7 days of delivery and our team will review it.</p>
      </header>

      <dl className="ret-policy">
        {POLICY.map(([title, text]) => (
          <div key={title}><dt>{title}</dt><dd>{text}</dd></div>
        ))}
      </dl>
      <p className="ret-fee">
        <strong>Note:</strong> a Rs. 100 charge applies to every return or exchange. It is free if the item is damaged, defective or the wrong one.
      </p>
      <p className="ret-more">
        Read the full <Link to="/policies/refund-policy">refund policy</Link> or check the{' '}
        <Link to="/pages/size-guide">size guide</Link>.
      </p>

      <form className="ret-card" onSubmit={submit} noValidate>
        <h2>Start a request</h2>
        <fieldset>
          <legend>What would you like?</legend>
          {[['return', 'Return'], ['exchange', 'Exchange size']].map(([value, label]) => (
            <label key={value} className="ret-option">
              <input
                type="radio"
                name="type"
                className="sr-only"
                checked={values.type === value}
                onChange={() => set('type', value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>

        <Field name="orderNumber" label="Order number" error={errors.orderNumber}>
          <input {...bind('orderNumber')} autoComplete="off" autoCapitalize="characters" spellCheck="false" />
        </Field>
        <Field name="email" label="Email used on the order" error={errors.email}>
          <input {...bind('email')} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" />
        </Field>
        <Field name="reason" label="Reason" error={errors.reason}>
          <select {...bind('reason')}>
            <option value="" disabled>Select a reason</option>
            {REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        {values.type === 'exchange' && (
          <Field name="exchangeSize" label="Size you want" error={errors.exchangeSize}>
            <select {...bind('exchangeSize')}>
              <option value="" disabled>Select a size</option>
              {SIZES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        )}
        <Field name="details" label={`Details${values.reason === 'Other' ? '' : ' (optional)'}`} error={errors.details}>
          <textarea
            {...bind('details')}
            rows="4"
            maxLength={1000}
            placeholder="Which item, and what is the issue? For size issues, add your height and weight."
          />
        </Field>

        <div role="alert">{serverError && <p className="ret-alert">{serverError}</p>}</div>
        <button className="btn-pill" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Submit request'}</button>
      </form>
    </div>
  );
}
