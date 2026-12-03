'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '.env') });


const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');


const { pool } = require('./src/config/db');
const { initDatabase } = require('./src/db/init');
const { authenticate, requireRole } = require('./src/middleware/auth');
const { requireAjaxHeader, apiNotFound, errorHandler } = require('./src/middleware/errors');


const app = express();
const PORT = Number(process.env.PORT || 3000);
const STAFF = ['MANAGER', 'STAFF'];


// Railway sits behind a proxy; needed for secure cookies and rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');


app.use(helmet());


// CORS: the frontend is served from this same server, so CORS only matters
// for extra trusted origins (for example a local dev server).
const allowlist = (process.env.FRONTEND_URL || '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
app.use('/api', cors({
  origin(origin, cb) {
    if (!origin || allowlist.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true
}));


app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());


// Health check (public)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', backend: 'online', database: 'connected', time: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'error', backend: 'online', database: 'disconnected' });
  }
});


app.use('/api', requireAjaxHeader);


// Public auth routes (login) and protected ones (me, logout, password)
app.use('/api/auth', require('./src/routes/auth'));


// Manager/Staff workspace APIs
app.use('/api/dashboard', authenticate, requireRole(...STAFF), require('./src/routes/dashboard'));
app.use('/api/orders', authenticate, requireRole(...STAFF), require('./src/routes/orders'));
app.use('/api/products', authenticate, requireRole(...STAFF), require('./src/routes/products'));
app.use('/api/buyers', authenticate, requireRole(...STAFF), require('./src/routes/buyers'));
app.use('/api/production', authenticate, requireRole(...STAFF), require('./src/routes/production'));
app.use('/api/materials', authenticate, requireRole(...STAFF), require('./src/routes/materials'));
app.use('/api/inventory', authenticate, requireRole(...STAFF), require('./src/routes/inventory'));
app.use('/api/capacity', authenticate, requireRole(...STAFF), require('./src/routes/capacity'));
app.use('/api/calendar', authenticate, requireRole(...STAFF), require('./src/routes/calendar'));
app.use('/api/planner', authenticate, requireRole(...STAFF), require('./src/routes/planner'));
app.use('/api/users', authenticate, requireRole('MANAGER'), require('./src/routes/users'));


// Buyer Portal APIs (ownership enforced inside)
app.use('/api/buyer', authenticate, requireRole('BUYER'), require('./src/routes/buyerPortal'));


app.use('/api', apiNotFound);


// Frontend static files
const frontendDir = process.env.FRONTEND_DIR
  ? path.resolve(process.env.FRONTEND_DIR)
  : path.join(__dirname, '..', 'frontend');


if (fs.existsSync(frontendDir)) {
  app.use(express.static(frontendDir, { extensions: ['html'], index: 'index.html' }));
  app.use((req, res) => res.status(404).sendFile(path.join(frontendDir, 'index.html')));
} else {
  app.get('/', (req, res) => res.json({ message: 'Smart Garments API is running' }));
}


app.use(errorHandler);


async function start() {
  try {
    await initDatabase();
    // Optional: load demo data once. Set SEED_DEMO_DATA=true, deploy, then remove it.
    if (String(process.env.SEED_DEMO_DATA || '').toLowerCase() === 'true') {
      await require('./scripts/seed-demo').seedDemo();
    }
  } catch (err) {
    console.error('[startup] Database initialisation failed:', err.message);
  }
  app.listen(PORT, () => console.log('[server] Smart Garments running on port ' + PORT));
}


start();