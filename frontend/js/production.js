/* Production Tracking: daily updates per order item, progress and history. */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');

  let user;
  let allItems = [];
  let selectedOrder = ui.param('order') || '';
  let selectedItem = ui.param('item') || '';
  let tableHost, formHost, historyHost, orderSelect;

  layout.init().then((u) => { user = u; renderShell(); loadItems(); }).catch(layout.fail);

  function renderShell() {
    orderSelect = h('select', { class: 'select', id: 'order-filter' });
    orderSelect.addEventListener('change', () => {
      selectedOrder = orderSelect.value;
      selectedItem = '';
      syncUrl();
      renderAll();
      loadHistory();
    });
    tableHost = h('div', { 'aria-live': 'polite' });
    formHost = h('div', { class: 'card-body' });
    historyHost = h('div');

    ui.mount(content,
      h('div', { class: 'page-head' },
        h('div', null, h('p', { class: 'muted', text: 'Record daily output for each order item. Totals are calculated and validated by the server.' })),
        h('div', { class: 'field' }, h('label', { for: 'order-filter', class: 'small', text: 'Order' }), orderSelect)),
      h('div', { class: 'grid grid-sidebar' },
        h('div', { class: 'stack' },
          h('section', { class: 'card', 'aria-labelledby': 'items-title' },
            h('div', { class: 'card-head' }, h('h2', { id: 'items-title', text: 'Order items in production' })), tableHost),
          h('section', { class: 'card', 'aria-labelledby': 'hist-title' },
            h('div', { class: 'card-head' }, h('h2', { id: 'hist-title', text: 'Production history' })), historyHost)),
        h('section', { class: 'card', 'aria-labelledby': 'form-title' },
          h('div', { class: 'card-head' }, h('h2', { id: 'form-title', text: 'Daily production update' })), formHost)));
  }

  function syncUrl() {
    const p = new URLSearchParams();
    if (selectedOrder) p.set('order', selectedOrder);
    if (selectedItem) p.set('item', selectedItem);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  async function loadItems() {
    ui.mount(tableHost, ui.loadingState('Loading order items...'));
    try {
      const open = (await api.get('/api/production/items')).items;
      allItems = open;
      // An order passed in the URL might not be open for production; load it too.
      if (selectedOrder && !open.some((i) => String(i.order_id) === selectedOrder)) {
        const extra = (await api.get('/api/production/items', { order_id: selectedOrder })).items;
        allItems = open.concat(extra);
      }
      fillOrderSelect();
      renderAll();
      loadHistory();
    } catch (err) {
      ui.mount(tableHost, ui.errorState(err, loadItems));
    }
  }

  function fillOrderSelect() {
    const orders = new Map();
    allItems.forEach((i) => { if (!orders.has(i.order_id)) orders.set(i.order_id, i); });
    orderSelect.replaceChildren(
      h('option', { value: '', text: 'All open orders' }),
      [...orders.values()].map((o) => h('option', { value: String(o.order_id), selected: String(o.order_id) === selectedOrder },
        o.order_number + ' · ' + o.buyer_name + ' (' + ui.STATUS_LABELS[o.status] + ')')));
  }

  function visibleItems() {
    return selectedOrder ? allItems.filter((i) => String(i.order_id) === selectedOrder) : allItems;
  }

  function renderAll() {
    renderTable();
    renderForm();
  }

  function renderTable() {
    const items = visibleItems();
    if (!items.length) {
      ui.mount(tableHost, ui.emptyState('No order items are open for production',
        'Only Confirmed or In Production orders can receive production updates. Confirm an order on its details page first.',
        h('a', { class: 'btn', href: '/orders.html?status=CONFIRMED', text: 'View confirmed orders' })));
      return;
    }
    ui.mount(tableHost, h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('thead', null, h('tr', null,
        ['Order / Product', 'Due Date', 'Ordered', 'Produced', 'Remaining', 'Progress', 'Status', ''].map((t, i) =>
          h('th', { scope: 'col', class: i >= 2 && i <= 4 ? 'num' : null, text: t })))),
      h('tbody', null, items.map((it) => h('tr', null,
        h('td', { 'data-label': 'Order' },
          h('a', { class: 'row-link', href: '/order-details.html?id=' + it.order_id, text: it.order_number }),
          h('div', { class: 'small', text: it.product_name }),
          h('div', { class: 'xsmall muted', text: it.buyer_name })),
        h('td', { 'data-label': 'Due', class: 'nowrap' }, ui.fmtDate(it.due_date), it.is_overdue ? h('div', null, ui.badge('Overdue', 'danger')) : null),
        h('td', { 'data-label': 'Ordered', class: 'num', text: ui.fmtNum(it.quantity) }),
        h('td', { 'data-label': 'Produced', class: 'num', text: ui.fmtNum(it.produced) }),
        h('td', { 'data-label': 'Remaining', class: 'num strong', text: ui.fmtNum(it.remaining) }),
        h('td', { 'data-label': 'Progress' }, ui.progressBar(it.progress, { label: 'Progress of ' + it.product_name + ' in ' + it.order_number })),
        h('td', { 'data-label': 'Status' }, ui.statusBadge(it.status)),
        h('td', { class: 'actions' }, it.can_record
          ? h('button', { class: 'btn btn-sm btn-primary', type: 'button', 'aria-label': 'Record production for ' + it.product_name + ' in ' + it.order_number, text: 'Record', onclick: () => { selectedItem = String(it.order_item_id); syncUrl(); renderForm(true); } })
          : null)))))));
  }

  function renderForm(focus) {
    const items = visibleItems().filter((i) => i.can_record);
    if (!items.length) {
      ui.mount(formHost, h('p', { class: 'muted', text: 'Select an order with items open for production.' }));
      return;
    }
    if (!items.some((i) => String(i.order_item_id) === selectedItem)) {
      const firstOpen = items.find((i) => i.remaining > 0) || items[0];
      selectedItem = String(firstOpen.order_item_id);
    }

    const errorBox = h('div', { 'aria-live': 'assertive' });
    const infoBox = h('div');
    const itemSelect = h('select', { class: 'select', id: 'pf-item', name: 'order_item_id', required: true },
      items.map((i) => h('option', { value: String(i.order_item_id), selected: String(i.order_item_id) === selectedItem },
        i.order_number + ' · ' + i.product_name + ' (' + ui.fmtNum(i.remaining) + ' left)')));
    const dateInput = h('input', { class: 'input', id: 'pf-date', name: 'production_date', type: 'date', required: true, max: ui.todayISO(), value: ui.todayISO() });
    const qtyInput = h('input', { class: 'input', id: 'pf-qty', name: 'quantity_produced', type: 'number', step: '1', required: true, inputMode: 'numeric' });
    const notes = h('textarea', { class: 'textarea', id: 'pf-notes', name: 'notes', maxlength: '255', placeholder: 'Line, shift or remarks' });
    const qtyHint = h('span', { class: 'hint', id: 'pf-qty-hint' });
    qtyInput.setAttribute('aria-describedby', 'pf-qty-hint');

    let correction = null;
    if (user.role === 'MANAGER') {
      correction = h('input', { type: 'checkbox', id: 'pf-correction' });
      correction.addEventListener('change', updateInfo);
    }

    function current() { return items.find((i) => String(i.order_item_id) === itemSelect.value); }

    function updateInfo() {
      const it = current();
      selectedItem = itemSelect.value;
      ui.mount(infoBox, h('dl', { class: 'details' },
        h('div', null, h('dt', { text: 'Ordered' }), h('dd', { text: ui.fmtNum(it.quantity) })),
        h('div', null, h('dt', { text: 'Produced' }), h('dd', { text: ui.fmtNum(it.produced) })),
        h('div', null, h('dt', { text: 'Remaining' }), h('dd', { text: ui.fmtNum(it.remaining) })),
        h('div', null, h('dt', { text: 'Due date' }), h('dd', { text: ui.fmtDate(it.due_date) }))),
      h('div', { style: { marginTop: '12px' } }, ui.progressBar(it.progress, { large: true, label: 'Current progress' })));
      dateInput.min = it.order_date;
      const isCorrection = correction && correction.checked;
      if (isCorrection) {
        qtyInput.min = String(-it.produced);
        qtyInput.max = String(it.remaining);
        qtyHint.textContent = 'Use a negative number to reduce the total (e.g. -20). A reason is required.';
        notes.required = true;
      } else {
        qtyInput.min = '1';
        qtyInput.max = String(it.remaining);
        qtyHint.textContent = it.remaining > 0 ? 'Between 1 and ' + ui.fmtNum(it.remaining) + ' pieces.' : 'This item is fully produced.';
        notes.required = false;
      }
      save.disabled = !isCorrection && it.remaining === 0;
    }

    itemSelect.addEventListener('change', () => { syncUrl(); updateInfo(); });

    const save = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Save production' });
    const form = h('form', { class: 'form' },
      errorBox,
      h('div', { class: 'field' }, h('label', { for: 'pf-item' }, 'Order item', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), itemSelect),
      infoBox,
      h('div', { class: 'form-row' },
        h('div', { class: 'field' }, h('label', { for: 'pf-date' }, 'Production date', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), dateInput),
        h('div', { class: 'field' }, h('label', { for: 'pf-qty' }, 'Quantity produced', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), qtyInput)),
      qtyHint,
      correction ? h('label', { class: 'check', for: 'pf-correction' }, correction, h('span', null, 'This is a correction', h('span', { class: 'xsmall muted', text: ' (Manager only; adds a correction entry, history is kept)' }))) : null,
      h('div', { class: 'field' }, h('label', { for: 'pf-notes', text: 'Notes or remarks' }), notes),
      h('div', { class: 'form-actions' }, save));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const it = current();
      const qty = Number(qtyInput.value);
      const isCorrection = correction && correction.checked;
      errorBox.replaceChildren();
      if (!Number.isInteger(qty)) { errorBox.replaceChildren(ui.alertBox('Quantity must be a whole number.')); return; }
      if (!isCorrection && qty <= 0) { errorBox.replaceChildren(ui.alertBox('Production quantity must be greater than zero.')); return; }
      if (isCorrection && qty === 0) { errorBox.replaceChildren(ui.alertBox('Correction quantity cannot be zero.')); return; }
      if (qty > it.remaining) { errorBox.replaceChildren(ui.alertBox('Only ' + ui.fmtNum(it.remaining) + ' pieces remain for this item.')); return; }
      ui.submitOnce(form, save, errorBox, async () => {
        const res = await api.post('/api/production', {
          order_item_id: Number(itemSelect.value),
          production_date: dateInput.value,
          quantity_produced: qty,
          entry_type: isCorrection ? 'CORRECTION' : 'PRODUCTION',
          notes: notes.value.trim() || null
        });
        ui.toast('Saved. ' + ui.fmtNum(res.remaining) + ' pcs remaining' + (res.order_status === 'COMPLETED' ? '. Order completed.' : '.'), 'success');
        await loadItems();
      });
    });

    ui.mount(formHost, form);
    updateInfo();
    if (focus) qtyInput.focus();
  }

  async function loadHistory() {
    ui.mount(historyHost, ui.loadingState('Loading history...'));
    try {
      const { records } = await api.get('/api/production', { order_id: selectedOrder, limit: 50 });
      if (!records.length) { ui.mount(historyHost, ui.emptyState('No production records yet', null)); return; }
      ui.mount(historyHost, h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('caption', { text: selectedOrder ? 'Records for the selected order' : 'Latest 50 records' }),
        h('thead', null, h('tr', null, ['Date', 'Order / Product', 'Quantity', 'Type', 'Recorded by', 'Notes'].map((t) => h('th', { scope: 'col', class: t === 'Quantity' ? 'num' : null, text: t })))),
        h('tbody', null, records.map((r) => h('tr', null,
          h('td', { 'data-label': 'Date', class: 'nowrap', text: ui.fmtDate(r.production_date) }),
          h('td', { 'data-label': 'Order' }, h('span', { class: 'strong', text: r.order_number }), h('div', { class: 'xsmall muted', text: r.product_name })),
          h('td', { 'data-label': 'Quantity', class: 'num', text: ui.fmtNum(r.quantity_produced) }),
          h('td', { 'data-label': 'Type' }, r.entry_type === 'CORRECTION' ? ui.badge('Correction', 'low') : ui.badge('Production', 'info')),
          h('td', { 'data-label': 'Recorded by', text: r.recorded_by_name }),
          h('td', { 'data-label': 'Notes', text: r.notes || '' })))))));
    } catch (err) {
      ui.mount(historyHost, ui.errorState(err, loadHistory));
    }
  }
})();
