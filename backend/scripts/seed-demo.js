'use strict';
// OPTIONAL demo data for testing and screenshots.
// Run once:  npm run seed:demo   (from the repository root)
// It refuses to run if any orders already exist, so it never mixes with real data.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../src/config/db');
const { initDatabase } = require('../src/db/init');
const { today, addDays } = require('../src/utils/dates');

async function main() {
  await initDatabase();
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM orders');
  if (n > 0) {
    console.log('Orders already exist. Demo data was NOT added.');
    return;
  }
  const [[manager]] = await pool.query("SELECT id FROM users WHERE role = 'MANAGER' ORDER BY id LIMIT 1");
  if (!manager) {
    console.log('Create the first Manager first (set ADMIN_EMAIL and ADMIN_PASSWORD and start the server).');
    return;
  }
  const demoPassword = process.env.DEMO_PASSWORD || 'Demo@12345';
  const hash = await bcrypt.hash(demoPassword, 12);
  const t = today();

  await withTransaction(async (c) => {
    const q = (sql, p) => c.query(sql, p).then(([r]) => r);

    const b1 = (await q('INSERT INTO buyers (company_name, contact_name, email, phone) VALUES (?,?,?,?)',
      ['Demo Buyer: Northwind Apparel', 'Ayesha Rahman', 'buyer1@demo.local', '+8801700000001'])).insertId;
    const b2 = (await q('INSERT INTO buyers (company_name, contact_name, email, phone) VALUES (?,?,?,?)',
      ['Demo Buyer: Bluewave Retail', 'Tanvir Hasan', 'buyer2@demo.local', '+8801700000002'])).insertId;

    await q("INSERT INTO users (full_name, email, password_hash, role) VALUES (?,?,?,'STAFF')",
      ['Demo Staff', 'staff@demo.local', hash]);
    await q("INSERT INTO users (full_name, email, password_hash, role, buyer_id) VALUES (?,?,?,'BUYER',?)",
      ['Demo Buyer One', 'buyer1@demo.local', hash, b1]);
    await q("INSERT INTO users (full_name, email, password_hash, role, buyer_id) VALUES (?,?,?,'BUYER',?)",
      ['Demo Buyer Two', 'buyer2@demo.local', hash, b2]);

    const p = {};
    for (const [code, name, cat, price] of [
      ['TS-001', 'Basic Cotton T-Shirt', 'Tops', 3.2],
      ['PL-002', 'Pique Polo Shirt', 'Tops', 5.75],
      ['DN-003', 'Denim Trousers', 'Bottoms', 9.5],
      ['HD-004', 'Fleece Hoodie', 'Outerwear', 11.0]
    ]) {
      p[code] = (await q('INSERT INTO products (product_code, name, category, unit_price) VALUES (?,?,?,?)',
        [code, name, cat, price])).insertId;
    }

    const m = {};
    for (const [code, name, unit, min] of [
      ['FAB-CTN', 'Cotton Jersey Fabric', 'meters', 800],
      ['FAB-DNM', 'Denim Fabric 12oz', 'meters', 500],
      ['THR-PLY', 'Polyester Sewing Thread', 'cones', 100],
      ['BTN-4H', '4-Hole Buttons', 'pieces', 2000],
      ['ZIP-MTL', 'Metal Zippers', 'pieces', 300]
    ]) {
      m[code] = (await q('INSERT INTO materials (material_code, name, unit, minimum_stock) VALUES (?,?,?,?)',
        [code, name, unit, min])).insertId;
    }
    const tx = (mat, type, qty, d, note) => q(
      'INSERT INTO inventory_transactions (material_id, transaction_type, quantity, transaction_date, notes, recorded_by) VALUES (?,?,?,?,?,?)',
      [m[mat], type, qty, d, note, manager.id]);
    await tx('FAB-CTN', 'IN', 3000, addDays(t, -20), 'Opening stock');
    await tx('FAB-CTN', 'OUT', 1400, addDays(t, -5), 'Cutting for SG orders');
    await tx('FAB-DNM', 'IN', 900, addDays(t, -18), 'Opening stock');
    await tx('FAB-DNM', 'OUT', 520, addDays(t, -3), 'Cutting denim');
    await tx('THR-PLY', 'IN', 150, addDays(t, -15), 'Opening stock');
    await tx('THR-PLY', 'OUT', 70, addDays(t, -2), 'Sewing line usage');
    await tx('BTN-4H', 'IN', 10000, addDays(t, -15), 'Opening stock');
    await tx('ZIP-MTL', 'IN', 1000, addDays(t, -10), 'Opening stock');

    async function order(num, buyer, orderDate, due, status, items) {
      const id = (await q(
        'INSERT INTO orders (order_number, buyer_id, order_date, due_date, status, notes, created_by) VALUES (?,?,?,?,?,?,?)',
        [num, buyer, orderDate, due, status, 'Demo order', manager.id])).insertId;
      await q('INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?,?,?,?,?)',
        [id, null, 'PENDING', 'Order created', manager.id]);
      if (status !== 'PENDING') {
        await q('INSERT INTO order_status_history (order_id, old_status, new_status, changed_by) VALUES (?,?,?,?)',
          [id, 'PENDING', status, manager.id]);
      }
      const ids = [];
      for (const [code, qty] of items) {
        ids.push((await q('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?,?,?,(SELECT unit_price FROM products WHERE id = ?))',
          [id, p[code], qty, p[code]])).insertId);
      }
      return ids;
    }
    const prod = (itemId, d, qty) => q(
      'INSERT INTO production_records (order_item_id, production_date, quantity_produced, notes, recorded_by) VALUES (?,?,?,?,?)',
      [itemId, d, qty, 'Demo entry', manager.id]);

    const year = t.slice(0, 4);
    const o1 = await order(`SG-${year}-9001`, b1, addDays(t, -14), addDays(t, 10), 'IN_PRODUCTION', [['TS-001', 4000], ['PL-002', 1500]]);
    await prod(o1[0], addDays(t, -6), 600); await prod(o1[0], addDays(t, -5), 650); await prod(o1[0], addDays(t, -4), 700);
    await prod(o1[1], addDays(t, -3), 400);

    const o2 = await order(`SG-${year}-9002`, b2, addDays(t, -10), addDays(t, 4), 'IN_PRODUCTION', [['DN-003', 3500]]);
    await prod(o2[0], addDays(t, -2), 300); await prod(o2[0], addDays(t, -1), 350);

    await order(`SG-${year}-9003`, b1, addDays(t, -2), addDays(t, 30), 'CONFIRMED', [['HD-004', 1200]]);
    await order(`SG-${year}-9004`, b2, addDays(t, -1), addDays(t, 45), 'PENDING', [['TS-001', 2000], ['DN-003', 800]]);

    await q("INSERT INTO factory_calendar (calendar_date, day_type, description, created_by) VALUES (?, 'HOLIDAY', 'Demo holiday', ?)",
      [addDays(t, 7), manager.id]);
  });

  console.log('Demo data added.');
  console.log(`Demo logins (password: ${demoPassword}): staff@demo.local, buyer1@demo.local, buyer2@demo.local`);
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => pool.end());
