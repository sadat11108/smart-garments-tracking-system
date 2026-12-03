'use strict';
// Shared order logic: loading orders with progress, status rules and history.
const { pool } = require('../config/db');

const STATUSES = ['PENDING', 'CONFIRMED', 'IN_PRODUCTION', 'COMPLETED', 'DELIVERED', 'CANCELLED'];
const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED', 'IN_PRODUCTION'];

// Allowed manual status changes.
const TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PENDING', 'IN_PRODUCTION', 'CANCELLED'],
  IN_PRODUCTION: ['COMPLETED', 'CANCELLED'],
  COMPLETED: ['DELIVERED', 'IN_PRODUCTION'],
  DELIVERED: [],
  CANCELLED: []
};

// Production can be recorded only for these statuses.
const PRODUCTION_OPEN = ['CONFIRMED', 'IN_PRODUCTION', 'COMPLETED'];

async function loadItems(db, orderId) {
  const [items] = await db.query(
    `SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price,
            p.product_code, p.name AS product_name, p.category,
            COALESCE(SUM(pr.quantity_produced), 0) AS produced
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       LEFT JOIN production_records pr ON pr.order_item_id = oi.id
      WHERE oi.order_id = ?
      GROUP BY oi.id
      ORDER BY oi.id`,
    [orderId]
  );
  return items.map((it) => {
    const produced = Number(it.produced);
    const remaining = Math.max(it.quantity - produced, 0);
    return {
      ...it,
      produced,
      remaining,
      progress: it.quantity > 0 ? Math.round((produced / it.quantity) * 1000) / 10 : 0,
      line_total: it.unit_price === null ? null : Math.round(it.unit_price * it.quantity * 100) / 100
    };
  });
}

function summarise(items) {
  const total_quantity = items.reduce((s, i) => s + i.quantity, 0);
  const total_produced = items.reduce((s, i) => s + Math.min(i.produced, i.quantity), 0);
  const total_remaining = items.reduce((s, i) => s + i.remaining, 0);
  const priced = items.filter((i) => i.line_total !== null);
  return {
    total_quantity,
    total_produced,
    total_remaining,
    progress: total_quantity > 0 ? Math.round((total_produced / total_quantity) * 1000) / 10 : 0,
    order_value: priced.length ? Math.round(priced.reduce((s, i) => s + i.line_total, 0) * 100) / 100 : null
  };
}

// Load one order with items and totals. If buyerId is given, the order
// must belong to that buyer (used by the Buyer Portal).
async function getOrder(id, { buyerId = null, db = pool } = {}) {
  const params = [id];
  let where = 'o.id = ?';
  if (buyerId !== null) { where += ' AND o.buyer_id = ?'; params.push(buyerId); }

  const [rows] = await db.query(
    `SELECT o.*, b.company_name AS buyer_name, u.full_name AS created_by_name
       FROM orders o
       JOIN buyers b ON b.id = o.buyer_id
       LEFT JOIN users u ON u.id = o.created_by
      WHERE ${where}`,
    params
  );
  if (!rows[0]) return null;
  const items = await loadItems(db, id);
  return { ...rows[0], items, ...summarise(items) };
}

async function addHistory(db, orderId, oldStatus, newStatus, userId, note = null) {
  await db.query(
    'INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)',
    [orderId, oldStatus, newStatus, note, userId]
  );
}

// After production changes, move the order status forward or back automatically.
async function syncStatusAfterProduction(db, orderId, userId) {
  const [[order]] = await db.query('SELECT id, status FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  const items = await loadItems(db, orderId);
  const { total_produced, total_remaining } = summarise(items);

  let next = order.status;
  if (order.status === 'CONFIRMED' && total_produced > 0) next = 'IN_PRODUCTION';
  if ((next === 'IN_PRODUCTION') && total_remaining === 0) next = 'COMPLETED';
  if (order.status === 'COMPLETED' && total_remaining > 0) next = 'IN_PRODUCTION';

  if (next !== order.status) {
    await db.query('UPDATE orders SET status = ? WHERE id = ?', [next, orderId]);
    await addHistory(db, orderId, order.status, next, userId, 'Updated automatically from production records');
  }
  return next;
}

async function nextOrderNumber(db = pool) {
  const year = new Date().getFullYear();
  const prefix = `SG-${year}-`;
  const [[row]] = await db.query(
    `SELECT MAX(CAST(SUBSTRING(order_number, ?) AS UNSIGNED)) AS maxSeq
       FROM orders WHERE order_number LIKE ?`,
    [prefix.length + 1, `${prefix}%`]
  );
  const seq = (row.maxSeq || 0) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

module.exports = {
  STATUSES, ACTIVE_STATUSES, TRANSITIONS, PRODUCTION_OPEN,
  loadItems, summarise, getOrder, addHistory, syncStatusAfterProduction, nextOrderNumber
};
