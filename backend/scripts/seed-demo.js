'use strict';
// OPTIONAL demo data for testing, screenshots and presentations.
//
// Two ways to run it:
//  1. On Railway: add the variable SEED_DEMO_DATA=true and redeploy.
//     The server loads the data once on startup. Remove the variable afterwards.
//  2. Locally:    npm run seed:demo   (from the repository root)
//
// It refuses to run if any orders already exist, so it never mixes with real orders.
// Buyers, products and materials that already exist (same code/name) are reused.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });


const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../src/config/db');
const { initDatabase } = require('../src/db/init');
const { today, addDays, weekday } = require('../src/utils/dates');


const FRIDAY = 5;


async function seedDemo() {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM orders');
  if (n > 0) {
    console.log('[demo] Orders already exist. Demo data was NOT added.');
    return false;
  }
  const [[manager]] = await pool.query("SELECT id FROM users WHERE role = 'MANAGER' ORDER BY id LIMIT 1");
  if (!manager) {
    console.log('[demo] No Manager account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD first.');
    return false;
  }
  const M = manager.id;
  const demoPassword = process.env.DEMO_PASSWORD || 'Demo@12345';
  const hash = await bcrypt.hash(demoPassword, 12);
  const t = today();
  const year = t.slice(0, 4);


  await withTransaction(async (c) => {
    const q = (sql, p) => c.query(sql, p).then(([r]) => r);
    const one = (sql, p) => c.query(sql, p).then(([r]) => r[0]);


    // ---------- Buyers ----------
    async function buyer(company, contact, email, phone, address) {
      const found = await one('SELECT id FROM buyers WHERE company_name = ?', [company]);
      if (found) return found.id;
      return (await q('INSERT INTO buyers (company_name, contact_name, email, phone, address) VALUES (?,?,?,?,?)',
        [company, contact, email, phone, address])).insertId;
    }
    const B = {
      north: await buyer('Northwind Apparel', 'Ayesha Rahman', 'orders@northwind.demo', '+8801700000001', 'Gulshan 2, Dhaka'),
      blue: await buyer('Bluewave Retail', 'Tanvir Hasan', 'sourcing@bluewave.demo', '+8801700000002', 'Agrabad, Chattogram'),
      green: await buyer('Evergreen Kids Wear', 'Nusrat Jahan', 'buying@evergreen.demo', '+8801700000003', 'Uttara Sector 7, Dhaka')
    };


    // ---------- Accounts ----------
    async function user(name, email, role, buyerId) {
      const found = await one('SELECT id FROM users WHERE email = ?', [email]);
      if (found) return;
      await q('INSERT INTO users (full_name, email, password_hash, role, buyer_id) VALUES (?,?,?,?,?)',
        [name, email, hash, role, buyerId || null]);
    }
    await user('Rahim Uddin', 'staff@demo.local', 'STAFF');
    await user('Karim Hossain', 'staff2@demo.local', 'STAFF');
    await user('Ayesha Rahman', 'buyer1@demo.local', 'BUYER', B.north);
    await user('Tanvir Hasan', 'buyer2@demo.local', 'BUYER', B.blue);
    await user('Nusrat Jahan', 'buyer3@demo.local', 'BUYER', B.green);


    // ---------- Products ----------
    async function product(code, name, category, price, description) {
      const found = await one('SELECT id FROM products WHERE product_code = ?', [code]);
      if (found) return found.id;
      return (await q('INSERT INTO products (product_code, name, category, unit_price, description) VALUES (?,?,?,?,?)',
        [code, name, category, price, description])).insertId;
    }
    const P = {
      tshirt: await product('TS-001', 'Basic Cotton T-Shirt', 'Tops', 3.20, '180 GSM single jersey, crew neck'),
      polo: await product('PL-002', 'Pique Polo Shirt', 'Tops', 5.75, '220 GSM pique, 2 buttons'),
      denim: await product('DN-003', 'Denim Trousers', 'Bottoms', 9.50, '12 oz denim, 5 pocket'),
      hoodie: await product('HD-004', 'Fleece Hoodie', 'Outerwear', 11.00, '300 GSM brushed fleece, zip front'),
      kids: await product('KD-005', 'Kids Printed T-Shirt', 'Kids', 2.40, 'Ages 3 to 10, front print')
    };
    const price = { [P.tshirt]: 3.20, [P.polo]: 5.75, [P.denim]: 9.50, [P.hoodie]: 11.00, [P.kids]: 2.40 };


    // ---------- Materials ----------
    async function material(code, name, unit, min) {
      const found = await one('SELECT id FROM materials WHERE material_code = ?', [code]);
      if (found) return found.id;
      return (await q('INSERT INTO materials (material_code, name, unit, minimum_stock) VALUES (?,?,?,?)',
        [code, name, unit, min])).insertId;
    }
    const MAT = {
      cotton: await material('FAB-CTN', 'Cotton Jersey Fabric', 'meters', 800),
      denim: await material('FAB-DNM', 'Denim Fabric 12oz', 'meters', 500),
      fleece: await material('FAB-FLC', 'Brushed Fleece Fabric', 'meters', 400),
      thread: await material('THR-PLY', 'Polyester Sewing Thread', 'cones', 100),
      buttons: await material('BTN-4H', '4-Hole Buttons', 'pieces', 2000),
      zip: await material('ZIP-MTL', 'Metal Zippers', 'pieces', 300),
      labels: await material('LBL-WOV', 'Woven Neck Labels', 'pieces', 1000)
    };


    // ---------- Capacity and calendar ----------
    const capCount = (await one('SELECT COUNT(*) AS n FROM production_capacity')).n;
    if (capCount === 0) {
      await q('INSERT INTO production_capacity (start_date, end_date, daily_capacity, weekly_off_days, notes, created_by) VALUES (?,?,?,?,?,?)',
        [addDays(t, -90), addDays(t, 60), 800, '5', '4 sewing lines, 1 shift', M]);
      await q('INSERT INTO production_capacity (start_date, end_date, daily_capacity, weekly_off_days, notes, created_by) VALUES (?,?,?,?,?,?)',
        [addDays(t, 61), addDays(t, 240), 1000, '5', '5th sewing line added', M]);
    }


    const nextYear = String(Number(year) + 1);
    const holidays = [
      [year + '-12-16', 'HOLIDAY', 'Victory Day'],
      [year + '-12-25', 'HOLIDAY', 'Christmas Day'],
      [nextYear + '-02-21', 'HOLIDAY', 'International Mother Language Day'],
      [nextYear + '-03-26', 'HOLIDAY', 'Independence Day']
    ];
    let extraFriday = addDays(t, 7);
    while (weekday(extraFriday) !== FRIDAY) extraFriday = addDays(extraFriday, 1);
    holidays.push([extraFriday, 'WORKING', 'Extra Friday shift for urgent orders']);
    for (const [d, type, desc] of holidays) {
      await q('INSERT INTO factory_calendar (calendar_date, day_type, description, created_by) VALUES (?,?,?,?) ' +
        'ON DUPLICATE KEY UPDATE description = description', [d, type, desc, M]);
    }


    // ---------- Orders ----------
    const FLOW = ['PENDING', 'CONFIRMED', 'IN_PRODUCTION', 'COMPLETED', 'DELIVERED'];
    async function order(seq, buyerId, orderDate, due, status, items, notes, cancelNote) {
      const number = 'SG-' + year + '-' + String(seq).padStart(4, '0');
      const id = (await q(
        'INSERT INTO orders (order_number, buyer_id, order_date, due_date, status, notes, created_by) VALUES (?,?,?,?,?,?,?)',
        [number, buyerId, orderDate, due, status, notes, M])).insertId;


      // Status history that matches the final status
      await q('INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?,?,?,?,?)',
        [id, null, 'PENDING', 'Order created', M]);
      if (status === 'CANCELLED') {
        await q('INSERT INTO order_status_history (order_id, old_status, new_status, changed_by) VALUES (?,?,?,?)', [id, 'PENDING', 'CONFIRMED', M]);
        await q('INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_by) VALUES (?,?,?,?,?)', [id, 'CONFIRMED', 'CANCELLED', cancelNote, M]);
      } else {
        const stop = FLOW.indexOf(status);
        for (let i = 1; i <= stop; i++) {
          await q('INSERT INTO order_status_history (order_id, old_status, new_status, changed_by) VALUES (?,?,?,?)',
            [id, FLOW[i - 1], FLOW[i], M]);
        }
      }


      const itemIds = [];
      for (const [productId, qty] of items) {
        itemIds.push((await q('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?,?,?,?)',
          [id, productId, qty, price[productId]])).insertId);
      }
      return itemIds;
    }


    // Spread a quantity over working days (no Fridays) between two dates.
    async function produce(itemId, total, from, to, perDay, who) {
      let left = total;
      for (let d = from; d <= to && left > 0; d = addDays(d, 1)) {
        if (weekday(d) === FRIDAY) continue;
        const qty = Math.min(left, perDay + ((d.charCodeAt(9) % 3) - 1) * 40);
        left -= qty;
        await q('INSERT INTO production_records (order_item_id, production_date, quantity_produced, notes, recorded_by) VALUES (?,?,?,?,?)',
          [itemId, d, qty, 'Line ' + (1 + (d.charCodeAt(9) % 4)), who || M]);
      }
    }


    const staff = (await one("SELECT id FROM users WHERE email = 'staff@demo.local'")).id;


    // 1. In production, on track
    const o1 = await order(1, B.north, addDays(t, -20), addDays(t, 14), 'IN_PRODUCTION',
      [[P.tshirt, 4000], [P.polo, 1500]], 'Repeat style from last season. Pack 12 per carton.');
    await produce(o1[0], 2400, addDays(t, -10), addDays(t, -1), 320, staff);
    await produce(o1[1], 450, addDays(t, -4), addDays(t, -1), 150, staff);


    // 2. In production, AT RISK (due soon, a lot remaining)
    const o2 = await order(2, B.blue, addDays(t, -15), addDays(t, 5), 'IN_PRODUCTION',
      [[P.denim, 5600]], 'Wash approval received late.');
    await produce(o2[0], 900, addDays(t, -4), addDays(t, -1), 300, staff);


    // 3. Confirmed, not started
    await order(3, B.green, addDays(t, -3), addDays(t, 35), 'CONFIRMED',
      [[P.hoodie, 1200], [P.kids, 800]], 'Fleece fabric booked with supplier.');


    // 4. Pending
    await order(4, B.blue, addDays(t, -1), addDays(t, 50), 'PENDING',
      [[P.tshirt, 2000], [P.denim, 800]], 'Waiting for size ratio from buyer.');


    // 5. Completed (ready to deliver)
    const o5 = await order(5, B.north, addDays(t, -30), addDays(t, 3), 'COMPLETED',
      [[P.polo, 1000]], 'Ready for shipment.');
    await produce(o5[0], 1000, addDays(t, -14), addDays(t, -2), 160, staff);


    // 6. Delivered
    const o6 = await order(6, B.green, addDays(t, -45), addDays(t, -15), 'DELIVERED',
      [[P.kids, 600]], 'Delivered to buyer warehouse.');
    await produce(o6[0], 600, addDays(t, -35), addDays(t, -25), 150, staff);


    // 7. Cancelled
    await order(7, B.north, addDays(t, -10), addDays(t, 20), 'CANCELLED',
      [[P.hoodie, 500]], null, 'Buyer withdrew the style');


    // 8. In production and OVERDUE
    const o8 = await order(8, B.green, addDays(t, -25), addDays(t, -3), 'IN_PRODUCTION',
      [[P.tshirt, 1500]], 'Delayed by power outage.');
    await produce(o8[0], 1100, addDays(t, -12), addDays(t, -1), 200, staff);


    // ---------- Inventory movements ----------
    const tx = (mat, type, qty, d, note, itemId) => q(
      'INSERT INTO inventory_transactions (material_id, transaction_type, quantity, transaction_date, order_item_id, notes, recorded_by) VALUES (?,?,?,?,?,?,?)',
      [mat, type, qty, d, itemId || null, note, M]);


    await tx(MAT.cotton, 'IN', 6000, addDays(t, -40), 'Opening stock, supplier: Square Textiles');
    await tx(MAT.cotton, 'OUT', 900, addDays(t, -34), 'Cutting', o6[0]);
    await tx(MAT.cotton, 'OUT', 1500, addDays(t, -14), 'Cutting', o5[0]);
    await tx(MAT.cotton, 'OUT', 1800, addDays(t, -10), 'Cutting', o1[0]);
    await tx(MAT.denim, 'IN', 2500, addDays(t, -20), 'Supplier: Envoy Textiles');
    await tx(MAT.denim, 'OUT', 2100, addDays(t, -5), 'Cutting', o2[0]);
    await tx(MAT.fleece, 'IN', 1500, addDays(t, -2), 'Booked for SG order 3');
    await tx(MAT.thread, 'IN', 300, addDays(t, -30), 'Opening stock');
    await tx(MAT.thread, 'OUT', 140, addDays(t, -12), 'Sewing lines 1 to 4');
    await tx(MAT.thread, 'OUT', 85, addDays(t, -3), 'Sewing lines 1 to 4');
    await tx(MAT.buttons, 'IN', 10000, addDays(t, -25), 'Opening stock');
    await tx(MAT.buttons, 'OUT', 2000, addDays(t, -14), 'Polo placket', o5[0]);
    await tx(MAT.zip, 'IN', 1500, addDays(t, -10), 'Supplier: YKK Bangladesh');
    await tx(MAT.zip, 'OUT', 200, addDays(t, -2), 'Sample hoodies');
    await tx(MAT.labels, 'IN', 3000, addDays(t, -40), 'Opening stock');
    await tx(MAT.labels, 'OUT', 3000, addDays(t, -9), 'All labels issued to sewing');
  });


  console.log('[demo] Demo data added: 3 buyers, 5 products, 8 orders, 7 materials, capacity and calendar.');
  console.log('[demo] Demo logins (password ' + demoPassword + '): staff@demo.local, staff2@demo.local, buyer1@demo.local, buyer2@demo.local, buyer3@demo.local');
  return true;
}


module.exports = { seedDemo };


// Run directly from the command line
if (require.main === module) {
  initDatabase()
    .then(seedDemo)
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => pool.end());
}