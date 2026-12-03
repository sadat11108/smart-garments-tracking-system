'use strict';
// Account management (Manager only; enforced in server.js).
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');

const router = express.Router();
const ROLES = ['MANAGER', 'STAFF', 'BUYER'];

async function checkBuyerLink(role, buyerId) {
  if (role !== 'BUYER') return null;
  if (!buyerId) throw v.bad('A buyer account must be linked to a buyer');
  const [[b]] = await pool.query('SELECT id FROM buyers WHERE id = ?', [buyerId]);
  if (!b) throw v.bad('Selected buyer does not exist');
  return buyerId;
}

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.role, u.buyer_id, u.is_active, u.last_login_at, u.created_at,
            b.company_name AS buyer_name
       FROM users u LEFT JOIN buyers b ON b.id = u.buyer_id
      ORDER BY u.role, u.full_name`
  );
  res.json({ users: rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const fullName = v.str(req.body.full_name, 'Full name', { required: true, max: 120 });
  const email = v.email(req.body.email, 'Email', { required: true });
  const password = v.str(req.body.password, 'Password', { required: true, min: 8, max: 200 });
  const role = v.oneOf(req.body.role, 'Role', ROLES, { required: true });
  const buyerId = await checkBuyerLink(role, v.int(req.body.buyer_id, 'Buyer', { min: 1 }));

  const hash = await bcrypt.hash(password, 12);
  try {
    const [r] = await pool.query(
      'INSERT INTO users (full_name, email, password_hash, role, buyer_id) VALUES (?, ?, ?, ?, ?)',
      [fullName, email, hash, role, buyerId]
    );
    res.status(201).json({ id: r.insertId, message: 'Account created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('An account with this email already exists');
    throw err;
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const [[existing]] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) throw v.notFound('Account not found');

  const fullName = v.str(req.body.full_name, 'Full name', { required: true, max: 120 });
  const role = v.oneOf(req.body.role, 'Role', ROLES, { required: true });
  const isActive = req.body.is_active === undefined ? !!existing.is_active : v.bool(req.body.is_active);
  const buyerId = await checkBuyerLink(role, v.int(req.body.buyer_id, 'Buyer', { min: 1 }));

  if (id === req.user.id && (!isActive || role !== 'MANAGER')) {
    throw v.bad('You cannot deactivate your own account or remove your own Manager role');
  }

  await pool.query(
    'UPDATE users SET full_name = ?, role = ?, buyer_id = ?, is_active = ? WHERE id = ?',
    [fullName, role, buyerId, isActive ? 1 : 0, id]
  );
  res.json({ message: 'Account updated' });
}));

router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const password = v.str(req.body.password, 'New password', { required: true, min: 8, max: 200 });
  const hash = await bcrypt.hash(password, 12);
  const [r] = await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
  if (!r.affectedRows) throw v.notFound('Account not found');
  res.json({ message: 'Password reset' });
}));

module.exports = router;
