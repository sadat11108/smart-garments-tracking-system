'use strict';
// Orders. Manager and Staff can read; only Managers create, edit or change status.
const express = require('express');
const { pool, withTransaction } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');
const { today } = require('../utils/dates');
const svc = require('../services/orders');

const router = express.Router();

// ---------- List ----------
router.get('/', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];

  const status = v.oneOf(req.query.status || null, 'Status', svc.STATUSES);
  if (status) { where.push('o.status = ?'); params.push(status); }

  const buyerId = v.int(req.query.buyer_id, 'Buyer', { min: 1 });
  if (buyerId) { where.push('o.buyer_id = ?'); params.push(buyerId); }

  const from = v.date(req.query.from, 'From date');
  if (from) { where.push('o.order_date >= ?'); params.push(from); }
  const to = v.date(req.query.to, 'To date');
  if (to) { where.push('o.order_date <= ?'); params.push(to); }

  if (req.query.overdue === '1') {
    where.push(`o.status IN ('PENDING','CONFIRMED','IN_PRODUCTION') AND o.due_date < ?`);
    params.push(today());
  }
  if (req.query.active === '1') {
    where.push(`o.status IN ('PENDING','CONFIRMED','IN_PRODUCTION')`);
  }

  const q = v.str(req.query.q, 'Search', { max: 100 });
  if (q) {
    where.push('(o.order_number LIKE ? OR b.company_name LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }

  const limit = v.int(req.query.limit, 'Limit', { min: 1, max: 500 }) || 200;

  const [rows] = await pool.query(
    `SELECT o.id, o.order_number, o.buyer_id, b.company_name AS buyer_name,
            o.order_date, o.due_date, o.status, o.created_at,
            COUNT(oi.id) AS item_count,
            COALESCE(SUM(oi.quantity), 0) AS total_quantity,
            COALESCE(SUM(LEAST(COALESCE(ip.produced, 0), oi.quantity)), 0) AS total_produced,
            GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR ', ') AS product_summary
       FROM orders o
       JOIN buyers b ON b.id = o.buyer_id
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN (SELECT order_item_id, SUM(quantity_produced) AS produced
                    FROM production_records GROUP BY order_item_id) ip ON ip.order_item_id = oi.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      GROUP BY o.id
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT ?`,
    [...params, limit]
  );

  const t = today();
  const orders = rows.map((r) => {
    const total_quantity = Number(r.total_quantity);
    const total_produced = Number(r.total_produced);
    return {
      ...r,
      total_quantity,
      total_produced,
      total_remaining: total_quantity - total_produced,
      progress: total_quantity ? Math.round((total_produced / total_quantity) * 1000) / 10 : 0,
      is_overdue: svc.ACTIVE_STATUSES.includes(r.status) && r.due_date < t
    };
  });
  res.json({ orders });
}));

router.get('/next-number', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  res.json({ order_number: await svc.nextOrderNumber() });
}));

// ---------- Details ----------
router.get('/:id', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const order = await svc.getOrder(id);
  if (!order) throw v.notFound('Order not found');

  const [history] = await pool.query(
    `SELECT h.old_status, h.new_status, h.note, h.changed_at, u.full_name AS changed_by_name
       FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
      WHERE h.order_id = ? ORDER BY h.changed_at DESC, h.id DESC`,
    [id]
  );
  order.status_history = history;
  order.allowed_transitions = svc.TRANSITIONS[order.status];
  order.is_overdue = svc.ACTIVE_STATUSES.includes(order.status) && order.due_date < today();
  res.json({ order });
}));

// ---------- Validation for create/update ----------
function readHeader(body) {
  const h = {
    buyer_id: v.int(body.buyer_id, 'Buyer', { required: true, min: 1 }),
    order_number: v.str(body.order_number, 'Order number', { max: 40 }),
    order_date: v.date(body.order_date, 'Order date', { required: true }),
    due_date: v.date(body.due_date, 'Due date', { required: true }),
    notes: v.str(body.notes, 'Notes', { max: 2000 })
  };
  if (h.order_number && !/^[A-Za-z0-9\-_/]+$/.test(h.order_number)) {
    throw v.bad('Order number may only contain letters, numbers, -, _ and /');
  }
  if (h.due_date < h.order_date) throw v.bad('Due date cannot be earlier than order date');
  return h;
}

function readItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw v.bad('At least one order item is required');
  if (items.length > 100) throw v.bad('Too many items in one order');
  return items.map((it, i) => ({
    id: v.int(it.id, `Item ${i + 1} id`, { min: 1 }),
    product_id: v.int(it.product_id, `Item ${i + 1} product`, { required: true, min: 1 }),
    quantity: v.int(it.quantity, `Item ${i + 1} quantity`, { required: true, min: 1, max: 10000000 }),
    unit_price: v.num(it.unit_price, `Item ${i + 1} unit price`, { min: 0 })
  }));
}

async function checkRefs(conn, header, items) {
  const [[buyer]] = await conn.query('SELECT id, is_active FROM buyers WHERE id = ?', [header.buyer_id]);
  if (!buyer) throw v.bad('Selected buyer does not exist');
  const productIds = [...new Set(items.map((i) => i.product_id))];
  if (!productIds.length) return;
  const [prods] = await conn.query('SELECT id FROM products WHERE id IN (?)', [productIds]);
  if (prods.length !== productIds.length) throw v.bad('One or more selected products do not exist');
}

// ---------- Create ----------
router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const header = readHeader(req.body);
  const items = readItems(req.body.items);

  const result = await withTransaction(async (conn) => {
    await checkRefs(conn, header, items);
    const orderNumber = header.order_number || await svc.nextOrderNumber(conn);
    const [dup] = await conn.query('SELECT id FROM orders WHERE order_number = ?', [orderNumber]);
    if (dup.length) throw v.conflict(`Order number ${orderNumber} already exists`);

    const [r] = await conn.query(
      `INSERT INTO orders (order_number, buyer_id, order_date, due_date, status, notes, created_by)
       VALUES (?, ?, ?, ?, 'PENDING', ?, ?)`,
      [orderNumber, header.buyer_id, header.order_date, header.due_date, header.notes, req.user.id]
    );
    for (const it of items) {
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [r.insertId, it.product_id, it.quantity, it.unit_price]
      );
    }
    await svc.addHistory(conn, r.insertId, null, 'PENDING', req.user.id, 'Order created');
    return { id: r.insertId, order_number: orderNumber };
  });

  res.status(201).json({ ...result, message: 'Order created' });
}));

// ---------- Update ----------
router.put('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const header = readHeader(req.body);
  const items = req.body.items === undefined ? null : readItems(req.body.items);

  await withTransaction(async (conn) => {
    const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (!order) throw v.notFound('Order not found');
    if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
      throw v.bad(`A ${order.status.toLowerCase()} order cannot be edited`);
    }
    await checkRefs(conn, header, items || []);

    const orderNumber = header.order_number || order.order_number;
    if (orderNumber !== order.order_number) {
      const [dup] = await conn.query('SELECT id FROM orders WHERE order_number = ? AND id <> ?', [orderNumber, id]);
      if (dup.length) throw v.conflict(`Order number ${orderNumber} already exists`);
    }

    await conn.query(
      'UPDATE orders SET order_number = ?, buyer_id = ?, order_date = ?, due_date = ?, notes = ? WHERE id = ?',
      [orderNumber, header.buyer_id, header.order_date, header.due_date, header.notes, id]
    );

    if (items) {
      if (order.status === 'COMPLETED') throw v.bad('Items of a completed order cannot be changed');
      const existing = await svc.loadItems(conn, id);
      const byId = new Map(existing.map((e) => [e.id, e]));

      const [refs] = await conn.query(
        `SELECT oi.id,
                (SELECT COUNT(*) FROM production_records pr WHERE pr.order_item_id = oi.id) AS prod_count,
                (SELECT COUNT(*) FROM inventory_transactions it WHERE it.order_item_id = oi.id) AS inv_count
           FROM order_items oi WHERE oi.order_id = ?`,
        [id]
      );
      const hasHistory = new Map(refs.map((r) => [r.id, r.prod_count > 0 || r.inv_count > 0]));
      const keepIds = new Set(items.filter((i) => i.id).map((i) => i.id));

      for (const e of existing) {
        if (!keepIds.has(e.id)) {
          if (hasHistory.get(e.id)) {
            throw v.bad(`${e.product_name} already has production or inventory history and cannot be removed`);
          }
          await conn.query('DELETE FROM order_items WHERE id = ?', [e.id]);
        }
      }

      for (const it of items) {
        if (it.id) {
          const e = byId.get(it.id);
          if (!e) throw v.bad('An item does not belong to this order');
          if (e.product_id !== it.product_id && hasHistory.get(e.id)) {
            throw v.bad(`Product cannot be changed for ${e.product_name} because it already has history`);
          }
          if (it.quantity < e.produced) {
            throw v.bad(`Quantity for ${e.product_name} cannot be less than the ${e.produced} already produced`);
          }
          await conn.query(
            'UPDATE order_items SET product_id = ?, quantity = ?, unit_price = ? WHERE id = ?',
            [it.product_id, it.quantity, it.unit_price, it.id]
          );
        } else {
          await conn.query(
            'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
            [id, it.product_id, it.quantity, it.unit_price]
          );
        }
      }
      await svc.syncStatusAfterProduction(conn, id, req.user.id);
    }
  });

  res.json({ message: 'Order updated' });
}));

// ---------- Status change ----------
router.patch('/:id/status', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const status = v.oneOf(req.body.status, 'Status', svc.STATUSES, { required: true });
  const note = v.str(req.body.note, 'Note', { max: 255 });

  await withTransaction(async (conn) => {
    const [[order]] = await conn.query('SELECT id, status FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (!order) throw v.notFound('Order not found');
    if (!svc.TRANSITIONS[order.status].includes(status)) {
      throw v.bad(`Cannot change status from ${order.status} to ${status}`);
    }
    if (status === 'COMPLETED') {
      const items = await svc.loadItems(conn, id);
      if (svc.summarise(items).total_remaining > 0) {
        throw v.bad('An order can only be completed when all quantities have been produced');
      }
    }
    if (status === 'CANCELLED' && !note) throw v.bad('Please give a reason for cancelling');
    await conn.query('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
    await svc.addHistory(conn, id, order.status, status, req.user.id, note);
  });

  res.json({ message: 'Status updated' });
}));

module.exports = router;
