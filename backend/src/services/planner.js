'use strict';
// Capacity & Delivery Planner.
// A transparent, rule-based planning estimate (not an AI prediction).
//
//   Remaining Quantity    = Ordered Quantity - Total Produced
//   Required Days         = CEILING(Remaining Quantity / Daily Capacity)
//   Required Daily Output = CEILING(Remaining Quantity / Remaining Working Days)
//
// Working days exclude weekly off days and HOLIDAY dates in the factory calendar.
// A WORKING calendar entry opens a day that would normally be a weekly off.
const { pool } = require('../config/db');
const { today, addDays, weekday } = require('../utils/dates');
const { getOrder, ACTIVE_STATUSES } = require('./orders');

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MAX_SIM_DAYS = 1000;

function defaultCapacity() {
  const n = Number(process.env.DEFAULT_DAILY_CAPACITY || 500);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 500;
}
function defaultWeeklyOff() {
  return parseOffDays(process.env.DEFAULT_WEEKLY_OFF_DAYS === undefined ? '5' : process.env.DEFAULT_WEEKLY_OFF_DAYS);
}
function parseOffDays(s) {
  return String(s || '').split(',').map((x) => x.trim()).filter((x) => x !== '')
    .map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
}

// Load all capacity periods and calendar exceptions (small tables).
async function loadContext(db = pool) {
  const [periods] = await db.query(
    'SELECT id, start_date, end_date, daily_capacity, weekly_off_days FROM production_capacity ORDER BY start_date, id'
  );
  const [exceptions] = await db.query('SELECT calendar_date, day_type, description FROM factory_calendar');
  return {
    periods: periods.map((p) => ({ ...p, off: parseOffDays(p.weekly_off_days) })),
    exceptions: new Map(exceptions.map((e) => [e.calendar_date, e])),
    defaultCapacity: defaultCapacity(),
    defaultOff: defaultWeeklyOff()
  };
}

// Which capacity rule applies on a date (latest-starting period wins if they overlap).
function periodFor(ctx, d) {
  let found = null;
  for (const p of ctx.periods) {
    if (p.start_date <= d && p.end_date >= d) found = p;
  }
  return found;
}

function dayInfo(ctx, d) {
  const p = periodFor(ctx, d);
  const capacity = p ? p.daily_capacity : ctx.defaultCapacity;
  const off = p ? p.off : ctx.defaultOff;
  const ex = ctx.exceptions.get(d);
  if (ex && ex.day_type === 'HOLIDAY') return { working: false, capacity: 0, kind: 'holiday', label: ex.description };
  if (ex && ex.day_type === 'WORKING') return { working: true, capacity, kind: 'special_working', label: ex.description };
  if (off.includes(weekday(d))) return { working: false, capacity: 0, kind: 'weekly_off' };
  return { working: true, capacity, kind: 'working' };
}

// Remaining quantity of other active orders that are due on or before this order.
async function earlierCommitments(order, db = pool) {
  const [rows] = await db.query(
    `SELECT o.id, o.order_number, o.due_date,
            SUM(GREATEST(oi.quantity - COALESCE(ip.produced, 0), 0)) AS remaining
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN (SELECT order_item_id, SUM(quantity_produced) AS produced
                    FROM production_records GROUP BY order_item_id) ip ON ip.order_item_id = oi.id
      WHERE o.status IN (?) AND o.id <> ? AND o.due_date <= ?
      GROUP BY o.id
      HAVING remaining > 0
      ORDER BY o.due_date`,
    [ACTIVE_STATUSES, order.id, order.due_date]
  );
  return rows.map((r) => ({ ...r, remaining: Number(r.remaining) }));
}

/**
 * Build a plan for one order (or one order item).
 * opts: { orderId, orderItemId, startDate, dailyCapacity, considerOtherOrders, ctx }
 */
async function planOrder(opts) {
  const ctx = opts.ctx || await loadContext();
  const order = opts.order || await getOrder(opts.orderId);
  if (!order) return null;

  let scopeLabel = 'Whole order';
  let ordered = order.total_quantity;
  let produced = order.total_produced;
  if (opts.orderItemId) {
    const item = order.items.find((i) => i.id === opts.orderItemId);
    if (!item) return { error: 'Order item does not belong to this order' };
    scopeLabel = `${item.product_name} (${item.product_code})`;
    ordered = item.quantity;
    produced = Math.min(item.produced, item.quantity);
  }
  const remaining = Math.max(ordered - produced, 0);

  const start = opts.startDate || today();
  const due = order.due_date;

  // Other orders due earlier compete for the same capacity (optional).
  let earlier = [];
  let earlierQty = 0;
  if (opts.considerOtherOrders) {
    earlier = await earlierCommitments(order);
    earlierQty = earlier.reduce((s, e) => s + e.remaining, 0);
  }
  const workload = remaining + earlierQty;

  // Count working days from start to due date (both inclusive).
  const breakdown = { calendar_days: 0, working_days: 0, weekly_off_days: 0, holidays: 0, special_working_days: 0, capacity_until_due: 0 };
  const holidaysInWindow = [];
  if (start <= due) {
    for (let d = start; d <= due; d = addDays(d, 1)) {
      breakdown.calendar_days++;
      const info = dayInfo(ctx, d);
      if (info.working) {
        breakdown.working_days++;
        breakdown.capacity_until_due += opts.dailyCapacity || info.capacity;
        if (info.kind === 'special_working') breakdown.special_working_days++;
      } else if (info.kind === 'holiday') {
        breakdown.holidays++;
        holidaysInWindow.push({ date: d, description: info.label || 'Holiday' });
      } else {
        breakdown.weekly_off_days++;
      }
    }
  }

  // Capacity used in the formula: user override, otherwise the rule on the first working day.
  let firstWorking = start;
  for (let i = 0; i < 60 && !dayInfo(ctx, firstWorking).working; i++) firstWorking = addDays(firstWorking, 1);
  const capacity = opts.dailyCapacity || dayInfo(ctx, firstWorking).capacity || ctx.defaultCapacity;
  const capacitySource = opts.dailyCapacity
    ? 'entered for this plan'
    : (periodFor(ctx, firstWorking) ? 'from the configured capacity period' : 'factory default (no capacity period configured)');

  const requiredDays = workload > 0 ? Math.ceil(workload / capacity) : 0;
  const availableDays = breakdown.working_days;
  const requiredDailyOutput = workload > 0 && availableDays > 0 ? Math.ceil(workload / availableDays) : (workload > 0 ? null : 0);

  // Day-by-day simulation to estimate the completion date.
  let estimatedCompletion = null;
  if (workload === 0) {
    estimatedCompletion = start;
  } else {
    let left = workload;
    let d = start;
    for (let i = 0; i < MAX_SIM_DAYS; i++, d = addDays(d, 1)) {
      const info = dayInfo(ctx, d);
      if (!info.working) continue;
      left -= opts.dailyCapacity || info.capacity;
      if (left <= 0) { estimatedCompletion = d; break; }
    }
  }

  // Decide the result and explain it.
  const reasons = [];
  let result;
  const remainingText = `${remaining.toLocaleString('en-US')} pcs remaining`;

  if (remaining === 0) {
    result = 'COMPLETE';
    reasons.push('All ordered quantity has already been produced.');
  } else if (due < start) {
    result = 'OVERDUE';
    reasons.push(`The due date (${due}) is before the planning start date (${start}), with ${remainingText}.`);
  } else if (availableDays === 0) {
    result = 'AT_RISK';
    reasons.push('There are no working days between the planning start date and the due date.');
  } else {
    const fitsByFormula = requiredDays <= availableDays;
    const fitsBySimulation = estimatedCompletion !== null && estimatedCompletion <= due;
    result = fitsByFormula && fitsBySimulation ? 'FEASIBLE' : 'AT_RISK';

    reasons.push(`${remainingText}${earlierQty ? ` plus ${earlierQty.toLocaleString('en-US')} pcs from ${earlier.length} earlier-due order(s)` : ''}.`);
    reasons.push(`At ${capacity.toLocaleString('en-US')} pcs/day this needs ${requiredDays} working day(s); ${availableDays} working day(s) are available until ${due}.`);
    if (result === 'FEASIBLE') {
      const slack = availableDays - requiredDays;
      reasons.push(`There ${slack === 1 ? 'is' : 'are'} ${slack} spare working day(s).`);
      const utilisation = requiredDailyOutput / capacity;
      if (utilisation >= 0.9) {
        reasons.push(`The plan is tight: it needs ${requiredDailyOutput} pcs/day, which is ${Math.round(utilisation * 100)}% of capacity. Any disruption could cause a delay.`);
      }
    } else {
      const shortfall = Math.max(workload - breakdown.capacity_until_due, 0);
      if (shortfall > 0) reasons.push(`Capacity until the due date is about ${breakdown.capacity_until_due.toLocaleString('en-US')} pcs, a shortfall of ${shortfall.toLocaleString('en-US')} pcs.`);
      reasons.push(`To finish on time the factory would need ${requiredDailyOutput} pcs per working day, above the capacity of ${capacity}.`);
      if (estimatedCompletion) reasons.push(`At current capacity the estimated completion date is ${estimatedCompletion}.`);
    }
  }
  if (breakdown.holidays) reasons.push(`${breakdown.holidays} holiday(s) in the planning window were excluded.`);

  return {
    order_id: order.id,
    order_number: order.order_number,
    buyer_name: order.buyer_name,
    order_status: order.status,
    scope: scopeLabel,
    order_item_id: opts.orderItemId || null,
    inputs: {
      planning_start_date: start,
      due_date: due,
      daily_capacity: capacity,
      daily_capacity_source: capacitySource,
      consider_other_orders: !!opts.considerOtherOrders
    },
    ordered_quantity: ordered,
    produced_quantity: produced,
    remaining_quantity: remaining,
    earlier_orders: earlier,
    earlier_orders_quantity: earlierQty,
    workload_quantity: workload,
    available_working_days: availableDays,
    required_days: requiredDays,
    required_daily_output: requiredDailyOutput,
    estimated_completion_date: estimatedCompletion,
    calendar: { ...breakdown, holidays_in_window: holidaysInWindow },
    result,
    reasons,
    assumptions: [
      'Planning start date and due date are both counted as working days if they are working days.',
      opts.considerOtherOrders
        ? 'Active orders due on or before this order are produced first and use capacity before this order.'
        : 'The full daily capacity is assumed to be available for this order.',
      'Weekly off days and holidays come from the capacity settings and factory calendar.',
      'Material availability is not included because material requirements per product are not recorded.',
      'This is a planning estimate under the configured assumptions, not a guarantee.'
    ],
    weekly_off_names: (periodFor(ctx, firstWorking) ? periodFor(ctx, firstWorking).off : ctx.defaultOff).map((n) => DAY_NAMES[n])
  };
}

module.exports = { planOrder, loadContext, dayInfo, parseOffDays, DAY_NAMES };
