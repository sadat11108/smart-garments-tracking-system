'use strict';
// Authentication (JWT in an httpOnly cookie) and role checks.
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { HttpError } = require('../utils/validate');

const COOKIE_NAME = 'sg_token';
const TOKEN_HOURS = Number(process.env.SESSION_HOURS || 8);

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long');
  }
  return secret;
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: TOKEN_HOURS * 60 * 60 * 1000
  };
}

function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, getSecret(), { expiresIn: `${TOKEN_HOURS}h` });
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

function clearSession(res) {
  const { maxAge, ...opts } = cookieOptions();
  res.clearCookie(COOKIE_NAME, opts);
}

// Verifies the cookie and reloads the user from the database on every request,
// so a deactivated account or changed role takes effect immediately.
async function authenticate(req, res, next) {
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token) throw new HttpError(401, 'Please sign in to continue');

    let payload;
    try {
      payload = jwt.verify(token, getSecret());
    } catch (_) {
      throw new HttpError(401, 'Your session has expired. Please sign in again');
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.role, u.buyer_id, u.is_active, b.company_name AS buyer_name
         FROM users u LEFT JOIN buyers b ON b.id = u.buyer_id
        WHERE u.id = ?`,
      [payload.sub]
    );
    const user = rows[0];
    if (!user || !user.is_active) throw new HttpError(401, 'Your account is not active');
    if (user.role === 'BUYER' && !user.buyer_id) throw new HttpError(403, 'This buyer account is not linked to a buyer');

    req.user = user;
    next();
  } catch (err) {
    if (err.status === 401) clearSession(res);
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You do not have permission to do this'));
    }
    next();
  };
}

module.exports = { authenticate, requireRole, issueSession, clearSession };
