'use strict';
// Small validation helpers. Every route validates its own input with these.

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const bad = (msg, details) => new HttpError(400, msg, details);
const notFound = (msg = 'Record not found') => new HttpError(404, msg);
const conflict = (msg) => new HttpError(409, msg);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function str(value, field, { required = false, max = 255, min = 0 } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) throw bad(`${field} is required`);
    return null;
  }
  const s = String(value).trim();
  if (s.length < min) throw bad(`${field} must be at least ${min} characters`);
  if (s.length > max) throw bad(`${field} must be at most ${max} characters`);
  return s;
}

function int(value, field, { required = false, min = null, max = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${field} is required`);
    return null;
  }
  const n = Number(value);
  if (!Number.isInteger(n)) throw bad(`${field} must be a whole number`);
  if (min !== null && n < min) throw bad(`${field} must be at least ${min}`);
  if (max !== null && n > max) throw bad(`${field} must be at most ${max}`);
  return n;
}

function num(value, field, { required = false, min = null, max = 1e10, decimals = 2 } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${field} is required`);
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${field} must be a number`);
  if (min !== null && n < min) throw bad(`${field} must be at least ${min}`);
  if (n > max) throw bad(`${field} is too large`);
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function date(value, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${field} is required`);
    return null;
  }
  if (!isValidDate(value)) throw bad(`${field} must be a valid date (YYYY-MM-DD)`);
  return value;
}

function oneOf(value, field, allowed, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${field} is required`);
    return null;
  }
  if (!allowed.includes(value)) throw bad(`${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

function email(value, field = 'Email', opts = {}) {
  const s = str(value, field, { ...opts, max: 190 });
  if (s === null) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad(`${field} is not a valid email address`);
  return s.toLowerCase();
}

function id(value, field = 'id') {
  return int(value, field, { required: true, min: 1 });
}

function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

module.exports = { HttpError, bad, notFound, conflict, isValidDate, str, int, num, date, oneOf, email, id, bool };
