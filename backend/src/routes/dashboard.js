'use strict';
// Dashboard summaries and reports. All figures come from the database.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');
const { today, addDays } = require('../utils/dates');
const { STATUSES, ACTIVE_STATUSES, getOrder } = require('../services/orders');
const { planOrder, loadContext } = require('../services/planner');
const { STOCK_SQL, withStock } = require('../services/inventory');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const t = today();
  const from = v.date(req.query.from, 'From date');
  const to = v.date(req.query.to, 'To date');
  if (from && to && to < from) throw v.bad('To date cannot be before From date');

  const where = [];
  const params = [];
  if (from) { where.push('order_date >= ?'); params.push(from); }
  if (to) { where.push('order_date <= ?'); params.push(to); }
  const filter = where.length ? 'WHERE ' + where.join(' AND ') : '';

  // Status counts
  const [statusRows] = await pool.query(`SELECT status, COUNT(*) AS n FROM orders ${filter} GROUP BY status`, params);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  statusRows.forEach((r) => { byStatus[r.status] = Number(r.n); });
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);

  // Active orders: overdue and planner risk
  const [activeRows] = await pool.query(
    `SELECT id FROM orders WHERE status IN (?) ${where.length ? 'AND ' + where.join(' AND ') : ''} ORDER BY due_date`,
    [ACTIVE_STATUSES, ...params]
  );
  const ctx = await loadContext();
  const riskOrders = [];
  const productionSummary = [];
  for (const { id } of activeRows) {
    const order = await getOrder(id);
    const plan = await planOrder({ order, ctx });
    if (plan.result === 'AT_RISK' || plan.result === 'OVERDUE') {
      riskOrders.push({
        id: order.id,
        order_number: order.order_number,
        buyer_name: order.buyer_name,
        due_date: order.due_date,
        status: order.status,
        remaining: order.total_remaining,
        result: plan.result,
        reason: plan.reasons[1] || plan.reasons[0]
      });
    }
    if (order.status === 'IN_PRODUCTION' || order.status === 'CONFIRMED') {
      productionSummary.push({
        id: order.id,
        order_number: order.order_number,
        buyer_name: order.buyer_name,
        due_date: order.due_date,
        status: order.status,
        total_quantity: order.total_quantity,
        total_produced: order.total_produced,
        total_remaining: order.total_remaining,
        progress: order.progress
      });
    }
  }
  const overdueCount = riskOrders.filter((r) => r.result === 'OVERDUE').length;

  // Recent orders
  const [recent] = await pool.query(
    `SELECT o.id, o.order_number, o.order_date, o.due_date, o.status, b.company_name AS buyer_name,
            COALESCE(SUM(oi.quantity), 0) AS total_quantity
       FROM orders o JOIN buyers b ON b.id = o.buyer_id
       LEFT JOIN order_items oi ON oi.order_id = o.id
      ${filter.replace(/order_date/g, 'o.order_date')}
      GROUP BY o.id ORDER BY o.created_at DESC, o.id DESC LIMIT 6`,
    params
  );

  // Upcoming deliveries (next 14 days)
  const [upcoming] = await pool.query(
    `SELECT o.id, o.order_number, o.due_date, o.status, b.company_name AS buyer_name
       FROM orders o JOIN buyers b ON b.id = o.buyer_id
      WHERE o.status IN ('PENDING','CONFIRMED','IN_PRODUCTION','COMPLETED')
        AND o.due_date >= ? AND o.due_date <= ?
      ORDER BY o.due_date LIMIT 10`,
    [t, addDays(t, 14)]
  );

  // Low stock materials
  const [materials] = await pool.query(`${STOCK_SQL} WHERE m.is_active = 1 GROUP BY m.id ORDER BY m.name`);
  const lowStock = materials.map(withStock).filter((m) => m.is_low_stock);

  // Report: production output for the last 14 days
  const start14 = addDays(t, -13);
  const [daily] = await pool.query(
    `SELECT production_date AS d, SUM(quantity_produced) AS qty
       FROM production_records WHERE production_date BETWEEN ? AND ?
      GROUP BY production_date`,
    [start14, t]
  );
  const dailyMap = new Map(daily.map((r) => [r.d, Number(r.qty)]));
  const productionTrend = [];
  for (let d = start14; d <= t; d = addDays(d, 1)) productionTrend.push({ date: d, quantity: dailyMap.get(d) || 0 });

  // Report: month totals
  const monthStart = t.slice(0, 8) + '01';
  const [[monthProd]] = await pool.query(
    'SELECT COALESCE(SUM(quantity_produced), 0) AS qty FROM production_records WHERE production_date BETWEEN ? AND ?',
    [monthStart, t]
  );
  const [[monthOrders]] = await pool.query(
    'SELECT COUNT(*) AS n FROM orders WHERE order_date BETWEEN ? AND ?', [monthStart, t]
  );
  const [[monthDelivered]] = await pool.query(
    `SELECT COUNT(DISTINCT order_id) AS n FROM order_status_history
      WHERE new_status = 'DELIVERED' AND DATE(changed_at) BETWEEN ? AND ?`, [monthStart, t]
  );

  res.json({
    today: t,
    filter: { from, to },
    cards: {
      total_orders: total,
      pending_orders: byStatus.PENDING,
      in_production: byStatus.IN_PRODUCTION,
      completed_orders: byStatus.COMPLETED,
      delayed_or_at_risk: riskOrders.length,
      overdue: overdueCount
    },
    status_counts: byStatus,
    recent_orders: recent.map((r) => ({ ...r, total_quantity: Number(r.total_quantity) })),
    production_summary: productionSummary.slice(0, 8),
    risk_orders: riskOrders,
    low_stock: lowStock.map((m) => ({
      id: m.id, material_code: m.material_code, name: m.name, unit: m.unit,
      current_stock: m.current_stock, minimum_stock: m.minimum_stock, stock_status: m.stock_status
    })),
    upcoming_deliveries: upcoming,
    reports: {
      production_trend: productionTrend,
      month: {
        start: monthStart,
        produced_quantity: Number(monthProd.qty),
        orders_received: Number(monthOrders.n),
        orders_delivered: Number(monthDelivered.n)
      }
    }
  });
}));

module.exports = router;
