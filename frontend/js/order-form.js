/* Create / Edit Order dialog, shared by the Orders list and Order Details pages. */
(function () {
  'use strict';
  const { api } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;

  let cache = null;
  async function loadLookups() {
    if (cache) return cache;
    const [b, p] = await Promise.all([api.get('/api/buyers'), api.get('/api/products')]);
    cache = { buyers: b.buyers, products: p.products };
    return cache;
  }

  /**
   * open({ order, onSaved })  order = existing order (edit) or undefined (create)
   */
  async function open({ order, onSaved } = {}) {
    let lookups;
    let nextNumber = '';
    try {
      lookups = await loadLookups();
      if (!order) nextNumber = (await api.get('/api/orders/next-number')).order_number;
    } catch (err) {
      ui.toast(err.message, 'error');
      return;
    }
    const editing = !!order;
    const itemsLocked = editing && order.status === 'COMPLETED';

    const buyers = lookups.buyers.filter((b) => b.is_active || (editing && b.id === order.buyer_id));
    const products = lookups.products.filter((p) => p.is_active || (editing && order.items.some((i) => i.product_id === p.id)));

    if (!buyers.length || !products.length) {
      ui.openModal({
        title: 'Set up buyers and products first',
        body: h('div', null,
          h('p', { text: 'An order needs at least one buyer and one product.' }),
          h('a', { class: 'btn btn-primary', href: '/setup.html', text: 'Go to Setup' }))
      });
      return;
    }

    const errorBox = h('div', { class: 'form-error', 'aria-live': 'assertive' });
    const buyerField = ui.field({
      label: 'Buyer', name: 'buyer_id', type: 'select', required: true, value: editing ? order.buyer_id : '',
      options: [{ value: '', label: 'Select a buyer' }].concat(buyers.map((b) => ({ value: b.id, label: b.company_name })))
    });
    const numberField = ui.field({
      label: 'Order number', name: 'order_number', value: editing ? order.order_number : '',
      placeholder: nextNumber, hint: editing ? 'Must be unique.' : 'Leave blank to use ' + nextNumber + '.',
      attrs: { maxlength: '40', pattern: '[A-Za-z0-9\\-_/]+' }
    });
    const orderDate = ui.field({ label: 'Order date', name: 'order_date', type: 'date', required: true, value: editing ? order.order_date : ui.todayISO() });
    const dueDate = ui.field({ label: 'Due date', name: 'due_date', type: 'date', required: true, value: editing ? order.due_date : '' });
    const notes = ui.field({ label: 'Notes (internal)', name: 'notes', type: 'textarea', value: editing ? order.notes : '', attrs: { maxlength: '2000' }, hint: 'Not shown to the buyer.' });

    const itemsBox = h('div', { class: 'items-editor' });
    const totals = h('p', { class: 'items-total', 'aria-live': 'polite' });
    const addBtn = h('button', { class: 'btn btn-sm', type: 'button' }, ui.icon('plus'), 'Add item');

    function productOptions(selected) {
      return [h('option', { value: '', text: 'Select product' })].concat(products.map((p) =>
        h('option', { value: String(p.id), selected: String(p.id) === String(selected) },
          p.name + ' (' + p.product_code + ')' + (p.is_active ? '' : ' [inactive]'))));
    }

    let rowSeq = 0;
    function addRow(item) {
      const n = ++rowSeq;
      const sel = h('select', { class: 'select', id: 'it-p-' + n, required: true, disabled: itemsLocked }, productOptions(item ? item.product_id : ''));
      const qty = h('input', { class: 'input', id: 'it-q-' + n, type: 'number', min: item && item.produced ? String(Math.max(1, item.produced)) : '1', step: '1', required: true, inputMode: 'numeric', disabled: itemsLocked });
      const price = h('input', { class: 'input', id: 'it-u-' + n, type: 'number', min: '0', step: '0.01', disabled: itemsLocked });
      if (item) { qty.value = item.quantity; price.value = item.unit_price ?? ''; }
      sel.addEventListener('change', () => {
        const p = products.find((x) => String(x.id) === sel.value);
        if (p && price.value === '' && p.unit_price !== null) price.value = p.unit_price;
        updateTotals();
      });
      qty.addEventListener('input', updateTotals);
      price.addEventListener('input', updateTotals);
      const remove = h('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Remove item ' + n, disabled: itemsLocked || (item && item.produced > 0) }, ui.icon('trash'));
      const row = h('div', { class: 'item-row', dataset: { itemId: item && item.id ? String(item.id) : '' } },
        h('div', { class: 'field' }, h('label', { for: sel.id, text: 'Product' }), sel),
        h('div', { class: 'field' }, h('label', { for: qty.id, text: 'Quantity (pcs)' }), qty),
        h('div', { class: 'field' }, h('label', { for: price.id, text: 'Unit price' }), price),
        remove);
      if (item && item.produced > 0) {
        row.appendChild(h('p', { class: 'hint xsmall muted', style: { gridColumn: '1 / -1', margin: 0 }, text: ui.fmtNum(item.produced) + ' already produced: quantity cannot go below this and the item cannot be removed.' }));
      }
      remove.addEventListener('click', () => {
        if (itemsBox.querySelectorAll('.item-row').length <= 1) { ui.toast('An order needs at least one item.', 'error'); return; }
        row.remove(); updateTotals();
      });
      itemsBox.appendChild(row);
      updateTotals();
    }

    function readItems() {
      return [...itemsBox.querySelectorAll('.item-row')].map((row) => {
        const [sel, qty, price] = row.querySelectorAll('select, input');
        return {
          id: row.dataset.itemId ? Number(row.dataset.itemId) : undefined,
          product_id: sel.value ? Number(sel.value) : null,
          quantity: qty.value === '' ? null : Number(qty.value),
          unit_price: price.value === '' ? null : Number(price.value)
        };
      });
    }

    function updateTotals() {
      const items = readItems();
      const qty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
      const value = items.reduce((s, i) => s + (i.unit_price !== null ? (Number(i.quantity) || 0) * i.unit_price : 0), 0);
      totals.textContent = items.length + ' item(s) · ' + ui.fmtNum(qty) + ' pcs' + (value ? ' · ' + ui.fmtMoney(value) : '');
    }

    addBtn.addEventListener('click', () => addRow());
    if (editing) order.items.forEach(addRow); else addRow();
    if (itemsLocked) addBtn.disabled = true;

    const form = h('form', { class: 'form', id: 'order-form', novalidate: false },
      errorBox,
      h('div', { class: 'form-row' }, buyerField, numberField),
      h('div', { class: 'form-row' }, orderDate, dueDate),
      h('fieldset', null,
        h('legend', { text: 'Order items' }),
        itemsLocked ? ui.alertBox('This order is completed, so its items can no longer be changed.', 'warning') : null,
        itemsBox,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', gap: '8px', flexWrap: 'wrap' } }, addBtn, totals)),
      notes);

    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'order-form', text: editing ? 'Save changes' : 'Create order' });
    const cancel = h('button', { class: 'btn', type: 'button', text: 'Cancel' });
    const m = ui.openModal({ title: editing ? 'Edit order ' + order.order_number : 'Create order', body: form, wide: true, actions: [cancel, save] });
    cancel.addEventListener('click', () => m.close());

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = ui.formValues(form);
      const items = readItems();
      // Client-side checks (the backend validates again)
      const problems = [];
      if (!v.buyer_id) problems.push('Select a buyer.');
      if (v.order_date && v.due_date && v.due_date < v.order_date) problems.push('Due date cannot be earlier than order date.');
      if (!items.length) problems.push('Add at least one item.');
      items.forEach((it, i) => {
        if (!it.product_id) problems.push('Item ' + (i + 1) + ': select a product.');
        if (!(it.quantity > 0) || !Number.isInteger(it.quantity)) problems.push('Item ' + (i + 1) + ': quantity must be a whole number above zero.');
        if (it.unit_price !== null && it.unit_price < 0) problems.push('Item ' + (i + 1) + ': unit price cannot be negative.');
      });
      if (problems.length) {
        errorBox.replaceChildren(h('div', { class: 'alert alert-danger', role: 'alert' },
          h('div', null, h('strong', { text: 'Please fix the following:' }), h('ul', { class: 'reasons' }, problems.map((p) => h('li', { text: p }))))));
        return;
      }
      ui.submitOnce(form, save, errorBox, async () => {
        const body = { buyer_id: Number(v.buyer_id), order_number: v.order_number || null, order_date: v.order_date, due_date: v.due_date, notes: v.notes || null };
        if (!itemsLocked) body.items = items;
        let res;
        if (editing) res = await api.put('/api/orders/' + order.id, body);
        else res = await api.post('/api/orders', body);
        ui.toast(editing ? 'Order updated' : 'Order ' + res.order_number + ' created', 'success');
        m.close();
        if (onSaved) onSaved(editing ? order.id : res.id);
      });
    });
  }

  window.SG.orderForm = { open };
})();
