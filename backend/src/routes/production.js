'use strict';
// Daily production records. Staff and Managers record output;
// only Managers can add CORRECTION entries. History is never deleted.
const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');
const { today } = require('../utils/dates');
const svc = require('../services/orders');

const router = express.Router();

// Order items with progress, for the production page selector and table.
router.get('/items', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const orderId = v.int(req.query.order_id, 'Order', { min: 1 });
  if (orderId) { where.push('o.id = ?'); params.push(orderId); }
  else { where.push(`o.status IN ('CONFIRMED','IN_PRODUCTION','COMPLETED')`); }

  const [rows] = await pool.query(
    `SELECT oi.id AS order_item_id, oi.quantity, o.id AS order_id, o.order_number, o.status, o.due_date,
            o.order_date, b.company_name AS buyer_name, p.name AS product_name, p.product_code,
            COALESCE(SUM(pr.quantity_produced), 0) AS produced,
            MAX(pr.production_date) AS last_production_date
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN buyers b ON b.id = o.buyer_id
       JOIN products p ON p.id = oi.product_id
       LEFT JOIN production_records pr ON pr.order_item_id = oi.id
      WHERE ${where.join(' AND ')}
      GROUP BY oi.id
      ORDER BY o.due_date, o.id, oi.id`,
    params
  );
  const t = today();
  const items = rows.map((r) => {
    const produced = Number(r.produced);
    return {
      ...r,
      produced,
      remaining: Math.max(r.quantity - produced, 0),
      progress: r.quantity ? Math.round((produced / r.quantity) * 1000) / 10 : 0,
      is_overdue: svc.ACTIVE_STATUSES.includes(r.status) && r.due_date < t,
      can_record: svc.PRODUCTION_OPEN.includes(r.status)
    };
  });
  res.json({ items });
}));

// Production history
router.get('/', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const orderId = v.int(req.query.order_id, 'Order', { min: 1 });
  if (orderId) { where.push('o.id = ?'); params.push(orderId); }
  const itemId = v.int(req.query.order_item_id, 'Order item', { min: 1 });
  if (itemId) { where.push('pr.order_item_id = ?'); params.push(itemId); }
  const from = v.date(req.query.from, 'From date');
  if (from) { where.push('pr.production_date >= ?'); params.push(from); }
  const to = v.date(req.query.to, 'To date');
  if (to) { where.push('pr.production_date <= ?'); params.push(to); }
  const limit = v.int(req.query.limit, 'Limit', { min: 1, max: 1000 }) || 200;

  const [rows] = await pool.query(
    `SELECT pr.id, pr.order_item_id, pr.production_date, pr.quantity_produced, pr.entry_type, pr.notes,
            pr.created_at, u.full_name AS recorded_by_name,
            o.id AS order_id, o.order_number, p.name AS product_name
       FROM production_records pr
       JOIN order_items oi ON oi.id = pr.order_item_id
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       JOIN users u ON u.id = pr.recorded_by
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY pr.production_date DESC, pr.id DESC
      LIMIT ?`,
    [...params, limit]
  );
  res.json({ records: rows });
}));

// Record daily production (or a Manager correction)
router.post('/', asyncHandler(async (req, res) => {
  const itemId = v.int(req.body.order_item_id, 'Order item', { required: true, min: 1 });
  const productionDate = v.date(req.body.production_date, 'Production date', { required: true });
  const entryType = v.oneOf(req.body.entry_type || 'PRODUCTION', 'Entry type', ['PRODUCTION', 'CORRECTION']);
  const notes = v.str(req.body.notes, 'Notes', { max: 255 });

  let qty;
  if (entryType === 'PRODUCTION') {
    qty = v.int(req.body.quantity_produced, 'Quantity produced', { required: true, min: 1, max: 1000000 });
  } else {
    if (req.user.role !== 'MANAGER') throw new v.HttpError(403, 'Only a Manager can record corrections');
    qty = v.int(req.body.quantity_produced, 'Correction quantity', { required: true, min: -1000000, max: 1000000 });
    if (qty === 0) throw v.bad('Correction quantity cannot be zero');
    if (!notes) throw v.bad('Please explain the reason for the correction in the notes');
  }
  if (productionDate > today()) throw v.bad('Production date cannot be in the future');

  const result = await withTransaction(async (conn) => {
    const [[item]] = await conn.query(
      `SELECT oi.id, oi.quantity, oi.order_id, o.status, o.order_date, o.order_number
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.id = ? FOR UPDATE`,
      [itemId]
    );
    if (!item) throw v.notFound('Order item not found');
    if (!svc.PRODUCTION_OPEN.includes(item.status)) {
      throw v.bad(`Production cannot be recorded for an order with status ${item.status}. Confirm the order first.`);
    }
    if (productionDate < item.order_date) throw v.bad('Production date cannot be before the order date');

    const [[{ produced }]] = await conn.query(
      'SELECT COALESCE(SUM(quantity_produced), 0) AS produced FROM production_records WHERE order_item_id = ?',
      [itemId]
    );
    const newTotal = Number(produced) + qty;
    if (newTotal > item.quantity) {
      throw v.bad(`This would bring total production to ${newTotal}, above the ordered quantity of ${item.quantity}. Remaining: ${item.quantity - Number(produced)}.`);
    }
    if (newTotal < 0) throw v.bad('Correction would make total production negative');

    const [r] = await conn.query(
      `INSERT INTO production_records (order_item_id, production_date, quantity_produced, entry_type, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [itemId, productionDate, qty, entryType, notes, req.user.id]
    );
    const status = await svc.syncStatusAfterProduction(conn, item.order_id, req.user.id);
    return { id: r.insertId, total_produced: newTotal, remaining: item.quantity - newTotal, order_status: status };
  });

  res.status(201).json({ ...result, message: 'Production recorded' });
}));

module.exports = router;
