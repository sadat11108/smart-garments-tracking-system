/* Dashboard: summaries and reports from real database records. */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');
  let user;
  const filter = { from: ui.param('from') || '', to: ui.param('to') || '' };

  layout.init().then((u) => { user = u; render(); }).catch(layout.fail);

  function card(title, body, { id, action } = {}) {
    return h('section', { class: 'card', id: id || null, 'aria-labelledby': id ? id + '-title' : null },
      h('div', { class: 'card-head' }, h('h2', { id: id ? id + '-title' : null, text: title }), action || null),
      body);
  }

  function statCard(label, value, href, accent, hint) {
    return h('a', { class: 'stat accent-' + accent, href },
      h('div', { class: 'stat-label', text: label }),
      h('div', { class: 'stat-value', text: ui.fmtNum(value) }),
      hint ? h('div', { class: 'stat-hint', text: hint }) : null);
  }

  function filterBar() {
    const from = h('input', { class: 'input', type: 'date', id: 'f-from', value: filter.from });
    const to = h('input', { class: 'input', type: 'date', id: 'f-to', value: filter.to });
    const apply = h('button', { class: 'btn', type: 'submit', text: 'Apply' });
    const form = h('form', { class: 'page-actions', 'aria-label': 'Filter by order date' },
      h('div', { class: 'field' }, h('label', { for: 'f-from', class: 'small', text: 'Order date from' }), from),
      h('div', { class: 'field' }, h('label', { for: 'f-to', class: 'small', text: 'to' }), to),
      h('div', { class: 'field' }, h('span', { class: 'small', 'aria-hidden': 'true' }, ' '), apply),
      (filter.from || filter.to) ? h('div', { class: 'field' }, h('span', { class: 'small', 'aria-hidden': 'true' }, ' '),
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Clear', onclick: () => { filter.from = ''; filter.to = ''; updateUrl(); render(); } })) : null);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      filter.from = from.value; filter.to = to.value;
      updateUrl();
      render();
    });
    return form;
  }

  function updateUrl() {
    const p = new URLSearchParams();
    if (filter.from) p.set('from', filter.from);
    if (filter.to) p.set('to', filter.to);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  async function render() {
    ui.mount(content, ui.loadingState('Loading dashboard...'));
    let d;
    try {
      d = await api.get('/api/dashboard', { from: filter.from, to: filter.to });
    } catch (err) {
      ui.mount(content, ui.errorState(err, render));
      return;
    }

    const head = h('div', { class: 'page-head' },
      h('div', null,
        h('h2', { text: 'Welcome, ' + user.full_name.split(' ')[0] }),
        h('p', { class: 'muted', text: 'Factory overview for ' + ui.fmtDate(d.today) + (filter.from || filter.to ? ' (orders filtered by order date)' : '') })),
      filterBar());

    if (d.cards.total_orders === 0 && !filter.from && !filter.to) {
      ui.mount(content, head, h('div', { class: 'card' }, ui.emptyState(
        'No orders yet',
        'Once orders are created, this dashboard will show progress, delivery risk and stock warnings from your real data.',
        user.role === 'MANAGER'
          ? h('div', null,
            h('a', { class: 'btn btn-primary', href: '/orders.html?new=1' }, ui.icon('plus'), 'Create the first order'), ' ',
            h('a', { class: 'btn', href: '/setup.html', text: 'Add buyers and products' }))
          : null)),
      lowStockCard(d));
      return;
    }

    const c = d.cards;
    const stats = h('div', { class: 'stats' },
      statCard('Total Orders', c.total_orders, '/orders.html', 'info'),
      statCard('Pending Orders', c.pending_orders, '/orders.html?status=PENDING', 'secondary', 'Waiting for confirmation'),
      statCard('In Production', c.in_production, '/orders.html?status=IN_PRODUCTION', 'warning'),
      statCard('Completed', c.completed_orders, '/orders.html?status=COMPLETED', 'success', 'Ready for delivery'),
      statCard('Delayed or At Risk', c.delayed_or_at_risk, '#risk', 'danger', c.overdue ? c.overdue + ' overdue' : 'Based on capacity plan'));

    ui.mount(content,
      head,
      stats,
      h('div', { class: 'grid grid-sidebar' },
        h('div', { class: 'stack' }, recentCard(d), productionCard(d), reportCard(d)),
        h('div', { class: 'stack' }, statusCard(d), riskCard(d), upcomingCard(d), lowStockCard(d))));
  }

  function recentCard(d) {
    if (!d.recent_orders.length) return card('Recent Orders', ui.emptyState('No orders in this period', null));
    const rows = d.recent_orders.map((o) => h('tr', null,
      h('td', { 'data-label': 'Order' }, h('a', { class: 'row-link', href: '/order-details.html?id=' + o.id, text: o.order_number })),
      h('td', { 'data-label': 'Buyer', text: o.buyer_name }),
      h('td', { 'data-label': 'Due', class: 'nowrap', text: ui.fmtDate(o.due_date) }),
      h('td', { 'data-label': 'Quantity', class: 'num', text: ui.fmtNum(o.total_quantity) }),
      h('td', { 'data-label': 'Status' }, ui.statusBadge(o.status))));
    return card('Recent Orders', h('div', { class: 'table-wrap' },
      h('table', { class: 'table responsive' },
        h('thead', null, h('tr', null, ['Order', 'Buyer', 'Due Date', 'Quantity', 'Status'].map((t, i) => h('th', { scope: 'col', class: i === 3 ? 'num' : null, text: t })))),
        h('tbody', null, rows))),
    { action: h('a', { class: 'btn btn-sm', href: '/orders.html', text: 'All orders' }) });
  }

  function productionCard(d) {
    const list = d.production_summary;
    if (!list.length) return card('Production Progress', ui.emptyState('Nothing in production', 'Confirmed orders will appear here.'));
    const rows = list.map((o) => h('tr', null,
      h('td', { 'data-label': 'Order' }, h('a', { class: 'row-link', href: '/production.html?order=' + o.id, text: o.order_number }),
        h('div', { class: 'xsmall muted', text: o.buyer_name })),
      h('td', { 'data-label': 'Produced', class: 'num nowrap', text: ui.fmtNum(o.total_produced) + ' / ' + ui.fmtNum(o.total_quantity) }),
      h('td', { 'data-label': 'Remaining', class: 'num', text: ui.fmtNum(o.total_remaining) }),
      h('td', { 'data-label': 'Progress' }, ui.progressBar(o.progress, { label: 'Progress of ' + o.order_number }))));
    return card('Production Progress', h('div', { class: 'table-wrap' },
      h('table', { class: 'table responsive' },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', text: 'Order' }), h('th', { scope: 'col', class: 'num', text: 'Produced' }),
          h('th', { scope: 'col', class: 'num', text: 'Remaining' }), h('th', { scope: 'col', text: 'Progress' }))),
        h('tbody', null, rows))),
    { action: h('a', { class: 'btn btn-sm', href: '/production.html', text: 'Record production' }) });
  }

  function statusCard(d) {
    const total = Object.values(d.status_counts).reduce((a, b) => a + b, 0) || 1;
    const rows = Object.keys(ui.STATUS_LABELS).map((s) => {
      const n = d.status_counts[s] || 0;
      const fill = h('div', { class: 'progress-fill' });
      fill.style.width = Math.round((n / total) * 100) + '%';
      return h('a', { class: 'status-row', href: '/orders.html?status=' + s, style: { textDecoration: 'none', color: 'inherit' } },
        ui.statusBadge(s),
        h('div', { class: 'progress-track', 'aria-hidden': 'true' }, fill),
        h('span', { class: 'strong text-right', text: String(n) }));
    });
    return card('Order Status Overview', h('div', { class: 'card-body status-bars' }, rows));
  }

  function riskCard(d) {
    const body = d.risk_orders.length
      ? h('ul', { class: 'list' }, d.risk_orders.map((r) => h('li', null,
        h('div', { class: 'list-main' },
          h('a', { class: 'list-title row-link', href: '/capacity-planner.html?order=' + r.id, text: r.order_number + ' · ' + r.buyer_name }),
          h('span', { class: 'list-sub', text: r.reason })),
        ui.badge(r.result === 'OVERDUE' ? 'Overdue' : 'At risk', r.result === 'OVERDUE' ? 'danger' : 'low'))))
      : h('div', { class: 'card-body' }, ui.alertBox('All active orders can be completed by their due dates under current capacity settings.', 'success'));
    return card('Delivery Risk', body, { id: 'risk', action: h('a', { class: 'btn btn-sm', href: '/capacity-planner.html', text: 'Planner' }) });
  }

  function upcomingCard(d) {
    const body = d.upcoming_deliveries.length
      ? h('ul', { class: 'list' }, d.upcoming_deliveries.map((o) => h('li', null,
        h('div', { class: 'list-main' },
          h('a', { class: 'list-title row-link', href: '/order-details.html?id=' + o.id, text: o.order_number }),
          h('span', { class: 'list-sub', text: o.buyer_name + ' · due ' + ui.fmtDate(o.due_date) })),
        ui.statusBadge(o.status))))
      : ui.emptyState('No deliveries due in the next 14 days', null);
    return card('Upcoming Delivery Dates', body);
  }

  function lowStockCard(d) {
    const body = d.low_stock.length
      ? h('ul', { class: 'list' }, d.low_stock.map((m) => h('li', null,
        h('div', { class: 'list-main' },
          h('a', { class: 'list-title row-link', href: '/inventory.html?material=' + m.id, text: m.name }),
          h('span', { class: 'list-sub', text: 'Stock ' + ui.fmtQty(m.current_stock, m.unit) + ' · minimum ' + ui.fmtQty(m.minimum_stock, m.unit) })),
        ui.stockBadge(m.stock_status))))
      : h('div', { class: 'card-body' }, ui.alertBox('No materials are at or below their minimum stock.', 'success'));
    return card('Low-Stock Materials', body, { action: h('a', { class: 'btn btn-sm', href: '/inventory.html', text: 'Inventory' }) });
  }

  function reportCard(d) {
    const trend = d.reports.production_trend;
    const max = Math.max(1, ...trend.map((t) => t.quantity));
    const total = trend.reduce((s, t) => s + t.quantity, 0);
    const bars = h('div', { class: 'bars', role: 'img', 'aria-label': 'Daily production for the last 14 days, total ' + ui.fmtNum(total) + ' pieces' },
      trend.map((t) => {
        const fill = h('div', { class: 'bar-fill' + (t.quantity ? '' : ' zero'), title: ui.fmtDate(t.date) + ': ' + ui.fmtNum(t.quantity) + ' pcs' });
        fill.style.height = Math.max(2, Math.round((t.quantity / max) * 120)) + 'px';
        const [, m, dd] = t.date.split('-');
        return h('div', { class: 'bar' },
          h('span', { class: 'bar-value', text: t.quantity ? ui.fmtNum(t.quantity) : '' }),
          fill,
          h('span', { class: 'bar-label', text: dd + '/' + m }));
      }));
    const m = d.reports.month;
    const table = h('table', { class: 'visually-hidden' },
      h('caption', { text: 'Daily production, last 14 days' }),
      h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Date' }), h('th', { scope: 'col', text: 'Pieces' }))),
      h('tbody', null, trend.map((t) => h('tr', null, h('td', { text: ui.fmtDate(t.date) }), h('td', { text: String(t.quantity) })))));
    return card('Reports', h('div', { class: 'card-body' },
      h('div', { class: 'metric-grid' },
        metric('Produced this month', ui.fmtNum(m.produced_quantity) + ' pcs', 'Since ' + ui.fmtDate(m.start)),
        metric('Orders received this month', ui.fmtNum(m.orders_received)),
        metric('Orders delivered this month', ui.fmtNum(m.orders_delivered)),
        metric('Produced, last 14 days', ui.fmtNum(total) + ' pcs')),
      h('h3', { class: 'small', style: { marginTop: '20px' }, text: 'Daily production output (last 14 days)' }),
      bars, table));
  }

  function metric(label, value, note) {
    return h('div', { class: 'metric' },
      h('div', { class: 'metric-label', text: label }),
      h('div', { class: 'metric-value', text: value }),
      note ? h('div', { class: 'metric-note', text: note }) : null);
  }
})();
