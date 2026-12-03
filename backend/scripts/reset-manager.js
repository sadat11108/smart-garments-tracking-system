'use strict';
// Creates a Manager account, or resets its password if the email already exists.
// Usage (from the repository root, with MYSQL_URL in backend/.env):
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=NewPassword123 npm run reset:manager
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = process.env.ADMIN_NAME || 'Factory Manager';
  if (!email || password.length < 8) {
    console.log('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) first.');
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (rows.length) {
    await pool.query("UPDATE users SET password_hash = ?, role = 'MANAGER', buyer_id = NULL, is_active = 1 WHERE id = ?", [hash, rows[0].id]);
    console.log('Password reset and Manager access restored for', email);
  } else {
    await pool.query("INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'MANAGER')", [name, email, hash]);
    console.log('Manager account created for', email);
  }
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => pool.end());
