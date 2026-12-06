/* Small, readable validators. Each returns an error message, or '' when the value is fine. */

export const required = (value, message) => (String(value ?? '').trim() ? '' : message);

export const minLength = (value, min, message) => (String(value ?? '').trim().length >= min ? '' : message);

export const maxLength = (value, max, message) => (String(value ?? '').length <= max ? '' : message);

export const isEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value ?? '').trim()) ? '' : 'Enter an email address like name@example.com.';

/* Egyptian mobile numbers: 010, 011, 012 or 015 followed by 8 digits. +20 and spaces are allowed. */
export const isEgyptianMobile = (value) => {
  const cleaned = String(value ?? '').replace(/[\s-]/g, '');
  return /^(?:\+20|0020|0)?1[0125]\d{8}$/.test(cleaned)
    ? ''
    : 'Enter an Egyptian mobile number such as 010 1234 5678.';
};

export const isIntegerInRange = (value, min, max, message) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? '' : message;
};

/* Returns the first non-empty message from a list of checks. */
export const firstError = (...checks) => checks.find(Boolean) || '';
