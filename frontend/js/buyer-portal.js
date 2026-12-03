/* Buyer Portal: a buyer sees only their own orders (enforced by the backend). */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');
  let user;

  layout.init().then((u) => { user = u; route(); }).catch(layout.fail);
  window.addEventListener('popstate', route);

  function route() {
    const id = ui.param('order');
    if (id) showOrder(Number(id)); else showList();
  }

  function go(url) { history.pushState(null, '', url); route(); window.scrollTo(0, 0); }

  async function showList() {
    ui.mount(content, ui.loadingState('Loading your orders...'));
    let summary, orders;
    try {
      [summary, { orders }] = await Promise.all([api.get('/api/buyer/summary'), api.get('/api/buyer/orders')]);
    } catch (err) { ui.mount(content, ui.errorState(err, showList)); return; }

    const stat = (label, value, accent) => h('div', { class: 'stat accent-' + accent },
      h('div', { class: 'stat-label', text: label }), h('div', { class: 'stat-value', text: ui.fmtNum(value) }));

    const upcoming = summary.upcoming_deliveries.length
      ? h('ul', { class: 'list' }, summary.upcoming_deliveries.map((o) => h('li', null,
        h('div', { class: 'list-main' },
          h('a', { class: 'list-title row-link', href: '?order=' + o.id, text: o.order_number, onclick: (e) => { e.preventDefault(); go('?order=' + o.id); } }),
          h('span', { class: 'list-sub', text: 'Expected delivery ' + ui.fmtDate(o.due_date) })),
        ui.statusBadge(o.status))))
      : ui.emptyState('No upcoming deliveries', null);

    const table = orders.length
      ? h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', null, h('tr', null, ['Order Number', 'Order Date', 'Due Date', 'Products', 'Total Qty', 'Progress', 'Status', ''].map((t) =>
          h('th', { scope: 'col', class: t === 'Total Qty' ? 'num' : null, text: t })))),
        h('tbody', null, orders.map((o) => h('tr', null,
          h('td', { 'data-label': 'Order' }, h('a', { class: 'row-link', href: '?order=' + o.id, text: o.order_number, onclick: (e) => { e.preventDefault(); go('?order=' + o.id); } })),
          h('td', { 'data-label': 'Order date', class: 'nowrap', text: ui.fmtDate(o.order_date) }),
          h('td', { 'data-label': 'Due date', class: 'nowrap', text: ui.fmtDate(o.due_date) }),
          h('td', { 'data-label': 'Products', text: o.product_summary || '' }),
          h('td', { 'data-label': 'Total qty', class: 'num', text: ui.fmtNum(o.total_quantity) }),
          h('td', { 'data-label': 'Progress' }, ui.progressBar(o.progress, { label: 'Progress of ' + o.order_number })),
          h('td', { 'data-label': 'Status' }, ui.statusBadge(o.status)),
          h('td', { class: 'actions' }, h('a', { class: 'btn btn-sm', href: '?order=' + o.id, 'aria-label': 'View details of ' + o.order_number, text: 'View details', onclick: (e) => { e.preventDefault(); go('?order=' + o.id); } })))))))
      : ui.emptyState('No orders yet', 'Orders placed with the factory will appear here.');

    ui.mount(content,
      h('div', { class: 'page-head' }, h('div', null,
        h('h2', { text: 'Welcome, ' + user.full_name.split(' ')[0] }),
        h('p', { class: 'muted', text: (summary.buyer_name || '') + ' · track production progress and expected delivery for your orders.' }))),
      h('div', { class: 'stats' },
        stat('Total orders', summary.total_orders, 'info'),
        stat('Active orders', summary.active_orders, 'warning'),
        stat('Completed or delivered', summary.completed_orders, 'success')),
      h('div', { class: 'grid grid-sidebar' },
        h('section', { class: 'card', 'aria-labelledby': 'my-orders' }, h('div', { class: 'card-head' }, h('h2', { id: 'my-orders', text: 'My Orders' })), table),
        h('section', { class: 'card', 'aria-labelledby': 'upc' }, h('div', { class: 'card-head' }, h('h2', { id: 'upc', text: 'Upcoming deliveries' })), upcoming)));
  }

  async function showOrder(id) {
    ui.mount(content, ui.loadingState('Loading order...'));
    let o;
    try { o = (await api.get('/api/buyer/orders/' + id)).order; }
    catch (err) {
      ui.mount(content, ui.errorState(err), h('p', { class: 'state' }, h('a', { href: '/buyer-portal.html', text: 'Back to my orders', onclick: (e) => { e.preventDefault(); go('/buyer-portal.html'); } })));
      return;
    }
    const dd = (label, value) => h('div', null, h('dt', { text: label }), h('dd', { text: value }));
    let delivery;
    if (o.status === 'DELIVERED') delivery = 'Delivered on ' + ui.fmtDateTime(o.delivered_at);
    else if (o.status === 'CANCELLED') delivery = 'Order cancelled';
    else delivery = ui.fmtDate(o.expected_delivery_date);

    ui.mount(content,
      h('div', { class: 'page-head' }, h('div', null,
        h('p', { class: 'small' }, h('a', { href: '/buyer-portal.html', text: 'My Orders', onclick: (e) => { e.preventDefault(); go('/buyer-portal.html'); } }), ' / ', o.order_number),
        h('h2', null, o.order_number, ' ', ui.statusBadge(o.status)))),
      h('div', { class: 'grid grid-sidebar' },
        h('div', { class: 'stack' },
          h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', { text: 'Order summary' })),
            h('div', { class: 'card-body' },
              h('dl', { class: 'details' },
                dd('Order date', ui.fmtDate(o.order_date)),
                dd('Due date', ui.fmtDate(o.due_date)),
                dd('Expected delivery', delivery),
                dd('Total quantity', ui.fmtNum(o.total_quantity) + ' pcs'),
                dd('Produced', ui.fmtNum(o.total_produced) + ' pcs'),
                dd('Remaining', ui.fmtNum(o.total_remaining) + ' pcs')),
              h('div', { style: { marginTop: '16px' } }, h('div', { class: 'small strong', text: 'Production progress' }), ui.progressBar(o.progress, { large: true, label: 'Production progress' })))),
          h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', { text: 'Products' })),
            h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
              h('thead', null, h('tr', null, ['Product', 'Quantity', 'Produced', 'Remaining', 'Progress'].map((t, i) => h('th', { scope: 'col', class: i >= 1 && i <= 3 ? 'num' : null, text: t })))),
              h('tbody', null, o.items.map((i) => h('tr', null,
                h('td', { 'data-label': 'Product' }, h('span', { class: 'strong', text: i.product_name }), h('div', { class: 'xsmall muted', text: i.product_code })),
                h('td', { 'data-label': 'Quantity', class: 'num', text: ui.fmtNum(i.quantity) }),
                h('td', { 'data-label': 'Produced', class: 'num', text: ui.fmtNum(i.produced) }),
                h('td', { 'data-label': 'Remaining', class: 'num', text: ui.fmtNum(i.remaining) }),
                h('td', { 'data-label': 'Progress' }, ui.progressBar(i.progress, { label: 'Progress of ' + i.product_name }))))))))),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', { text: 'Status updates' })),
          h('div', { class: 'card-body' }, o.timeline.length
            ? h('ol', { class: 'timeline' }, o.timeline.map((t) => h('li', null, h('strong', { text: ui.STATUS_LABELS[t.status] || t.status }), h('div', { class: 'xsmall muted', text: ui.fmtDateTime(t.date) }))))
            : h('p', { class: 'muted', text: 'No updates yet.' })))));
  }
})();
