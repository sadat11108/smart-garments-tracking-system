'use strict';
const { HttpError } = require('../utils/validate');

// Wrap async route handlers so thrown errors reach the error handler.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Simple CSRF defence: state-changing API calls must carry a custom header.
// Browsers cannot add this header cross-site without a CORS preflight,
// and the CORS allowlist blocks untrusted origins.
function requireAjaxHeader(req, res, next) {
  const safe = ['GET', 'HEAD', 'OPTIONS'];
  if (safe.includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
    return next(new HttpError(403, 'Request blocked'));
  }
  next();
}

function apiNotFound(req, res) {
  res.status(404).json({ error: 'API endpoint not found' });
}

// Safe error responses: no SQL, stack traces or internals reach the user.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError || (err.status && err.status < 500)) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'A record with the same unique value already exists' });
  }
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({ error: 'This record is in use and cannot be removed' });
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ error: 'A referenced record does not exist' });
  }
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
}

module.exports = { asyncHandler, requireAjaxHeader, apiNotFound, errorHandler };
