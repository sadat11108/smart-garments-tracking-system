'use strict';
// Date helpers that work on 'YYYY-MM-DD' strings in UTC so the calendar
// date never changes because of server timezone.

const APP_TZ = process.env.APP_TIMEZONE || 'Asia/Dhaka';

// Today's date in the factory's timezone.
function today() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  return parts; // en-CA gives YYYY-MM-DD
}

function toUTC(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(dt) {
  return dt.toISOString().slice(0, 10);
}

function addDays(s, n) {
  const dt = toUTC(s);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUTC(dt);
}

function weekday(s) {
  return toUTC(s).getUTCDay(); // 0 = Sunday
}

function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

module.exports = { APP_TZ, today, addDays, weekday, diffDays };
