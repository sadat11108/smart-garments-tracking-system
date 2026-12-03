'use strict';
// Creates the tables (if missing) and the first Manager account (if no users exist).
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { pool, config } = require('../config/db');

function findSchemaFile() {
  const candidates = [
    process.env.SCHEMA_FILE,
    path.join(__dirname, '..', '..', '..', 'database', 'schema.sql'),
    path.join(__dirname, 'schema.sql')
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

async function applySchema() {
  const file = findSchemaFile();
  if (!file) {
    console.warn('[db] schema.sql not found, skipping table creation');
    return;
  }
  const sql = fs.readFileSync(file, 'utf8');
  const conn = await mysql.createConnection({ ...config, multipleStatements: true });
  try {
    await conn.query(sql);
    console.log('[db] schema checked/applied from', path.relative(process.cwd(), file));
  } finally {
    await conn.end();
  }
}

async function ensureFirstManager() {
  const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (row.n > 0) return;

  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = process.env.ADMIN_NAME || 'Factory Manager';

  if (!email || password.length < 8) {
    console.warn('[db] No users exist. Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ chars) to create the first Manager.');
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, \'MANAGER\')',
    [name, email, hash]
  );
  console.log('[db] First Manager account created for', email);
}

async function initDatabase() {
  if (String(process.env.AUTO_MIGRATE || 'true').toLowerCase() !== 'false') {
    await applySchema();
  }
  await ensureFirstManager();
}

module.exports = { initDatabase };
