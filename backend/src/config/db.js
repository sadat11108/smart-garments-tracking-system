'use strict';
// MySQL connection pool.
// Works with Railway's MySQL variables (MYSQL_URL or MYSQLHOST/MYSQLUSER/...)
// and with plain DB_HOST/DB_USER/... variables for local development.
const mysql = require('mysql2/promise');


function buildConfig() {
  const common = {
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
    // Keep DATE columns as 'YYYY-MM-DD' strings so dates never shift by timezone.
    dateStrings: true,
    decimalNumbers: true,
    timezone: 'Z',
    charset: 'utf8mb4'
  };


  const url = process.env.MYSQL_URL || process.env.DATABASE_URL;
  if (url) {
    const u = new URL(url);
    return {
      ...common,
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, '')
    };
  }


  return {
    ...common,
    host: process.env.DB_HOST || process.env.MYSQLHOST || 'localhost',
    port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
    user: process.env.DB_USER || process.env.MYSQLUSER || 'root',
    password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD || '',
    database: process.env.DB_NAME || process.env.MYSQLDATABASE || 'railway'
  };
}


// MySQL 8 uses caching_sha2_password. Without TLS, the driver must fetch the
// server's RSA key, which newer mysql2 versions block by default. Railway's
// private network (*.railway.internal) is already encrypted end to end, so
// allowing key retrieval there is safe. Elsewhere it is opt-in through
// DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true.
function withAuthOptions(cfg) {
  const privateRailway = /\.railway\.internal$/i.test(cfg.host || '');
  const optIn = String(process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL || '').toLowerCase() === 'true';
  return { ...cfg, allowPublicKeyRetrieval: privateRailway || optIn };
}


const config = withAuthOptions(buildConfig());
const pool = mysql.createPool(config);


// Store and read TIMESTAMP values in UTC on every connection, so the
// browser can convert them to local time correctly.
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});


// Run a function inside a transaction. The callback receives a connection.
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    conn.release();
  }
}


module.exports = { pool, config, withTransaction };