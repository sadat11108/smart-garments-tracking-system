'use strict';
// Products. Staff can read; only Managers can create or edit.
// Products are deactivated instead of deleted so order history stays intact.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');

const router = express.Router();

function readBody(body) {
  return {
    product_code: v.str(body.product_code, 'Product code', { required: true, max: 40 }),
    name: v.str(body.name, 'Product name', { required: true, max: 150 }),
    category: v.str(body.category, 'Category', { max: 80 }),
    description: v.str(body.description, 'Description', { max: 255 }),
    unit_price: v.num(body.unit_price, 'Unit price', { min: 0 })
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const activeOnly = req.query.active === '1';
  const [rows] = await pool.query(
    `SELECT * FROM products ${activeOnly ? 'WHERE is_active = 1' : ''} ORDER BY name`
  );
  res.json({ products: rows });
}));

router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const p = readBody(req.body);
  try {
    const [r] = await pool.query(
      'INSERT INTO products (product_code, name, category, description, unit_price) VALUES (?, ?, ?, ?, ?)',
      [p.product_code, p.name, p.category, p.description, p.unit_price]
    );
    res.status(201).json({ id: r.insertId, message: 'Product created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A product with this code already exists');
    throw err;
  }
}));

router.put('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const p = readBody(req.body);
  const isActive = req.body.is_active === undefined ? 1 : (v.bool(req.body.is_active) ? 1 : 0);
  try {
    const [r] = await pool.query(
      `UPDATE products SET product_code = ?, name = ?, category = ?, description = ?, unit_price = ?, is_active = ?
        WHERE id = ?`,
      [p.product_code, p.name, p.category, p.description, p.unit_price, isActive, id]
    );
    if (!r.affectedRows) throw v.notFound('Product not found');
    res.json({ message: 'Product updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A product with this code already exists');
    throw err;
  }
}));

module.exports = router;
