/* Shared layout: sidebar navigation, top header, account dialog, mobile drawer. */
(function () {
  'use strict';
  const { h, icon, brandMark, ROLE_LABELS, openModal, field, formValues, submitOnce, toast } = window.SG.ui;
  const { auth, api, config } = window.SG;

  const STAFF_NAV = [
    { page: 'dashboard', href: '/dashboard.html', label: 'Dashboard', icon: 'dashboard' },
    { page: 'orders', href: '/orders.html', label: 'Orders', icon: 'orders' },
    { page: 'production', href: '/production.html', label: 'Production Tracking', icon: 'production' },
    { page: 'inventory', href: '/inventory.html', label: 'Materials & Inventory', icon: 'inventory' },
    { page: 'planner', href: '/capacity-planner.html', label: 'Capacity & Delivery Planner', icon: 'planner' },
    { page: 'setup', href: '/setup.html', label: 'Setup', icon: 'setup', roles: ['MANAGER'] }
  ];
  const BUYER_NAV = [
    { page: 'buyer', href: '/buyer-portal.html', label: 'My Orders', icon: 'orders' }
  ];

  function initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  function buildSidebar(user, current) {
    const items = (user.role === 'BUYER' ? BUYER_NAV : STAFF_NAV).filter((i) => !i.roles || i.roles.includes(user.role));
    const home = auth.homeFor(user);
    return [
      h('a', { class: 'brand', href: home },
        brandMark(),
        h('span', { class: 'brand-text' },
          h('span', { class: 'brand-name', text: config.APP_NAME }),
          h('span', { class: 'brand-sub', text: user.role === 'BUYER' ? 'Buyer Portal' : config.APP_SUBTITLE }))),
      h('nav', { class: 'nav', 'aria-label': 'Main navigation' },
        h('ul', null, items.map((i) =>
          h('li', null, h('a', {
            class: 'nav-link', href: i.href, 'aria-current': i.page === current ? 'page' : null
          }, icon(i.icon), i.label))))),
      h('div', { class: 'sidebar-footer' },
        h('button', { class: 'nav-link', type: 'button', onclick: () => auth.logout() }, icon('logout'), 'Logout'))
    ];
  }

  function openAccount(user) {
    const errorBox = h('div', { class: 'form-error' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'pw-form', text: 'Update password' });
    const form = h('form', { class: 'form', id: 'pw-form', novalidate: false },
      h('dl', { class: 'details' },
        h('div', null, h('dt', { text: 'Name' }), h('dd', { text: user.full_name })),
        h('div', null, h('dt', { text: 'Email' }), h('dd', { text: user.email })),
        h('div', null, h('dt', { text: 'Role' }), h('dd', { text: ROLE_LABELS[user.role] })),
        user.buyer_name ? h('div', null, h('dt', { text: 'Company' }), h('dd', { text: user.buyer_name })) : null),
      h('h3', { class: 'small', text: 'Change password' }),
      errorBox,
      field({ label: 'Current password', name: 'current_password', type: 'password', required: true, attrs: { autocomplete: 'current-password' } }),
      field({ label: 'New password', name: 'new_password', type: 'password', required: true, hint: 'At least 8 characters', attrs: { minlength: '8', autocomplete: 'new-password' } })
    );
    const m = openModal({ title: 'My account', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Close', onclick: () => m.close() }), save] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitOnce(form, save, errorBox, async () => {
        await api.post('/api/auth/change-password', formValues(form));
        toast('Password updated', 'success');
        m.close();
      });
    });
  }

  function buildTopbar(user, title, shell) {
    const toggle = h('button', {
      class: 'btn btn-ghost btn-icon menu-toggle', type: 'button',
      'aria-label': 'Open navigation menu', 'aria-controls': 'sidebar', 'aria-expanded': 'false'
    }, icon('menu'));
    toggle.addEventListener('click', () => {
      const open = !shell.classList.contains('nav-open');
      shell.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      if (open) { const first = shell.querySelector('.sidebar a'); if (first) first.focus(); }
    });
    return [
      toggle,
      h('h1', { text: title }),
      h('button', { class: 'account', type: 'button', 'aria-label': 'My account: ' + user.full_name, onclick: () => openAccount(user) },
        h('span', { class: 'avatar', 'aria-hidden': 'true', text: initials(user.full_name) }),
        h('span', { class: 'account-text' },
          h('span', { class: 'account-name', text: user.full_name }),
          h('span', { class: 'account-role', text: user.role === 'BUYER' ? (user.buyer_name || 'Buyer') : ROLE_LABELS[user.role] })))
    ];
  }

  // Call from each page: const user = await SG.layout.init();
  async function init() {
    const body = document.body;
    const roles = (body.dataset.roles || '').split(',').filter(Boolean);
    const user = await auth.requireRole(roles.length ? roles : null);

    const shell = document.getElementById('app');
    const sidebar = document.getElementById('sidebar');
    const topbar = document.getElementById('topbar');
    sidebar.replaceChildren(...buildSidebar(user, body.dataset.page));
    topbar.replaceChildren(...buildTopbar(user, body.dataset.title || document.title, shell));

    const backdrop = h('button', { class: 'sidebar-backdrop', type: 'button', 'aria-label': 'Close navigation menu' });
    backdrop.addEventListener('click', () => shell.classList.remove('nav-open'));
    shell.appendChild(backdrop);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shell.classList.remove('nav-open'); });

    document.title = (body.dataset.title || 'Page') + ' | ' + config.APP_NAME;
    return user;
  }

  // Helper for page scripts: show an error in the main content when init fails.
  function fail(err) {
    if (err && err.message === 'redirecting') return;
    const content = document.getElementById('content');
    if (content) content.replaceChildren(window.SG.ui.errorState(err, () => location.reload()));
  }

  window.SG.layout = { init, fail };
})();
