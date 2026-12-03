'use strict';
// Buyer Portal. The buyer id ALWAYS comes from the authenticated account
// (req.user.buyer_id), never from the browser. Internal notes, staff names,
// prices, inventory and planning data are not returned.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');
const { today } = require('../utils/dates');
const { getOrder, ACTIVE_STATUSES } = require('../services/orders');

const router = express.Router();

function publicOrderRow(r) {
  const total_quantity = Number(r.total_quantity);
  const total_produced = Number(r.total_produced);
  return {
    id: r.id,
    order_number: r.order_number,
    order_date: r.order_date,
    due_date: r.due_date,
    status: r.status,
    product_summary: r.product_summary,
    total_quantity,
    total_produced,
    total_remaining: Math.max(total_quantity - total_produced, 0),
    progress: total_quantity ? Math.round((total_produced / total_quantity) * 1000) / 10 : 0
  };
}

async function listOwnOrders(buyerId) {
  const [rows] = await pool.query(
    `SELECT o.id, o.order_number, o.order_date, o.due_date, o.status,
            COALESCE(SUM(oi.quantity), 0) AS total_quantity,
            COALESCE(SUM(LEAST(COALESCE(ip.produced, 0), oi.quantity)), 0) AS total_produced,
            GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR ', ') AS product_summary
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN (SELECT order_item_id, SUM(quantity_produced) AS produced
                    FROM production_records GROUP BY order_item_id) ip ON ip.order_item_id = oi.id
      WHERE o.buyer_id = ?
      GROUP BY o.id
      ORDER BY o.order_date DESC, o.id DESC`,
    [buyerId]
  );
  return rows.map(publicOrderRow);
}

router.get('/summary', asyncHandler(async (req, res) => {
  const orders = await listOwnOrders(req.user.buyer_id);
  const t = today();
  const active = orders.filter((o) => ACTIVE_STATUSES.includes(o.status));
  const upcoming = orders
    .filter((o) => [...ACTIVE_STATUSES, 'COMPLETED'].includes(o.status) && o.due_date >= t)
    .sort((a, b) => (a.due_date < b.due_date ? -1 : 1))
    .slice(0, 5)
    .map((o) => ({ id: o.id, order_number: o.order_number, due_date: o.due_date, status: o.status, progress: o.progress }));

  res.json({
    buyer_name: req.user.buyer_name,
    total_orders: orders.length,
    active_orders: active.length,
    completed_orders: orders.filter((o) => o.status === 'COMPLETED' || o.status === 'DELIVERED').length,
    upcoming_deliveries: upcoming
  });
}));

router.get('/orders', asyncHandler(async (req, res) => {
  res.json({ orders: await listOwnOrders(req.user.buyer_id) });
}));

router.get('/orders/:id', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const order = await getOrder(id, { buyerId: req.user.buyer_id });
  // Same message whether the order does not exist or belongs to someone else.
  if (!order) throw v.notFound('Order not found');

  const [history] = await pool.query(
    `SELECT new_status, changed_at FROM order_status_history
      WHERE order_id = ? ORDER BY changed_at, id`,
    [id]
  );
  const delivered = history.filter((h) => h.new_status === 'DELIVERED').pop();

  res.json({
    order: {
      id: order.id,
      order_number: order.order_number,
      order_date: order.order_date,
      due_date: order.due_date,
      status: order.status,
      total_quantity: order.total_quantity,
      total_produced: order.total_produced,
      total_remaining: order.total_remaining,
      progress: order.progress,
      expected_delivery_date: order.status === 'CANCELLED' ? null : order.due_date,
      delivered_at: delivered ? delivered.changed_at : null,
      items: order.items.map((i) => ({
        product_name: i.product_name,
        product_code: i.product_code,
        quantity: i.quantity,
        produced: Math.min(i.produced, i.quantity),
        remaining: i.remaining,
        progress: i.progress
      })),
      timeline: history.map((h) => ({ status: h.new_status, date: h.changed_at }))
    }
  });
}));

module.exports = router;
