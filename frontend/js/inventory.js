/* Materials & Inventory: stock levels from transaction history, stock in/out, low-stock warnings. */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');

  let user;
  let materials = [];
  let orderItems = null;
  const state = { q: '', low: ui.param('low') === '1', tab: ui.param('tab') === 'history' ? 'history' : 'materials' };
  let panel;

  layout.init().then((u) => {
    user = u;
    renderShell();
    loadMaterials().then(() => {
      const mid = ui.param('material');
      if (mid) openMaterial(Number(mid));
    });
  }).catch(layout.fail);

  function renderShell() {
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Inventory views' },
      tabBtn('materials', 'Materials'), tabBtn('history', 'Transaction history'));
    panel = h('div', { role: 'tabpanel', id: 'inv-panel', tabindex: '0' });
    ui.mount(content,
      h('div', { class: 'page-head' },
        h('div', null, h('p', { class: 'muted', text: 'Current stock = total stock in minus total stock out. Every movement is recorded.' })),
        h('div', { class: 'page-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => openTransaction() }, 'Record stock movement'),
          user.role === 'MANAGER' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openMaterialForm() }, ui.icon('plus'), 'Add Material') : null)),
      tabs, panel);

    function tabBtn(key, label) {
      const b = h('button', { class: 'tab', type: 'button', role: 'tab', id: 'tab-' + key, 'aria-controls': 'inv-panel', 'aria-selected': String(state.tab === key), text: label });
      b.addEventListener('click', () => {
        state.tab = key;
        tabs.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
        renderPanel();
      });
      return b;
    }
  }

  async function loadMaterials() {
    if (state.tab === 'materials') ui.mount(panel, ui.loadingState('Loading materials...'));
    try {
      materials = (await api.get('/api/materials')).materials;
      renderPanel();
    } catch (err) {
      ui.mount(panel, ui.errorState(err, loadMaterials));
    }
  }

  function renderPanel() {
    if (state.tab === 'history') renderHistory();
    else renderMaterials();
  }

  function renderMaterials() {
    const search = h('input', { class: 'input', type: 'search', id: 'mq', value: state.q, placeholder: 'Code or name', autocomplete: 'off' });
    const low = h('input', { type: 'checkbox', id: 'mlow', checked: state.low });
    const tableHost = h('div');
    search.addEventListener('input', () => { state.q = search.value.trim().toLowerCase(); draw(); });
    low.addEventListener('change', () => { state.low = low.checked; draw(); });

    const lowCount = materials.filter((m) => m.is_active && m.is_low_stock).length;

    function draw() {
      const list = materials.filter((m) =>
        (!state.q || m.name.toLowerCase().includes(state.q) || m.material_code.toLowerCase().includes(state.q)) &&
        (!state.low || (m.is_low_stock && m.is_active)));
      if (!materials.length) {
        ui.mount(tableHost, ui.emptyState('No materials yet', 'Add raw materials such as fabric, thread, buttons and zippers to start tracking stock.',
          user.role === 'MANAGER' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openMaterialForm() }, ui.icon('plus'), 'Add Material') : null));
        return;
      }
      if (!list.length) { ui.mount(tableHost, ui.emptyState('No materials match', 'Try a different search or clear the low-stock filter.')); return; }
      ui.mount(tableHost, h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('caption', { text: list.length + ' material(s)' }),
        h('thead', null, h('tr', null, ['Code', 'Material Name', 'Unit', 'Current Stock', 'Minimum Stock', 'Stock Status', 'Actions'].map((t, i) =>
          h('th', { scope: 'col', class: i === 3 || i === 4 ? 'num' : (i === 6 ? 'text-right' : null), text: t })))),
        h('tbody', null, list.map((m) => h('tr', null,
          h('td', { 'data-label': 'Code', class: 'mono', text: m.material_code }),
          h('td', { 'data-label': 'Name' }, h('button', { class: 'btn btn-ghost btn-sm row-link', type: 'button', text: m.name, onclick: () => openMaterial(m.id) }),
            m.is_active ? null : h('span', { class: 'xsmall muted', text: ' (inactive)' })),
          h('td', { 'data-label': 'Unit', text: m.unit }),
          h('td', { 'data-label': 'Current', class: 'num strong', text: ui.fmtQty(m.current_stock) }),
          h('td', { 'data-label': 'Minimum', class: 'num', text: ui.fmtQty(m.minimum_stock) }),
          h('td', { 'data-label': 'Status' }, ui.stockBadge(m.stock_status)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Stock in for ' + m.name, text: 'Stock In', disabled: !m.is_active, onclick: () => openTransaction(m.id, 'IN') }),
            h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Stock out for ' + m.name, text: 'Stock Out', disabled: !m.is_active, onclick: () => openTransaction(m.id, 'OUT') }),
            user.role === 'MANAGER' ? h('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Edit ' + m.name, text: 'Edit', onclick: () => openMaterialForm(m) }) : null)))))));
    }

    ui.mount(panel,
      lowCount ? h('div', { style: { marginBottom: '16px' } }, ui.alertBox(lowCount + ' material(s) are at or below minimum stock.', 'warning', 'Low stock warning')) : null,
      h('section', { class: 'card' },
        h('div', { class: 'toolbar', role: 'search' },
          h('div', { class: 'field grow' }, h('label', { for: 'mq', class: 'small', text: 'Search materials' }), search),
          h('label', { class: 'check', for: 'mlow' }, low, 'Low stock only')),
        tableHost));
    draw();
  }

  async function renderHistory() {
    const matSel = h('select', { class: 'select', id: 'hm' }, h('option', { value: '', text: 'All materials' }),
      materials.map((m) => h('option', { value: String(m.id), text: m.name + ' (' + m.material_code + ')' })));
    const typeSel = h('select', { class: 'select', id: 'ht' }, h('option', { value: '', text: 'In and out' }), h('option', { value: 'IN', text: 'Stock in' }), h('option', { value: 'OUT', text: 'Stock out' }));
    const from = h('input', { class: 'input', type: 'date', id: 'hf' });
    const to = h('input', { class: 'input', type: 'date', id: 'hto' });
    const host = h('div');
    [matSel, typeSel, from, to].forEach((el) => el.addEventListener('change', load));

    ui.mount(panel, h('section', { class: 'card' },
      h('div', { class: 'toolbar' },
        h('div', { class: 'field grow' }, h('label', { for: 'hm', class: 'small', text: 'Material' }), matSel),
        h('div', { class: 'field' }, h('label', { for: 'ht', class: 'small', text: 'Type' }), typeSel),
        h('div', { class: 'field' }, h('label', { for: 'hf', class: 'small', text: 'From' }), from),
        h('div', { class: 'field' }, h('label', { for: 'hto', class: 'small', text: 'To' }), to)),
      host));

    async function load() {
      ui.mount(host, ui.loadingState('Loading transactions...'));
      try {
        const { transactions } = await api.get('/api/inventory/transactions', { material_id: matSel.value, type: typeSel.value, from: from.value, to: to.value, limit: 300 });
        ui.mount(host, transactionsTable(transactions, true));
      } catch (err) { ui.mount(host, ui.errorState(err, load)); }
    }
    load();
  }

  function transactionsTable(list, showMaterial) {
    if (!list.length) return ui.emptyState('No stock movements found', null);
    const cols = ['Date'].concat(showMaterial ? ['Material'] : []).concat(['Type', 'Quantity', 'Related order', 'Recorded by', 'Notes']);
    return h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('thead', null, h('tr', null, cols.map((t) => h('th', { scope: 'col', class: t === 'Quantity' ? 'num' : null, text: t })))),
      h('tbody', null, list.map((t) => h('tr', null,
        h('td', { 'data-label': 'Date', class: 'nowrap', text: ui.fmtDate(t.transaction_date) }),
        showMaterial ? h('td', { 'data-label': 'Material', text: t.material_name }) : null,
        h('td', { 'data-label': 'Type' }, t.transaction_type === 'IN' ? ui.badge('Stock in', 'in') : ui.badge('Stock out', 'out')),
        h('td', { 'data-label': 'Quantity', class: 'num strong', text: (t.transaction_type === 'IN' ? '+' : '−') + ui.fmtQty(t.quantity, t.unit) }),
        h('td', { 'data-label': 'Order', text: t.order_number ? t.order_number + ' · ' + t.product_name : '' }),
        h('td', { 'data-label': 'By', text: t.recorded_by_name }),
        h('td', { 'data-label': 'Notes', text: t.notes || '' }))))));
  }

  async function openMaterial(id) {
    const body = h('div', null, ui.loadingState());
    const m = ui.openModal({ title: 'Material details', body, wide: true });
    try {
      const [{ material }, { transactions }] = await Promise.all([
        api.get('/api/materials/' + id),
        api.get('/api/inventory/transactions', { material_id: id, limit: 100 })
      ]);
      ui.mount(body,
        h('h3', null, material.name, ' ', ui.stockBadge(material.stock_status)),
        h('dl', { class: 'details' },
          dd('Code', material.material_code), dd('Unit', material.unit),
          dd('Current stock', ui.fmtQty(material.current_stock, material.unit)),
          dd('Minimum stock', ui.fmtQty(material.minimum_stock, material.unit)),
          dd('Total in', ui.fmtQty(material.total_in, material.unit)),
          dd('Total out', ui.fmtQty(material.total_out, material.unit)),
          dd('Last movement', material.last_movement_date ? ui.fmtDate(material.last_movement_date) : 'None')),
        h('div', { class: 'page-actions', style: { margin: '16px 0' } },
          h('button', { class: 'btn btn-sm', type: 'button', text: 'Stock In', disabled: !material.is_active, onclick: () => { m.close(); openTransaction(id, 'IN'); } }),
          h('button', { class: 'btn btn-sm', type: 'button', text: 'Stock Out', disabled: !material.is_active, onclick: () => { m.close(); openTransaction(id, 'OUT'); } })),
        h('h3', { class: 'small', text: 'Transaction history' }),
        transactionsTable(transactions, false));
    } catch (err) {
      ui.mount(body, ui.errorState(err));
    }
  }

  function dd(label, value) { return h('div', null, h('dt', { text: label }), h('dd', { text: value })); }

  function openMaterialForm(existing) {
    const errorBox = h('div');
    const form = h('form', { class: 'form', id: 'mat-form' },
      errorBox,
      h('div', { class: 'form-row' },
        ui.field({ label: 'Material code', name: 'material_code', required: true, value: existing && existing.material_code, attrs: { maxlength: '40' } }),
        ui.field({ label: 'Material name', name: 'name', required: true, value: existing && existing.name, attrs: { maxlength: '150' } })),
      h('div', { class: 'form-row' },
        ui.field({ label: 'Unit', name: 'unit', required: true, value: existing && existing.unit, hint: 'For example meters, kilograms, pieces, cones', attrs: { maxlength: '30', list: 'unit-list' } }),
        ui.field({ label: 'Minimum stock level', name: 'minimum_stock', type: 'number', required: true, value: existing ? existing.minimum_stock : '0', attrs: { min: '0', step: '0.01' } })),
      h('datalist', { id: 'unit-list' }, ['meters', 'yards', 'kilograms', 'pieces', 'cones', 'rolls', 'boxes'].map((u) => h('option', { value: u }))),
      existing ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', value: '1', checked: !!existing.is_active }), 'Active (inactive materials cannot receive new movements)') : null);
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'mat-form', text: existing ? 'Save changes' : 'Add material' });
    const m = ui.openModal({ title: existing ? 'Edit material' : 'Add material', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => m.close() }), save] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ui.submitOnce(form, save, errorBox, async () => {
        const v = ui.formValues(form);
        const body = { material_code: v.material_code, name: v.name, unit: v.unit, minimum_stock: Number(v.minimum_stock) };
        if (existing) {
          body.is_active = v.is_active === '1';
          await api.put('/api/materials/' + existing.id, body);
        } else {
          await api.post('/api/materials', body);
        }
        ui.toast(existing ? 'Material updated' : 'Material added', 'success');
        m.close();
        loadMaterials();
      });
    });
  }

  async function openTransaction(materialId, type) {
    const active = materials.filter((x) => x.is_active);
    if (!active.length) { ui.toast('Add a material first.', 'error'); return; }
    if (!orderItems) {
      try { orderItems = (await api.get('/api/production/items')).items; } catch (_) { orderItems = []; }
    }
    const errorBox = h('div', { 'aria-live': 'assertive' });
    const stockInfo = h('p', { class: 'small muted', 'aria-live': 'polite' });
    const matSel = h('select', { class: 'select', id: 'tx-mat', name: 'material_id', required: true },
      h('option', { value: '', text: 'Select material' }),
      active.map((x) => h('option', { value: String(x.id), selected: x.id === materialId, text: x.name + ' (' + x.material_code + ')' })));
    const typeIn = h('input', { type: 'radio', name: 'transaction_type', id: 'tx-in', value: 'IN', checked: type !== 'OUT', required: true });
    const typeOut = h('input', { type: 'radio', name: 'transaction_type', id: 'tx-out', value: 'OUT', checked: type === 'OUT' });
    const qty = h('input', { class: 'input', id: 'tx-qty', name: 'quantity', type: 'number', min: '0.01', step: '0.01', required: true });
    const date = h('input', { class: 'input', id: 'tx-date', name: 'transaction_date', type: 'date', required: true, value: ui.todayISO(), max: ui.todayISO() });
    const itemSel = h('select', { class: 'select', id: 'tx-item', name: 'order_item_id' },
      h('option', { value: '', text: 'None' }),
      orderItems.map((i) => h('option', { value: String(i.order_item_id), text: i.order_number + ' · ' + i.product_name })));
    const notes = h('textarea', { class: 'textarea', id: 'tx-notes', name: 'notes', maxlength: '255', placeholder: 'Supplier, invoice or purpose' });

    function updateStock() {
      const mat = materials.find((x) => String(x.id) === matSel.value);
      stockInfo.textContent = mat ? 'Current stock: ' + ui.fmtQty(mat.current_stock, mat.unit) + ' · minimum ' + ui.fmtQty(mat.minimum_stock, mat.unit) : '';
      if (mat && typeOut.checked) qty.max = String(mat.current_stock); else qty.removeAttribute('max');
    }
    [matSel, typeIn, typeOut].forEach((el) => el.addEventListener('change', updateStock));

    const form = h('form', { class: 'form', id: 'tx-form' },
      errorBox,
      h('div', { class: 'field' }, h('label', { for: 'tx-mat' }, 'Material', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), matSel, stockInfo),
      h('fieldset', null, h('legend', { text: 'Transaction type' }),
        h('div', { class: 'check-group' },
          h('label', { class: 'check', for: 'tx-in' }, typeIn, 'Stock in (received)'),
          h('label', { class: 'check', for: 'tx-out' }, typeOut, 'Stock out (used or issued)'))),
      h('div', { class: 'form-row' },
        h('div', { class: 'field' }, h('label', { for: 'tx-qty' }, 'Quantity', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), qty),
        h('div', { class: 'field' }, h('label', { for: 'tx-date' }, 'Transaction date', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), date)),
      h('div', { class: 'field' }, h('label', { for: 'tx-item', text: 'Related order item (optional)' }), itemSel),
      h('div', { class: 'field' }, h('label', { for: 'tx-notes', text: 'Notes' }), notes));
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'tx-form', text: 'Record movement' });
    const m = ui.openModal({ title: 'Record stock movement', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => m.close() }), save] });
    updateStock();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = ui.formValues(form);
      const mat = materials.find((x) => String(x.id) === v.material_id);
      const q = Number(v.quantity);
      if (!(q > 0)) { errorBox.replaceChildren(ui.alertBox('Quantity must be greater than zero.')); return; }
      if (mat && v.transaction_type === 'OUT' && q > mat.current_stock) {
        errorBox.replaceChildren(ui.alertBox('Not enough stock. Only ' + ui.fmtQty(mat.current_stock, mat.unit) + ' available.'));
        return;
      }
      ui.submitOnce(form, save, errorBox, async () => {
        const res = await api.post('/api/inventory/transactions', {
          material_id: Number(v.material_id), transaction_type: v.transaction_type, quantity: q,
          transaction_date: v.transaction_date, order_item_id: v.order_item_id ? Number(v.order_item_id) : null, notes: v.notes || null
        });
        ui.toast('Recorded. Stock is now ' + ui.fmtQty(res.stock_after, mat && mat.unit), 'success');
        m.close();
        loadMaterials();
      });
    });
  }
})();
