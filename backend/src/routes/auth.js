'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { authenticate, issueSession, clearSession } = require('../middleware/auth');
const v = require('../utils/validate');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' }
});

// A fixed hash so failed logins for unknown emails take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function publicUser(u) {
  return {
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    role: u.role,
    buyer_id: u.buyer_id || null,
    buyer_name: u.buyer_name || null
  };
}

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const email = v.email(req.body.email, 'Email', { required: true });
  const password = v.str(req.body.password, 'Password', { required: true, max: 200 });

  const [rows] = await pool.query(
    `SELECT u.*, b.company_name AS buyer_name
       FROM users u LEFT JOIN buyers b ON b.id = u.buyer_id
      WHERE u.email = ?`,
    [email]
  );
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !ok || !user.is_active) {
    throw new v.HttpError(401, 'Incorrect email or password');
  }
  if (user.role === 'BUYER' && !user.buyer_id) {
    throw new v.HttpError(403, 'This buyer account is not linked to a buyer yet. Contact the factory.');
  }

  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  issueSession(res, user);
  res.json({ user: publicUser(user) });
}));

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ message: 'Signed out' });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post('/change-password', authenticate, asyncHandler(async (req, res) => {
  const current = v.str(req.body.current_password, 'Current password', { required: true, max: 200 });
  const next = v.str(req.body.new_password, 'New password', { required: true, min: 8, max: 200 });

  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!row || !(await bcrypt.compare(current, row.password_hash))) {
    throw v.bad('Current password is incorrect');
  }
  const hash = await bcrypt.hash(next, 12);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
  res.json({ message: 'Password updated' });
}));

module.exports = router;
