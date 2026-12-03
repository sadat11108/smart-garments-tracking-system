/* Setup (Manager only): products, buyers and user accounts. */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');

  let me;
  let tab = ['products', 'buyers', 'accounts'].includes(ui.param('tab')) ? ui.param('tab') : 'products';
  let panel;

  layout.init().then((u) => { me = u; renderShell(); }).catch(layout.fail);

  function renderShell() {
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Setup sections' });
    [['products', 'Products'], ['buyers', 'Buyers'], ['accounts', 'User accounts']].forEach(([key, label]) => {
      const b = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === key), 'aria-controls': 'setup-panel', text: label });
      b.addEventListener('click', () => {
        tab = key;
        tabs.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
        history.replaceState(null, '', '?tab=' + key);
        load();
      });
      tabs.appendChild(b);
    });
    panel = h('div', { id: 'setup-panel', role: 'tabpanel', tabindex: '0' });
    ui.mount(content,
      h('div', { class: 'page-head' }, h('p', { class: 'muted', text: 'Manage the products you make, your buyers and who can sign in. Records in use are deactivated rather than deleted.' })),
      tabs, panel);
    load();
  }

  function load() {
    if (tab === 'products') loadProducts();
    else if (tab === 'buyers') loadBuyers();
    else loadAccounts();
  }

  function section(title, addLabel, onAdd, body) {
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: title }),
        h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: onAdd }, ui.icon('plus'), addLabel)),
      body);
  }

  function table(headers, rows, numericCols = []) {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('thead', null, h('tr', null, headers.map((t, i) => h('th', { scope: 'col', class: numericCols.includes(i) ? 'num' : null, text: t })))),
      h('tbody', null, rows)));
  }

  function activeBadge(on) { return on ? ui.badge('Active', 'ok') : ui.badge('Inactive', 'plain'); }

  function formModal({ title, id, fields, submitText, onSubmit }) {
    const errorBox = h('div', { 'aria-live': 'assertive' });
    const form = h('form', { class: 'form', id }, errorBox, fields);
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: id, text: submitText });
    const m = ui.openModal({ title, body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => m.close() }), save] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ui.submitOnce(form, save, errorBox, async () => { await onSubmit(ui.formValues(form), form); m.close(); load(); });
    });
    return { form, modal: m };
  }

  // ---------- Products ----------
  async function loadProducts() {
    ui.mount(panel, ui.loadingState());
    try {
      const { products } = await api.get('/api/products');
      ui.mount(panel, section('Products', 'Add product', () => productForm(), products.length
        ? table(['Code', 'Name', 'Category', 'Unit price', 'Status', ''], products.map((p) => h('tr', null,
          h('td', { 'data-label': 'Code', class: 'mono', text: p.product_code }),
          h('td', { 'data-label': 'Name', class: 'strong', text: p.name }),
          h('td', { 'data-label': 'Category', text: p.category || '' }),
          h('td', { 'data-label': 'Unit price', class: 'num', text: p.unit_price === null ? '' : ui.fmtMoney(p.unit_price) }),
          h('td', { 'data-label': 'Status' }, activeBadge(p.is_active)),
          h('td', { class: 'actions' }, h('button', { class: 'btn btn-sm', type: 'button', text: 'Edit', 'aria-label': 'Edit ' + p.name, onclick: () => productForm(p) })))), [3])
        : ui.emptyState('No products yet', 'Add the garments you produce, such as T-shirts, polos or trousers.')));
    } catch (err) { ui.mount(panel, ui.errorState(err, loadProducts)); }
  }

  function productForm(p) {
    formModal({
      title: p ? 'Edit product' : 'Add product', id: 'product-form', submitText: p ? 'Save changes' : 'Add product',
      fields: [
        h('div', { class: 'form-row' },
          ui.field({ label: 'Product code', name: 'product_code', required: true, value: p && p.product_code, attrs: { maxlength: '40' } }),
          ui.field({ label: 'Product name', name: 'name', required: true, value: p && p.name, attrs: { maxlength: '150' } })),
        h('div', { class: 'form-row' },
          ui.field({ label: 'Category', name: 'category', value: p && p.category, attrs: { maxlength: '80' } }),
          ui.field({ label: 'Default unit price', name: 'unit_price', type: 'number', value: p ? p.unit_price : '', attrs: { min: '0', step: '0.01' }, hint: 'Optional' })),
        ui.field({ label: 'Description', name: 'description', type: 'textarea', value: p && p.description, attrs: { maxlength: '255' } }),
        p ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', value: '1', checked: !!p.is_active }), 'Active (inactive products cannot be added to new orders)') : null
      ],
      onSubmit: async (v) => {
        const body = { product_code: v.product_code, name: v.name, category: v.category || null, description: v.description || null, unit_price: v.unit_price === '' ? null : Number(v.unit_price) };
        if (p) { body.is_active = v.is_active === '1'; await api.put('/api/products/' + p.id, body); }
        else await api.post('/api/products', body);
        ui.toast('Product saved', 'success');
      }
    });
  }

  // ---------- Buyers ----------
  async function loadBuyers() {
    ui.mount(panel, ui.loadingState());
    try {
      const { buyers } = await api.get('/api/buyers');
      ui.mount(panel, section('Buyers', 'Add buyer', () => buyerForm(), buyers.length
        ? table(['Company', 'Contact', 'Email', 'Phone', 'Orders', 'Status', ''], buyers.map((b) => h('tr', null,
          h('td', { 'data-label': 'Company', class: 'strong', text: b.company_name }),
          h('td', { 'data-label': 'Contact', text: b.contact_name || '' }),
          h('td', { 'data-label': 'Email', text: b.email || '' }),
          h('td', { 'data-label': 'Phone', text: b.phone || '' }),
          h('td', { 'data-label': 'Orders', class: 'num' }, h('a', { href: '/orders.html?buyer_id=' + b.id, text: String(b.order_count) })),
          h('td', { 'data-label': 'Status' }, activeBadge(b.is_active)),
          h('td', { class: 'actions' }, h('button', { class: 'btn btn-sm', type: 'button', text: 'Edit', 'aria-label': 'Edit ' + b.company_name, onclick: () => buyerForm(b) })))), [4])
        : ui.emptyState('No buyers yet', 'Add the customers you take orders from. You can then give each buyer a portal login under User accounts.')));
    } catch (err) { ui.mount(panel, ui.errorState(err, loadBuyers)); }
  }

  function buyerForm(b) {
    formModal({
      title: b ? 'Edit buyer' : 'Add buyer', id: 'buyer-form', submitText: b ? 'Save changes' : 'Add buyer',
      fields: [
        ui.field({ label: 'Company name', name: 'company_name', required: true, value: b && b.company_name, attrs: { maxlength: '150' } }),
        h('div', { class: 'form-row' },
          ui.field({ label: 'Contact person', name: 'contact_name', value: b && b.contact_name, attrs: { maxlength: '120' } }),
          ui.field({ label: 'Phone', name: 'phone', type: 'tel', value: b && b.phone, attrs: { maxlength: '40' } })),
        ui.field({ label: 'Email', name: 'email', type: 'email', value: b && b.email, attrs: { maxlength: '190' } }),
        ui.field({ label: 'Address', name: 'address', type: 'textarea', value: b && b.address, attrs: { maxlength: '255' } }),
        b ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', value: '1', checked: !!b.is_active }), 'Active') : null
      ],
      onSubmit: async (v) => {
        const body = { company_name: v.company_name, contact_name: v.contact_name || null, email: v.email || null, phone: v.phone || null, address: v.address || null };
        if (b) { body.is_active = v.is_active === '1'; await api.put('/api/buyers/' + b.id, body); }
        else await api.post('/api/buyers', body);
        ui.toast('Buyer saved', 'success');
      }
    });
  }

  // ---------- Accounts ----------
  async function loadAccounts() {
    ui.mount(panel, ui.loadingState());
    try {
      const [{ users }, { buyers }] = await Promise.all([api.get('/api/users'), api.get('/api/buyers')]);
      ui.mount(panel, section('User accounts', 'Add account', () => accountForm(null, buyers), table(
        ['Name', 'Email', 'Role', 'Linked buyer', 'Last sign-in', 'Status', ''],
        users.map((u) => h('tr', null,
          h('td', { 'data-label': 'Name', class: 'strong' }, u.full_name, u.id === me.id ? h('span', { class: 'xsmall muted', text: ' (you)' }) : null),
          h('td', { 'data-label': 'Email', text: u.email }),
          h('td', { 'data-label': 'Role' }, ui.badge(ui.ROLE_LABELS[u.role], u.role === 'MANAGER' ? 'info' : (u.role === 'BUYER' ? 'delivered' : 'plain'))),
          h('td', { 'data-label': 'Buyer', text: u.buyer_name || '' }),
          h('td', { 'data-label': 'Last sign-in', text: u.last_login_at ? ui.fmtDateTime(u.last_login_at) : 'Never' }),
          h('td', { 'data-label': 'Status' }, activeBadge(u.is_active)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn btn-sm', type: 'button', text: 'Edit', 'aria-label': 'Edit ' + u.full_name, onclick: () => accountForm(u, buyers) }),
            h('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: 'Reset password', 'aria-label': 'Reset password for ' + u.full_name, onclick: () => resetPassword(u) })))))));
    } catch (err) { ui.mount(panel, ui.errorState(err, loadAccounts)); }
  }

  function accountForm(u, buyers) {
    const roleOptions = [{ value: 'STAFF', label: 'Staff' }, { value: 'MANAGER', label: 'Manager' }, { value: 'BUYER', label: 'Buyer (portal only)' }];
    const buyerField = ui.field({
      label: 'Linked buyer', name: 'buyer_id', type: 'select', value: u ? u.buyer_id || '' : '',
      options: [{ value: '', label: 'Select buyer' }].concat(buyers.filter((b) => b.is_active || (u && b.id === u.buyer_id)).map((b) => ({ value: b.id, label: b.company_name }))),
      hint: 'A buyer account can only see orders of this buyer.'
    });
    const roleField = ui.field({ label: 'Role', name: 'role', type: 'select', required: true, value: u ? u.role : 'STAFF', options: roleOptions });
    const roleSelect = roleField.querySelector('select');
    const buyerSelect = buyerField.querySelector('select');
    const syncBuyer = () => {
      const isBuyer = roleSelect.value === 'BUYER';
      buyerField.hidden = !isBuyer;
      buyerSelect.required = isBuyer;
    };
    roleSelect.addEventListener('change', syncBuyer);
    syncBuyer();

    formModal({
      title: u ? 'Edit account' : 'Add account', id: 'account-form', submitText: u ? 'Save changes' : 'Create account',
      fields: [
        ui.field({ label: 'Full name', name: 'full_name', required: true, value: u && u.full_name, attrs: { maxlength: '120' } }),
        u ? h('p', { class: 'small muted', text: 'Email: ' + u.email }) : ui.field({ label: 'Email', name: 'email', type: 'email', required: true, attrs: { maxlength: '190', autocomplete: 'off' } }),
        u ? null : ui.field({ label: 'Temporary password', name: 'password', type: 'password', required: true, hint: 'At least 8 characters. Ask the person to change it after signing in.', attrs: { minlength: '8', autocomplete: 'new-password' } }),
        roleField,
        buyerField,
        u ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', value: '1', checked: !!u.is_active, disabled: u.id === me.id }), 'Active (inactive accounts cannot sign in)') : null
      ],
      onSubmit: async (v) => {
        const body = { full_name: v.full_name, role: v.role, buyer_id: v.role === 'BUYER' && v.buyer_id ? Number(v.buyer_id) : null };
        if (u) {
          body.is_active = u.id === me.id ? true : v.is_active === '1';
          await api.put('/api/users/' + u.id, body);
        } else {
          body.email = v.email; body.password = v.password;
          await api.post('/api/users', body);
        }
        ui.toast('Account saved', 'success');
      }
    });
  }

  function resetPassword(u) {
    formModal({
      title: 'Reset password for ' + u.full_name, id: 'reset-form', submitText: 'Reset password',
      fields: [ui.field({ label: 'New password', name: 'password', type: 'password', required: true, hint: 'At least 8 characters.', attrs: { minlength: '8', autocomplete: 'new-password' } })],
      onSubmit: async (v) => {
        await api.post('/api/users/' + u.id + '/reset-password', { password: v.password });
        ui.toast('Password reset', 'success');
      }
    });
  }
})();
