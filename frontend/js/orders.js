/* Orders list: search, filters, create, edit and cancel. */
(function () {
  'use strict';
  const { api, layout, orderForm } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');

  let user;
  let buyers = [];
  const state = {
    q: ui.param('q') || '',
    status: ui.param('status') || '',
    buyer_id: ui.param('buyer_id') || '',
    from: ui.param('from') || '',
    to: ui.param('to') || '',
    overdue: ui.param('overdue') === '1' ? '1' : ''
  };
  let tableHost;
  let searchTimer;

  layout.init().then(async (u) => {
    user = u;
    try { buyers = (await api.get('/api/buyers')).buyers; } catch (_) { buyers = []; }
    renderShell();
    loadOrders();
    if (ui.param('new') === '1' && user.role === 'MANAGER') createOrder();
  }).catch(layout.fail);

  function createOrder() {
    orderForm.open({ onSaved: (id) => { location.href = '/order-details.html?id=' + id; } });
  }

  function renderShell() {
    const search = h('input', { class: 'input', type: 'search', id: 'q', value: state.q, placeholder: 'Order number or buyer', autocomplete: 'off' });
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { state.q = search.value.trim(); loadOrders(); }, 300);
    });
    const status = h('select', { class: 'select', id: 'status' },
      h('option', { value: '', text: 'All statuses' }),
      Object.keys(ui.STATUS_LABELS).map((s) => h('option', { value: s, selected: s === state.status, text: ui.STATUS_LABELS[s] })));
    status.addEventListener('change', () => { state.status = status.value; loadOrders(); });

    const buyer = h('select', { class: 'select', id: 'buyer' },
      h('option', { value: '', text: 'All buyers' }),
      buyers.map((b) => h('option', { value: String(b.id), selected: String(b.id) === state.buyer_id, text: b.company_name })));
    buyer.addEventListener('change', () => { state.buyer_id = buyer.value; loadOrders(); });

    const from = h('input', { class: 'input', type: 'date', id: 'from', value: state.from });
    const to = h('input', { class: 'input', type: 'date', id: 'to', value: state.to });
    from.addEventListener('change', () => { state.from = from.value; loadOrders(); });
    to.addEventListener('change', () => { state.to = to.value; loadOrders(); });

    const overdue = h('input', { type: 'checkbox', id: 'overdue', checked: state.overdue === '1' });
    overdue.addEventListener('change', () => { state.overdue = overdue.checked ? '1' : ''; loadOrders(); });

    tableHost = h('div', { 'aria-live': 'polite' });

    ui.mount(content,
      h('div', { class: 'page-head' },
        h('div', null, h('p', { class: 'muted', text: 'Create and manage customer orders. Orders with production or inventory history are cancelled, not deleted.' })),
        h('div', { class: 'page-actions' },
          user.role === 'MANAGER' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: createOrder }, ui.icon('plus'), 'Create Order') : null)),
      h('section', { class: 'card', 'aria-label': 'Orders' },
        h('div', { class: 'toolbar', role: 'search' },
          h('div', { class: 'field grow' }, h('label', { for: 'q', class: 'small', text: 'Search' }), search),
          h('div', { class: 'field' }, h('label', { for: 'status', class: 'small', text: 'Status' }), status),
          h('div', { class: 'field' }, h('label', { for: 'buyer', class: 'small', text: 'Buyer' }), buyer),
          h('div', { class: 'field' }, h('label', { for: 'from', class: 'small', text: 'Order date from' }), from),
          h('div', { class: 'field' }, h('label', { for: 'to', class: 'small', text: 'Order date to' }), to),
          h('label', { class: 'check', for: 'overdue' }, overdue, 'Overdue only')),
        tableHost));
  }

  function syncUrl() {
    const p = new URLSearchParams();
    Object.keys(state).forEach((k) => { if (state[k]) p.set(k, state[k]); });
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  async function loadOrders() {
    syncUrl();
    ui.mount(tableHost, ui.loadingState('Loading orders...'));
    try {
      const { orders } = await api.get('/api/orders', state);
      renderTable(orders);
    } catch (err) {
      ui.mount(tableHost, ui.errorState(err, loadOrders));
    }
  }

  function renderTable(orders) {
    const filtered = Object.keys(state).some((k) => state[k]);
    if (!orders.length) {
      ui.mount(tableHost, ui.emptyState(
        filtered ? 'No orders match these filters' : 'No orders yet',
        filtered ? 'Try clearing a filter or searching for something else.' : 'Create the first order to start tracking production.',
        !filtered && user.role === 'MANAGER' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: createOrder }, ui.icon('plus'), 'Create Order') : null));
      return;
    }
    const head = ['Order Number', 'Buyer', 'Order Date', 'Due Date', 'Products', 'Total Qty', 'Progress', 'Status', 'Actions'];
    const rows = orders.map((o) => {
      const actions = [h('a', { class: 'btn btn-sm', href: '/order-details.html?id=' + o.id, 'aria-label': 'View ' + o.order_number, text: 'View' })];
      if (user.role === 'MANAGER' && !['DELIVERED', 'CANCELLED'].includes(o.status)) {
        actions.push(h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Edit ' + o.order_number, text: 'Edit', onclick: () => editOrder(o.id) }));
      }
      if (user.role === 'MANAGER' && ['PENDING', 'CONFIRMED', 'IN_PRODUCTION'].includes(o.status)) {
        actions.push(h('button', { class: 'btn btn-sm btn-danger', type: 'button', 'aria-label': 'Cancel ' + o.order_number, text: 'Cancel', onclick: () => cancelOrder(o) }));
      }
      return h('tr', null,
        h('td', { 'data-label': 'Order' }, h('a', { class: 'row-link', href: '/order-details.html?id=' + o.id, text: o.order_number })),
        h('td', { 'data-label': 'Buyer', text: o.buyer_name }),
        h('td', { 'data-label': 'Order date', class: 'nowrap', text: ui.fmtDate(o.order_date) }),
        h('td', { 'data-label': 'Due date', class: 'nowrap' }, ui.fmtDate(o.due_date),
          o.is_overdue ? h('div', null, ui.badge('Overdue', 'danger')) : null),
        h('td', { 'data-label': 'Products' }, h('span', { text: o.product_summary || '' }), h('div', { class: 'xsmall muted', text: o.item_count + ' item(s)' })),
        h('td', { 'data-label': 'Total qty', class: 'num', text: ui.fmtNum(o.total_quantity) }),
        h('td', { 'data-label': 'Progress' }, ui.progressBar(o.progress, { label: 'Progress of ' + o.order_number })),
        h('td', { 'data-label': 'Status' }, ui.statusBadge(o.status)),
        h('td', { class: 'actions' }, actions));
    });
    ui.mount(tableHost, h('div', { class: 'table-wrap' },
      h('table', { class: 'table responsive' },
        h('caption', { text: orders.length + ' order(s)' }),
        h('thead', null, h('tr', null, head.map((t) => h('th', { scope: 'col', class: t === 'Total Qty' ? 'num' : (t === 'Actions' ? 'text-right' : null), text: t })))),
        h('tbody', null, rows))));
  }

  async function editOrder(id) {
    try {
      const { order } = await api.get('/api/orders/' + id);
      orderForm.open({ order, onSaved: loadOrders });
    } catch (err) { ui.toast(err.message, 'error'); }
  }

  function cancelOrder(o) {
    const errorBox = h('div');
    const reason = ui.field({ label: 'Reason for cancelling', name: 'note', type: 'textarea', required: true, attrs: { maxlength: '255' } });
    const form = h('form', { class: 'form', id: 'cancel-form' },
      h('p', { text: 'Cancel order ' + o.order_number + ' for ' + o.buyer_name + '? Its history is kept, but no more production can be recorded.' }),
      errorBox, reason);
    const ok = h('button', { class: 'btn btn-danger', type: 'submit', form: 'cancel-form', text: 'Cancel order' });
    const m = ui.openModal({ title: 'Cancel order', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Keep order', onclick: () => m.close() }), ok] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ui.submitOnce(form, ok, errorBox, async () => {
        await api.patch('/api/orders/' + o.id + '/status', { status: 'CANCELLED', note: ui.formValues(form).note });
        ui.toast('Order cancelled', 'success');
        m.close();
        loadOrders();
      });
    });
  }
})();
