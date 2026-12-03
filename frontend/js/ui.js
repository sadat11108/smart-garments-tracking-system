/* UI helpers: safe DOM building, formatting, badges, states, dialogs, toasts.
 * All user or API text is inserted with textContent (never innerHTML).
 */
(function () {
  'use strict';
  const cfg = window.SG.config;

  // ---------- DOM builder ----------
  function h(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((key) => {
        const val = props[key];
        if (val === undefined || val === null || val === false) return;
        if (key === 'class') node.className = val;
        else if (key === 'text') node.textContent = val;
        else if (key === 'dataset') Object.assign(node.dataset, val);
        else if (key === 'style' && typeof val === 'object') Object.assign(node.style, val);
        else if (key.startsWith('on') && typeof val === 'function') node.addEventListener(key.slice(2).toLowerCase(), val);
        else if (key in node && typeof val !== 'string' && key !== 'list') node[key] = val;
        else node.setAttribute(key, val === true ? '' : val);
      });
    }
    append(node, children);
    return node;
  }

  function append(node, children) {
    children.flat(Infinity).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return node;
  }

  function mount(target, ...children) {
    const node = typeof target === 'string' ? document.querySelector(target) : target;
    node.replaceChildren();
    append(node, children);
    return node;
  }

  // ---------- Icons (static, trusted SVG paths) ----------
  const ICONS = {
    dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
    orders: 'M7 3h10l4 4v14H3V3h4zm0 2H5v14h14V8h-3V5H7zm2 5h6v2H9v-2zm0 4h6v2H9v-2z',
    production: 'M2 20V9l6 3V9l6 3V4h8v16H2zm14-14v12h4V6h-4zM4 18h10v-3.8l-4-2V15l-6-3v6z',
    inventory: 'M4 4h16v4H4V4zm1 6h14v10H5V10zm4 2v2h6v-2H9z',
    planner: 'M7 2v2H4v18h16V4h-3V2h-2v2H9V2H7zM6 9h12v11H6V9zm2 2v2h3v-2H8zm5 0v2h3v-2h-3zm-5 4v2h3v-2H8z',
    setup: 'M12 8a4 4 0 100 8 4 4 0 000-8zm8.9 5.3l2-1.6-2-3.4-2.4.9a7 7 0 00-1.9-1.1L16.2 5h-4l-.4 3.1a7 7 0 00-1.9 1.1l-2.4-.9-2 3.4 2 1.6a7 7 0 000 2.2l-2 1.6 2 3.4 2.4-.9c.6.5 1.2.8 1.9 1.1l.4 3.1h4l.4-3.1c.7-.3 1.3-.6 1.9-1.1l2.4.9 2-3.4-2-1.6a7 7 0 000-2.2z',
    logout: 'M10 17l1.4-1.4L8.8 13H20v-2H8.8l2.6-2.6L10 7l-5 5 5 5zM4 3h8v2H4v14h8v2H4a2 2 0 01-2-2V5a2 2 0 012-2z',
    menu: 'M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z',
    close: 'M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z',
    plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z',
    trash: 'M9 3h6l1 2h4v2H4V5h4l1-2zM6 9h12l-1 12H7L6 9z',
    refresh: 'M17.7 6.3A8 8 0 104 12h2a6 6 0 1110.2-4.2L13 11h7V4l-2.3 2.3z',
    user: 'M12 12a5 5 0 100-10 5 5 0 000 10zm0 2c-5 0-9 2.5-9 6v2h18v-2c0-3.5-4-6-9-6z',
    eye: 'M12 5c-6 0-10 7-10 7s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 110-8 4 4 0 010 8z',
    thread: 'M4 20L20 4M7 4a3 3 0 11-3 3M20 17a3 3 0 11-3 3'
  };

  function icon(name, label) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); }
    else svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name] || '');
    svg.appendChild(path);
    return svg;
  }

  function brandMark() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', '#fff');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M8 3l4 2 4-2 5 4-3 3-2-1v12H8V9l-2 1-3-3 5-4z');
    svg.appendChild(p);
    return h('span', { class: 'brand-mark' }, svg);
  }

  // ---------- Formatting ----------
  // Date-only values stay as calendar dates; never shifted by timezone.
  function fmtDate(s) {
    if (!s) return '';
    const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return String(s);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(cfg.LOCALE, {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
    });
  }
  // Timestamps from the server are UTC ('YYYY-MM-DD HH:MM:SS'); show in local time.
  function fmtDateTime(s) {
    if (!s) return '';
    const iso = String(s).replace(' ', 'T') + (String(s).endsWith('Z') ? '' : 'Z');
    const dt = new Date(iso);
    if (isNaN(dt)) return String(s);
    return dt.toLocaleString(cfg.LOCALE, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function fmtNum(n, decimals = 0) {
    if (n === null || n === undefined || n === '') return '';
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  function fmtQty(n, unit, decimals = 2) {
    if (n === null || n === undefined) return '';
    const isWhole = Number.isInteger(Number(n));
    return fmtNum(n, isWhole ? 0 : decimals) + (unit ? ' ' + unit : '');
  }
  function fmtMoney(n) {
    if (n === null || n === undefined || n === '') return '';
    return Number(n).toLocaleString('en-US', { style: 'currency', currency: cfg.CURRENCY });
  }
  function todayISO() {
    return new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  }
  function addDaysISO(s, n) {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  // ---------- Status and badges ----------
  const STATUS_LABELS = {
    PENDING: 'Pending',
    CONFIRMED: 'Confirmed',
    IN_PRODUCTION: 'In Production',
    COMPLETED: 'Completed',
    DELIVERED: 'Delivered',
    CANCELLED: 'Cancelled'
  };
  const STOCK_LABELS = { OK: 'In stock', LOW: 'Low stock', OUT_OF_STOCK: 'Out of stock' };
  const ROLE_LABELS = { MANAGER: 'Manager', STAFF: 'Staff', BUYER: 'Buyer' };

  function statusBadge(status) {
    return h('span', { class: 'badge badge-' + String(status).toLowerCase() }, STATUS_LABELS[status] || status);
  }
  function stockBadge(status) {
    return h('span', { class: 'badge badge-' + String(status).toLowerCase() }, STOCK_LABELS[status] || status);
  }
  function badge(text, variant) {
    return h('span', { class: 'badge badge-' + (variant || 'plain') }, text);
  }

  function progressBar(pct, { large = false, label } = {}) {
    const value = Math.max(0, Math.min(100, Number(pct) || 0));
    const fill = h('div', { class: 'progress-fill' + (value >= 100 ? ' done' : '') });
    fill.style.width = value + '%';
    return h('div', { class: 'progress' + (large ? ' lg' : '') },
      h('div', {
        class: 'progress-track', role: 'progressbar',
        'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value),
        'aria-label': label || 'Progress'
      }, fill),
      h('span', { class: 'progress-text' }, fmtNum(value, value % 1 ? 1 : 0) + '%')
    );
  }

  // ---------- Page states ----------
  function loadingState(text = 'Loading...') {
    return h('div', { class: 'state', role: 'status', 'aria-live': 'polite' },
      h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', { text }));
  }
  function emptyState(title, text, action) {
    return h('div', { class: 'state' }, h('h3', { text: title }), text ? h('p', { text }) : null, action || null);
  }
  function errorState(err, onRetry) {
    const status = err && err.status;
    let title = 'Something went wrong';
    if (status === 0) title = 'Cannot reach the server';
    else if (status === 403) title = 'Access denied';
    else if (status === 404) title = 'Not found';
    return h('div', { class: 'state', role: 'alert' },
      h('h3', { text: title }),
      h('p', { text: (err && err.message) || 'Please try again.' }),
      onRetry ? h('button', { class: 'btn', type: 'button', onclick: onRetry }, icon('refresh'), 'Try again') : null);
  }
  function alertBox(message, variant = 'danger', title) {
    return h('div', { class: 'alert alert-' + variant, role: variant === 'danger' ? 'alert' : 'status' },
      h('div', null, title ? h('strong', { text: title }) : null, h('span', { text: message })));
  }

  // ---------- Toasts ----------
  let toastRegion;
  function toast(message, type = 'info') {
    if (!toastRegion) {
      toastRegion = h('div', { class: 'toast-region', 'aria-live': 'polite', role: 'status' });
      document.body.appendChild(toastRegion);
    }
    const t = h('div', { class: 'toast ' + type, text: message });
    toastRegion.appendChild(t);
    setTimeout(() => t.remove(), 4500);
  }

  // ---------- Dialogs ----------
  function openModal({ title, body, actions = [], wide = false, onClose }) {
    const titleId = 'm' + Math.random().toString(36).slice(2);
    const closeBtn = h('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Close dialog' }, icon('close'));
    const dlg = h('dialog', { class: 'modal' + (wide ? ' wide' : ''), 'aria-labelledby': titleId },
      h('div', { class: 'modal-head' }, h('h2', { id: titleId, text: title }), closeBtn),
      h('div', { class: 'modal-body' }, body),
      actions.length ? h('div', { class: 'modal-foot' }, actions) : null
    );
    const close = () => { if (dlg.open) dlg.close(); };
    closeBtn.addEventListener('click', close);
    dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(); });
    document.body.appendChild(dlg);
    dlg.showModal();
    const first = dlg.querySelector('input:not([type=hidden]):not([readonly]), select, textarea');
    if (first) first.focus();
    return { el: dlg, close };
  }

  function confirmDialog({ title = 'Please confirm', message, confirmText = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
      let result = false;
      const ok = h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', text: confirmText });
      const cancel = h('button', { class: 'btn', type: 'button', text: 'Cancel' });
      const m = openModal({ title, body: h('p', { text: message }), actions: [cancel, ok], onClose: () => resolve(result) });
      ok.addEventListener('click', () => { result = true; m.close(); });
      cancel.addEventListener('click', () => m.close());
    });
  }

  // ---------- Forms ----------
  let fieldSeq = 0;
  function field({ label, name, type = 'text', required = false, value, options, hint, attrs = {}, placeholder }) {
    const id = 'f-' + name + '-' + (++fieldSeq);
    let control;
    if (type === 'select') {
      control = h('select', { class: 'select', id, name, required: required || null, ...attrs },
        (options || []).map((o) => h('option', { value: String(o.value), selected: String(o.value) === String(value ?? '') }, o.label)));
    } else if (type === 'textarea') {
      control = h('textarea', { class: 'textarea', id, name, required: required || null, placeholder, ...attrs });
      if (value !== undefined && value !== null) control.value = value;
    } else {
      control = h('input', { class: 'input', id, name, type, required: required || null, placeholder, ...attrs });
      if (value !== undefined && value !== null) control.value = value;
    }
    const hintId = hint ? id + '-hint' : null;
    if (hintId) control.setAttribute('aria-describedby', hintId);
    return h('div', { class: 'field' },
      h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, '*') : null),
      control,
      hint ? h('span', { class: 'hint', id: hintId, text: hint }) : null);
  }

  function formValues(form) {
    const out = {};
    new FormData(form).forEach((v, k) => { out[k] = typeof v === 'string' ? v.trim() : v; });
    return out;
  }

  function setBusy(btn, busy, busyText) {
    if (!btn) return;
    if (busy) {
      btn.dataset.label = btn.textContent;
      btn.setAttribute('aria-busy', 'true');
      btn.disabled = true;
      if (busyText) btn.textContent = busyText;
    } else {
      btn.removeAttribute('aria-busy');
      btn.disabled = false;
      if (btn.dataset.label && busyText) btn.textContent = btn.dataset.label;
    }
  }

  // Run an async submit once (prevents double submission) and show errors.
  async function submitOnce(form, btn, errorBox, fn) {
    if (form.dataset.submitting === '1') return;
    if (!form.reportValidity()) return;
    form.dataset.submitting = '1';
    setBusy(btn, true);
    if (errorBox) errorBox.replaceChildren();
    try {
      await fn();
    } catch (err) {
      if (errorBox) errorBox.replaceChildren(alertBox(err.message || 'Could not save.'));
      else toast(err.message || 'Could not save.', 'error');
    } finally {
      form.dataset.submitting = '0';
      setBusy(btn, false);
    }
  }

  function param(name) {
    return new URLSearchParams(location.search).get(name);
  }

  window.SG.ui = {
    h, mount, append, icon, brandMark,
    fmtDate, fmtDateTime, fmtNum, fmtQty, fmtMoney, todayISO, addDaysISO,
    STATUS_LABELS, ROLE_LABELS, statusBadge, stockBadge, badge, progressBar,
    loadingState, emptyState, errorState, alertBox, toast,
    openModal, confirmDialog, field, formValues, setBusy, submitOnce, param
  };
})();
