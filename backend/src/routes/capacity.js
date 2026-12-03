'use strict';
// Production capacity periods. Staff can read; Managers configure.
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');
const { parseOffDays } = require('../services/planner');

const router = express.Router();

function readBody(body) {
  const p = {
    start_date: v.date(body.start_date, 'Start date', { required: true }),
    end_date: v.date(body.end_date, 'End date', { required: true }),
    daily_capacity: v.int(body.daily_capacity, 'Daily capacity', { required: true, min: 1, max: 1000000 }),
    notes: v.str(body.notes, 'Notes', { max: 255 })
  };
  if (p.end_date < p.start_date) throw v.bad('End date cannot be before start date');

  const raw = Array.isArray(body.weekly_off_days) ? body.weekly_off_days.join(',') : String(body.weekly_off_days ?? '');
  if (raw.trim() !== '' && !/^\s*[0-6](\s*,\s*[0-6])*\s*$/.test(raw)) {
    throw v.bad('Weekly off days must be weekday numbers 0 to 6');
  }
  const days = [...new Set(parseOffDays(raw))].sort();
  if (days.length === 7) throw v.bad('At least one day of the week must be a working day');
  p.weekly_off_days = days.join(',');
  return p;
}

async function checkOverlap(p, excludeId = 0) {
  const [rows] = await pool.query(
    'SELECT id, start_date, end_date FROM production_capacity WHERE id <> ? AND start_date <= ? AND end_date >= ?',
    [excludeId, p.end_date, p.start_date]
  );
  if (rows.length) {
    throw v.conflict(`This period overlaps an existing period (${rows[0].start_date} to ${rows[0].end_date})`);
  }
}

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.*, u.full_name AS created_by_name FROM production_capacity c
       LEFT JOIN users u ON u.id = c.created_by ORDER BY c.start_date DESC`
  );
  res.json({
    periods: rows,
    defaults: {
      daily_capacity: Number(process.env.DEFAULT_DAILY_CAPACITY || 500),
      weekly_off_days: process.env.DEFAULT_WEEKLY_OFF_DAYS === undefined ? '5' : process.env.DEFAULT_WEEKLY_OFF_DAYS
    }
  });
}));

router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const p = readBody(req.body);
  await checkOverlap(p);
  const [r] = await pool.query(
    `INSERT INTO production_capacity (start_date, end_date, daily_capacity, weekly_off_days, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [p.start_date, p.end_date, p.daily_capacity, p.weekly_off_days, p.notes, req.user.id]
  );
  res.status(201).json({ id: r.insertId, message: 'Capacity period saved' });
}));

router.put('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const p = readBody(req.body);
  await checkOverlap(p, id);
  const [r] = await pool.query(
    `UPDATE production_capacity SET start_date = ?, end_date = ?, daily_capacity = ?, weekly_off_days = ?, notes = ?
      WHERE id = ?`,
    [p.start_date, p.end_date, p.daily_capacity, p.weekly_off_days, p.notes, id]
  );
  if (!r.affectedRows) throw v.notFound('Capacity period not found');
  res.json({ message: 'Capacity period updated' });
}));

router.delete('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const [r] = await pool.query('DELETE FROM production_capacity WHERE id = ?', [id]);
  if (!r.affectedRows) throw v.notFound('Capacity period not found');
  res.json({ message: 'Capacity period removed' });
}));

module.exports = router;
