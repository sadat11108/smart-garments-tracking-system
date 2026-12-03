'use strict';
// Factory calendar exceptions (holidays and special working days).
const express = require('express');
const { pool } = require('../config/db');
const { asyncHandler } = require('../middleware/errors');
const { requireRole } = require('../middleware/auth');
const v = require('../utils/validate');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const from = v.date(req.query.from, 'From date');
  if (from) { where.push('calendar_date >= ?'); params.push(from); }
  const to = v.date(req.query.to, 'To date');
  if (to) { where.push('calendar_date <= ?'); params.push(to); }
  const [rows] = await pool.query(
    `SELECT id, calendar_date, day_type, description FROM factory_calendar
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY calendar_date`,
    params
  );
  res.json({ days: rows });
}));

// Add or replace the entry for a date.
router.post('/', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const d = v.date(req.body.calendar_date, 'Date', { required: true });
  const type = v.oneOf(req.body.day_type || 'HOLIDAY', 'Day type', ['HOLIDAY', 'WORKING']);
  const description = v.str(req.body.description, 'Description', { max: 150 });
  await pool.query(
    `INSERT INTO factory_calendar (calendar_date, day_type, description, created_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE day_type = VALUES(day_type), description = VALUES(description)`,
    [d, type, description, req.user.id]
  );
  res.status(201).json({ message: 'Calendar date saved' });
}));

router.delete('/:id', requireRole('MANAGER'), asyncHandler(async (req, res) => {
  const id = v.id(req.params.id);
  const [r] = await pool.query('DELETE FROM factory_calendar WHERE id = ?', [id]);
  if (!r.affectedRows) throw v.notFound('Calendar entry not found');
  res.json({ message: 'Calendar date removed' });
}));

module.exports = router;
