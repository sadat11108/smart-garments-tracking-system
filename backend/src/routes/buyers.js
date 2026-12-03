'use strict';
// Buyers (customers). Staff can read; only Managers can create or edit.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');

const router = express.Router();

function readBody(body) {
  return {
    company_name: v.str(body.company_name, 'Company name', { required: true, max: 150 }),
    contact_name: v.str(body.contact_name, 'Contact name', { max: 120 }),
    email: v.email(body.email, 'Email'),
    phone: v.str(body.phone, 'Phone', { max: 40 }),
    address: v.str(body.address, 'Address', { max: 255 })
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const activeOnly = req.query.active === '1';
  const [rows] = await pool.query(
    `SELECT b.*, (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = b.id) AS order_count
       FROM buyers b ${activeOnly ? 'WHERE b.is_active = 1' : ''}
      ORDER BY b.company_name`
  );
  res.json({ buyers: rows });
}));

router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const b = readBody(req.body);
  try {
    const [r] = await pool.query(
      'INSERT INTO buyers (company_name, contact_name, email, phone, address) VALUES (?, ?, ?, ?, ?)',
      [b.company_name, b.contact_name, b.email, b.phone, b.address]
    );
    res.status(201).json({ id: r.insertId, message: 'Buyer created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A buyer with this company name already exists');
    throw err;
  }
}));

router.put('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const b = readBody(req.body);
  const isActive = req.body.is_active === undefined ? 1 : (v.bool(req.body.is_active) ? 1 : 0);
  try {
    const [r] = await pool.query(
      `UPDATE buyers SET company_name = ?, contact_name = ?, email = ?, phone = ?, address = ?, is_active = ?
        WHERE id = ?`,
      [b.company_name, b.contact_name, b.email, b.phone, b.address, isActive, id]
    );
    if (!r.affectedRows) throw v.notFound('Buyer not found');
    res.json({ message: 'Buyer updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A buyer with this company name already exists');
    throw err;
  }
}));

module.exports = router;
