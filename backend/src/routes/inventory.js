'use strict';
// Inventory transactions (stock in / stock out). Managers and Staff may record.
const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');
const { today } = require('../utils/dates');

const router = express.Router();

router.get('/transactions', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const materialId = v.int(req.query.material_id, 'Material', { min: 1 });
  if (materialId) { where.push('t.material_id = ?'); params.push(materialId); }
  const type = v.oneOf(req.query.type || null, 'Type', ['IN', 'OUT']);
  if (type) { where.push('t.transaction_type = ?'); params.push(type); }
  const from = v.date(req.query.from, 'From date');
  if (from) { where.push('t.transaction_date >= ?'); params.push(from); }
  const to = v.date(req.query.to, 'To date');
  if (to) { where.push('t.transaction_date <= ?'); params.push(to); }
  const limit = v.int(req.query.limit, 'Limit', { min: 1, max: 1000 }) || 200;

  const [rows] = await pool.query(
    `SELECT t.id, t.material_id, m.material_code, m.name AS material_name, m.unit,
            t.transaction_type, t.quantity, t.transaction_date, t.notes, t.created_at,
            t.order_item_id, o.order_number, p.name AS product_name,
            u.full_name AS recorded_by_name
       FROM inventory_transactions t
       JOIN materials m ON m.id = t.material_id
       JOIN users u ON u.id = t.recorded_by
       LEFT JOIN order_items oi ON oi.id = t.order_item_id
       LEFT JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY t.transaction_date DESC, t.id DESC
      LIMIT ?`,
    [...params, limit]
  );
  res.json({ transactions: rows });
}));

router.post('/transactions', asyncHandler(async (req, res) => {
  const materialId = v.int(req.body.material_id, 'Material', { required: true, min: 1 });
  const type = v.oneOf(req.body.transaction_type, 'Transaction type', ['IN', 'OUT'], { required: true });
  const qty = v.num(req.body.quantity, 'Quantity', { required: true, min: 0.01, max: 100000000 });
  const txDate = v.date(req.body.transaction_date, 'Transaction date', { required: true });
  const orderItemId = v.int(req.body.order_item_id, 'Related order item', { min: 1 });
  const notes = v.str(req.body.notes, 'Notes', { max: 255 });
  if (txDate > today()) throw v.bad('Transaction date cannot be in the future');

  const result = await withTransaction(async (conn) => {
    // Lock the material row so two stock-outs cannot overdraw at the same time.
    const [[material]] = await conn.query('SELECT id, name, unit, is_active FROM materials WHERE id = ? FOR UPDATE', [materialId]);
    if (!material) throw v.notFound('Material not found');
    if (!material.is_active) throw v.bad('This material is inactive');

    if (orderItemId) {
      const [[item]] = await conn.query('SELECT id FROM order_items WHERE id = ?', [orderItemId]);
      if (!item) throw v.bad('Related order item does not exist');
    }

    const [[bal]] = await conn.query(
      `SELECT COALESCE(SUM(CASE WHEN transaction_type = 'IN' THEN quantity ELSE -quantity END), 0) AS stock
         FROM inventory_transactions WHERE material_id = ?`,
      [materialId]
    );
    const current = Number(bal.stock);
    const after = Math.round((type === 'IN' ? current + qty : current - qty) * 100) / 100;
    if (after < 0) {
      throw v.bad(`Not enough stock. Current stock of ${material.name} is ${current} ${material.unit}.`);
    }

    const [r] = await conn.query(
      `INSERT INTO inventory_transactions
         (material_id, transaction_type, quantity, transaction_date, order_item_id, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [materialId, type, qty, txDate, orderItemId, notes, req.user.id]
    );
    return { id: r.insertId, stock_after: after };
  });

  res.status(201).json({ ...result, message: 'Stock movement recorded' });
}));

module.exports = router;
