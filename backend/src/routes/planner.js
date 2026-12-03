'use strict';
const express = require('express');
const { asyncHandler } = require('../middleware/errors');
const v = require('../utils/validate');
const { planOrder } = require('../services/planner');

const router = express.Router();

// POST /api/planner/plan  { order_id, order_item_id?, start_date?, daily_capacity?, consider_other_orders? }
router.post('/plan', asyncHandler(async (req, res) => {
  const orderId = v.int(req.body.order_id, 'Order', { required: true, min: 1 });
  const orderItemId = v.int(req.body.order_item_id, 'Order item', { min: 1 });
  const startDate = v.date(req.body.start_date, 'Planning start date');
  const dailyCapacity = v.int(req.body.daily_capacity, 'Daily capacity', { min: 1, max: 1000000 });
  const considerOtherOrders = v.bool(req.body.consider_other_orders);

  const plan = await planOrder({ orderId, orderItemId, startDate, dailyCapacity, considerOtherOrders });
  if (!plan) throw v.notFound('Order not found');
  if (plan.error) throw v.bad(plan.error);
  res.json({ plan });
}));

module.exports = router;
