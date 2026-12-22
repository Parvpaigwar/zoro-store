const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Trimmed string, or '' when the value isn't a string or is longer than max.
export function text(value, max = 200) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : '';
}

// Lowercased address, or '' when it isn't a valid email.
export function emailAddress(value) {
  const email = text(value, 254).toLowerCase();
  return EMAIL_RE.test(email) ? email : '';
}

// Case-insensitive "contains" regex for user-typed search text.
export const searchRegex = (value) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
