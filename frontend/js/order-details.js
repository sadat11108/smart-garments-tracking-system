/* Order details: items, progress, status changes, history. */
(function () {
  'use strict';
  const { api, layout, orderForm } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');
  const id = Number(ui.param('id'));
  let user;

  const ACTION_LABELS = {
    CONFIRMED: 'Confirm order',
    PENDING: 'Move back to Pending',
    IN_PRODUCTION: 'Start production',
    COMPLETED: 'Mark completed',
    DELIVERED: 'Mark delivered',
    CANCELLED: 'Cancel order'
  };

  layout.init().then((u) => { user = u; load(); }).catch(layout.fail);

  async function load() {
    if (!id) { ui.mount(content, ui.emptyState('No order selected', null, h('a', { class: 'btn', href: '/orders.html', text: 'Back to orders' }))); return; }
    ui.mount(content, ui.loadingState('Loading order...'));
    try {
      const [{ order }, { records }] = await Promise.all([
        api.get('/api/orders/' + id),
        api.get('/api/production', { order_id: id, limit: 200 })
      ]);
      render(order, records);
    } catch (err) {
      ui.mount(content, ui.errorState(err, load), h('p', { class: 'state' }, h('a', { href: '/orders.html', text: 'Back to orders' })));
    }
  }

  function render(o, records) {
    document.title = o.order_number + ' | Smart Garments';
    const actions = [];
    if (user.role === 'MANAGER') {
      if (!['DELIVERED', 'CANCELLED'].includes(o.status)) {
        actions.push(h('button', { class: 'btn', type: 'button', text: 'Edit', onclick: () => orderForm.open({ order: o, onSaved: load }) }));
      }
      o.allowed_transitions.forEach((s) => {
        const cls = s === 'CANCELLED' ? 'btn btn-danger' : (['CONFIRMED', 'IN_PRODUCTION', 'COMPLETED', 'DELIVERED'].includes(s) ? 'btn btn-primary' : 'btn');
        actions.push(h('button', { class: cls, type: 'button', text: ACTION_LABELS[s], onclick: () => changeStatus(o, s) }));
      });
    }
    if (['CONFIRMED', 'IN_PRODUCTION', 'COMPLETED'].includes(o.status)) {
      actions.push(h('a', { class: 'btn', href: '/production.html?order=' + o.id, text: 'Record production' }));
    }
    if (['PENDING', 'CONFIRMED', 'IN_PRODUCTION'].includes(o.status)) {
      actions.push(h('a', { class: 'btn', href: '/capacity-planner.html?order=' + o.id, text: 'Check delivery plan' }));
    }

    const head = h('div', { class: 'page-head' },
      h('div', null,
        h('p', { class: 'small' }, h('a', { href: '/orders.html', text: 'Orders' }), ' / ', o.order_number),
        h('h2', null, o.order_number, ' ', ui.statusBadge(o.status), o.is_overdue ? [' ', ui.badge('Overdue', 'danger')] : null),
        h('p', { class: 'muted', text: o.buyer_name })),
      h('div', { class: 'page-actions' }, actions));

    const summary = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Summary' })),
      h('div', { class: 'card-body' },
        h('dl', { class: 'details' },
          dd('Buyer', o.buyer_name),
          dd('Order date', ui.fmtDate(o.order_date)),
          dd('Due date', ui.fmtDate(o.due_date)),
          dd('Total quantity', ui.fmtNum(o.total_quantity) + ' pcs'),
          dd('Produced', ui.fmtNum(o.total_produced) + ' pcs'),
          dd('Remaining', ui.fmtNum(o.total_remaining) + ' pcs'),
          o.order_value !== null ? dd('Order value', ui.fmtMoney(o.order_value)) : null,
          dd('Created by', o.created_by_name || ''),
          dd('Created at', ui.fmtDateTime(o.created_at))),
        h('div', { style: { marginTop: '16px' } }, h('div', { class: 'small strong', text: 'Overall progress' }), ui.progressBar(o.progress, { large: true, label: 'Overall order progress' })),
        o.notes ? h('div', { style: { marginTop: '16px' } }, h('div', { class: 'small strong', text: 'Internal notes' }), h('p', { class: 'small', style: { whiteSpace: 'pre-wrap' }, text: o.notes })) : null));

    const items = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Order items' })),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', null, h('tr', null,
          ['Product', 'Ordered', 'Produced', 'Remaining', 'Unit price', 'Progress'].map((t, i) => h('th', { scope: 'col', class: i >= 1 && i <= 4 ? 'num' : null, text: t })))),
        h('tbody', null, o.items.map((it) => h('tr', null,
          h('td', { 'data-label': 'Product' }, h('span', { class: 'strong', text: it.product_name }), h('div', { class: 'xsmall muted', text: it.product_code })),
          h('td', { 'data-label': 'Ordered', class: 'num', text: ui.fmtNum(it.quantity) }),
          h('td', { 'data-label': 'Produced', class: 'num', text: ui.fmtNum(it.produced) }),
          h('td', { 'data-label': 'Remaining', class: 'num', text: ui.fmtNum(it.remaining) }),
          h('td', { 'data-label': 'Unit price', class: 'num', text: it.unit_price === null ? '' : ui.fmtMoney(it.unit_price) }),
          h('td', { 'data-label': 'Progress' }, ui.progressBar(it.progress, { label: 'Progress of ' + it.product_name }))))))));

    const prod = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Production history' })),
      records.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
          h('thead', null, h('tr', null, ['Date', 'Product', 'Quantity', 'Type', 'Recorded by', 'Notes'].map((t) => h('th', { scope: 'col', class: t === 'Quantity' ? 'num' : null, text: t })))),
          h('tbody', null, records.map((r) => h('tr', null,
            h('td', { 'data-label': 'Date', class: 'nowrap', text: ui.fmtDate(r.production_date) }),
            h('td', { 'data-label': 'Product', text: r.product_name }),
            h('td', { 'data-label': 'Quantity', class: 'num', text: (r.quantity_produced > 0 && r.entry_type === 'CORRECTION' ? '+' : '') + ui.fmtNum(r.quantity_produced) }),
            h('td', { 'data-label': 'Type' }, r.entry_type === 'CORRECTION' ? ui.badge('Correction', 'low') : ui.badge('Production', 'info')),
            h('td', { 'data-label': 'Recorded by', text: r.recorded_by_name }),
            h('td', { 'data-label': 'Notes', text: r.notes || '' }))))))
        : ui.emptyState('No production recorded yet', null));

    const history = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Status history' })),
      h('div', { class: 'card-body' }, o.status_history.length
        ? h('ol', { class: 'timeline' }, o.status_history.map((s) => h('li', null,
          h('div', null, s.old_status ? [ui.STATUS_LABELS[s.old_status] || s.old_status, ' to '] : null, h('strong', { text: ui.STATUS_LABELS[s.new_status] || s.new_status })),
          h('div', { class: 'xsmall muted', text: ui.fmtDateTime(s.changed_at) + (s.changed_by_name ? ' · ' + s.changed_by_name : '') }),
          s.note ? h('div', { class: 'xsmall', text: s.note }) : null)))
        : h('p', { class: 'muted', text: 'No status changes recorded.' })));

    ui.mount(content, head,
      h('div', { class: 'grid grid-sidebar' },
        h('div', { class: 'stack' }, summary, items, prod),
        h('div', { class: 'stack' }, history)));
  }

  function dd(label, value) {
    return h('div', null, h('dt', { text: label }), h('dd', { text: value }));
  }

  function changeStatus(o, status) {
    const needsNote = status === 'CANCELLED';
    const errorBox = h('div');
    const form = h('form', { class: 'form', id: 'status-form' },
      h('p', null, 'Change ', h('strong', { text: o.order_number }), ' from ', ui.statusBadge(o.status), ' to ', ui.statusBadge(status), '?'),
      errorBox,
      ui.field({ label: needsNote ? 'Reason for cancelling' : 'Note (optional)', name: 'note', type: 'textarea', required: needsNote, attrs: { maxlength: '255' } }));
    const ok = h('button', { class: needsNote ? 'btn btn-danger' : 'btn btn-primary', type: 'submit', form: 'status-form', text: ACTION_LABELS[status] });
    const m = ui.openModal({ title: 'Update status', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Back', onclick: () => m.close() }), ok] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ui.submitOnce(form, ok, errorBox, async () => {
        await api.patch('/api/orders/' + o.id + '/status', { status, note: ui.formValues(form).note || null });
        ui.toast('Status updated to ' + ui.STATUS_LABELS[status], 'success');
        m.close();
        load();
      });
    });
  }
})();
