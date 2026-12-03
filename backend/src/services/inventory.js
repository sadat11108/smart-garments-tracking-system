'use strict';
// Stock is always calculated from transaction history: SUM(IN) - SUM(OUT).

const STOCK_SQL = `
  SELECT m.*,
         COALESCE(SUM(CASE WHEN t.transaction_type = 'IN'  THEN t.quantity ELSE 0 END), 0) AS total_in,
         COALESCE(SUM(CASE WHEN t.transaction_type = 'OUT' THEN t.quantity ELSE 0 END), 0) AS total_out,
         MAX(t.transaction_date) AS last_movement_date
    FROM materials m
    LEFT JOIN inventory_transactions t ON t.material_id = m.id`;

function withStock(row) {
  const total_in = Number(row.total_in);
  const total_out = Number(row.total_out);
  const current_stock = Math.round((total_in - total_out) * 100) / 100;
  const minimum = Number(row.minimum_stock);
  let stock_status = 'OK';
  if (current_stock <= 0) stock_status = 'OUT_OF_STOCK';
  else if (current_stock <= minimum) stock_status = 'LOW';
  return { ...row, total_in, total_out, current_stock, is_low_stock: current_stock <= minimum, stock_status };
}

module.exports = { STOCK_SQL, withStock };
