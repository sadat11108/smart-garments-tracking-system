'use strict';
// Raw materials. Staff can read; only Managers create or edit material information.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');
const { STOCK_SQL, withStock } = require('../services/inventory');

const router = express.Router();

function readBody(body) {
  return {
    material_code: v.str(body.material_code, 'Material code', { required: true, max: 40 }),
    name: v.str(body.name, 'Material name', { required: true, max: 150 }),
    unit: v.str(body.unit, 'Unit', { required: true, max: 30 }),
    minimum_stock: v.num(body.minimum_stock, 'Minimum stock', { required: true, min: 0 })
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const activeOnly = req.query.active === '1';
  const [rows] = await pool.query(
    `${STOCK_SQL} ${activeOnly ? 'WHERE m.is_active = 1' : ''} GROUP BY m.id ORDER BY m.name`
  );
  let materials = rows.map(withStock);
  if (req.query.low === '1') materials = materials.filter((m) => m.is_low_stock && m.is_active);
  res.json({ materials });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const [rows] = await pool.query(`${STOCK_SQL} WHERE m.id = ? GROUP BY m.id`, [id]);
  if (!rows[0]) throw v.notFound('Material not found');
  res.json({ material: withStock(rows[0]) });
}));

router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const m = readBody(req.body);
  try {
    const [r] = await pool.query(
      'INSERT INTO materials (material_code, name, unit, minimum_stock) VALUES (?, ?, ?, ?)',
      [m.material_code, m.name, m.unit, m.minimum_stock]
    );
    res.status(201).json({ id: r.insertId, message: 'Material created' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A material with this code already exists');
    throw err;
  }
}));

router.put('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const m = readBody(req.body);
  const isActive = req.body.is_active === undefined ? 1 : (v.bool(req.body.is_active) ? 1 : 0);
  try {
    const [r] = await pool.query(
      'UPDATE materials SET material_code = ?, name = ?, unit = ?, minimum_stock = ?, is_active = ? WHERE id = ?',
      [m.material_code, m.name, m.unit, m.minimum_stock, isActive, id]
    );
    if (!r.affectedRows) throw v.notFound('Material not found');
    res.json({ message: 'Material updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw v.conflict('A material with this code already exists');
    throw err;
  }
}));

module.exports = router;
