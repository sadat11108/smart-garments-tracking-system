/* Capacity & Delivery Planner: feasibility check plus capacity and calendar settings. */
(function () {
  'use strict';
  const { api, layout } = window.SG;
  const ui = window.SG.ui;
  const { h } = ui;
  const content = document.getElementById('content');
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  let user;
  let orders = [];
  let defaults = { daily_capacity: 500, weekly_off_days: '5' };
  let resultHost, capacityHost, calendarHost;

  layout.init().then(async (u) => {
    user = u;
    ui.mount(content, ui.loadingState('Loading planner...'));
    try {
      orders = (await api.get('/api/orders', { active: '1', limit: 500 })).orders;
    } catch (err) { ui.mount(content, ui.errorState(err, () => location.reload())); return; }
    renderShell();
    loadCapacity();
    loadCalendar();
  }).catch(layout.fail);

  function offNames(s) {
    const list = String(s || '').split(',').filter((x) => x !== '').map((n) => DAY_NAMES[Number(n)]);
    return list.length ? list.join(', ') : 'None';
  }

  function renderShell() {
    resultHost = h('div', { 'aria-live': 'polite' });
    capacityHost = h('div');
    calendarHost = h('div');

    const errorBox = h('div');
    const orderSel = h('select', { class: 'select', id: 'pl-order', name: 'order_id', required: true },
      h('option', { value: '', text: orders.length ? 'Select an active order' : 'No active orders' }),
      orders.map((o) => h('option', { value: String(o.id), selected: String(o.id) === ui.param('order') },
        o.order_number + ' · ' + o.buyer_name + ' · due ' + ui.fmtDate(o.due_date))));
    const itemSel = h('select', { class: 'select', id: 'pl-item', name: 'order_item_id' }, h('option', { value: '', text: 'Whole order' }));
    const start = h('input', { class: 'input', type: 'date', id: 'pl-start', name: 'start_date', value: ui.todayISO(), required: true });
    const cap = h('input', { class: 'input', type: 'number', id: 'pl-cap', name: 'daily_capacity', min: '1', step: '1', placeholder: 'Use configured capacity' });
    const others = h('input', { type: 'checkbox', id: 'pl-others', name: 'consider_other_orders', value: '1' });

    orderSel.addEventListener('change', loadItemsForOrder);
    async function loadItemsForOrder() {
      itemSel.replaceChildren(h('option', { value: '', text: 'Whole order' }));
      if (!orderSel.value) return;
      try {
        const { order } = await api.get('/api/orders/' + orderSel.value);
        order.items.forEach((i) => itemSel.appendChild(h('option', { value: String(i.id), text: i.product_name + ' (' + ui.fmtNum(i.remaining) + ' remaining)' })));
      } catch (_) { /* whole order still works */ }
    }

    const run = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Check feasibility' });
    const form = h('form', { class: 'form' },
      errorBox,
      h('div', { class: 'field' }, h('label', { for: 'pl-order' }, 'Order', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), orderSel),
      h('div', { class: 'field' }, h('label', { for: 'pl-item', text: 'Plan for' }), itemSel),
      h('div', { class: 'form-row' },
        h('div', { class: 'field' }, h('label', { for: 'pl-start' }, 'Planning start date', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), start),
        h('div', { class: 'field' }, h('label', { for: 'pl-cap', text: 'Daily capacity (pcs)' }), cap, h('span', { class: 'hint', text: 'Optional. Leave empty to use the capacity settings below.' }))),
      h('label', { class: 'check', for: 'pl-others' }, others,
        h('span', null, 'Account for other active orders due earlier', h('span', { class: 'xsmall muted', text: ' (they use capacity first)' }))),
      h('div', { class: 'form-actions' }, run));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!orderSel.value) { errorBox.replaceChildren(ui.alertBox('Select an order to plan.')); return; }
      ui.submitOnce(form, run, errorBox, async () => {
        ui.mount(resultHost, ui.loadingState('Calculating...'));
        try {
          const { plan } = await api.post('/api/planner/plan', {
            order_id: Number(orderSel.value),
            order_item_id: itemSel.value ? Number(itemSel.value) : null,
            start_date: start.value,
            daily_capacity: cap.value ? Number(cap.value) : null,
            consider_other_orders: others.checked
          });
          renderResult(plan);
        } catch (err) {
          ui.mount(resultHost, h('section', { class: 'card' }, ui.errorState(err)));
        }
      });
    });

    ui.mount(content,
      h('div', { class: 'page-head' },
        h('div', null, h('p', { class: 'muted', text: 'Check whether an order can be finished by its due date using remaining quantity, daily capacity and working days.' }))),
      h('div', { class: 'grid grid-sidebar' },
        h('div', { class: 'stack' },
          resultHost,
          h('section', { class: 'card', 'aria-labelledby': 'cap-title' },
            h('div', { class: 'card-head' }, h('h2', { id: 'cap-title', text: 'Production capacity' }),
              user.role === 'MANAGER' ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCapacityForm() }, ui.icon('plus'), 'Add period') : null),
            capacityHost)),
        h('div', { class: 'stack' },
          h('section', { class: 'card', 'aria-labelledby': 'plan-title' },
            h('div', { class: 'card-head' }, h('h2', { id: 'plan-title', text: 'Plan an order' })),
            h('div', { class: 'card-body' }, form)),
          h('section', { class: 'card', 'aria-labelledby': 'cal-title' },
            h('div', { class: 'card-head' }, h('h2', { id: 'cal-title', text: 'Factory calendar' }),
              user.role === 'MANAGER' ? h('button', { class: 'btn btn-sm', type: 'button', onclick: openCalendarForm }, ui.icon('plus'), 'Add date') : null),
            calendarHost))));

    ui.mount(resultHost, h('section', { class: 'card' }, ui.emptyState('No plan yet', 'Choose an order and select Check feasibility. The result explains every number it uses.')));

    if (orderSel.value) { loadItemsForOrder(); form.requestSubmit(); }
  }

  const RESULT_TEXT = {
    FEASIBLE: { title: 'Feasible', icon: '✓', text: 'The order can be completed by the due date under the configured assumptions.' },
    AT_RISK: { title: 'At risk', icon: '!', text: 'The order is not feasible by the due date under current assumptions.' },
    OVERDUE: { title: 'Overdue', icon: '!', text: 'The due date has already passed and quantity is still remaining.' },
    COMPLETE: { title: 'Production complete', icon: '✓', text: 'Nothing is left to produce for this scope.' }
  };

  function renderResult(p) {
    const r = RESULT_TEXT[p.result];
    const metric = (label, value, note) => h('div', { class: 'metric' },
      h('div', { class: 'metric-label', text: label }), h('div', { class: 'metric-value', text: value }), note ? h('div', { class: 'metric-note', text: note }) : null);
    const n = (x) => (x === null || x === undefined ? 'n/a' : ui.fmtNum(x));

    const workloadLabel = p.earlier_orders_quantity ? 'Workload (incl. earlier orders)' : 'Remaining quantity';
    ui.mount(resultHost,
      h('div', { class: 'result-banner result-' + p.result.toLowerCase() },
        h('span', { class: 'result-icon', 'aria-hidden': 'true', text: r.icon }),
        h('div', null,
          h('h2', { text: r.title + ': ' + p.order_number }),
          h('p', { class: 'small', text: r.text }),
          h('p', { class: 'xsmall muted', text: p.buyer_name + ' · ' + p.scope + ' · due ' + ui.fmtDate(p.inputs.due_date) + ' · planned from ' + ui.fmtDate(p.inputs.planning_start_date) }))),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', { text: 'Results' })),
        h('div', { class: 'card-body stack' },
          h('div', { class: 'metric-grid' },
            metric('Remaining Quantity', n(p.remaining_quantity) + ' pcs', n(p.produced_quantity) + ' of ' + n(p.ordered_quantity) + ' produced'),
            metric('Available Working Days', n(p.available_working_days), n(p.calendar.calendar_days) + ' calendar days'),
            metric('Daily Production Capacity', n(p.inputs.daily_capacity) + ' pcs', p.inputs.daily_capacity_source),
            metric('Required Daily Output', p.required_daily_output === null ? 'n/a' : n(p.required_daily_output) + ' pcs', 'to finish on the due date'),
            metric('Estimated Production Days', n(p.required_days), 'working days needed'),
            metric('Estimated Completion', p.estimated_completion_date ? ui.fmtDate(p.estimated_completion_date) : 'n/a', 'at the stated capacity')),
          h('div', null,
            h('h3', { class: 'small', text: 'How the numbers were calculated' }),
            h('p', { class: 'formula', text: 'Remaining Quantity = Ordered Quantity − Total Produced = ' + n(p.ordered_quantity) + ' − ' + n(p.produced_quantity) + ' = ' + n(p.remaining_quantity) }),
            p.earlier_orders_quantity ? h('p', { class: 'formula', text: workloadLabel + ' = ' + n(p.remaining_quantity) + ' + ' + n(p.earlier_orders_quantity) + ' = ' + n(p.workload_quantity) }) : null,
            h('p', { class: 'formula', text: 'Required Days = CEILING(' + n(p.workload_quantity) + ' / ' + n(p.inputs.daily_capacity) + ') = ' + n(p.required_days) }),
            p.available_working_days > 0
              ? h('p', { class: 'formula', text: 'Required Daily Output = CEILING(' + n(p.workload_quantity) + ' / ' + n(p.available_working_days) + ') = ' + n(p.required_daily_output) })
              : null,
            h('p', { class: 'formula', text: 'Feasible if Required Days (' + n(p.required_days) + ') ≤ Available Working Days (' + n(p.available_working_days) + ')' })),
          h('div', null,
            h('h3', { class: 'small', text: 'Why this result' }),
            h('ul', { class: 'reasons' }, p.reasons.map((x) => h('li', { text: x })))),
          h('div', null,
            h('h3', { class: 'small', text: 'Working calendar for this window' }),
            h('dl', { class: 'details' },
              dd('Calendar days', n(p.calendar.calendar_days)),
              dd('Working days', n(p.calendar.working_days)),
              dd('Weekly off days', n(p.calendar.weekly_off_days) + ' (' + p.weekly_off_names.join(', ') + ')'),
              dd('Holidays', n(p.calendar.holidays)),
              dd('Special working days', n(p.calendar.special_working_days))),
            p.calendar.holidays_in_window.length
              ? h('p', { class: 'small muted', style: { marginTop: '8px' }, text: 'Holidays: ' + p.calendar.holidays_in_window.map((x) => ui.fmtDate(x.date) + ' (' + x.description + ')').join('; ') })
              : null),
          p.earlier_orders.length ? h('div', null,
            h('h3', { class: 'small', text: 'Earlier-due orders using capacity first' }),
            h('ul', { class: 'reasons' }, p.earlier_orders.map((e) => h('li', { text: e.order_number + ': ' + ui.fmtNum(e.remaining) + ' pcs, due ' + ui.fmtDate(e.due_date) })))) : null,
          h('details', null,
            h('summary', { class: 'small strong', text: 'Assumptions' }),
            h('ul', { class: 'reasons small' }, p.assumptions.map((x) => h('li', { text: x }))))))
    );
  }

  function dd(label, value) { return h('div', null, h('dt', { text: label }), h('dd', { text: value })); }

  // ---------- Capacity periods ----------
  async function loadCapacity() {
    ui.mount(capacityHost, ui.loadingState());
    try {
      const data = await api.get('/api/capacity');
      defaults = data.defaults;
      const periods = data.periods;
      const note = h('div', { class: 'card-body' }, ui.alertBox(
        'When no period covers a date, the factory default is used: ' + ui.fmtNum(defaults.daily_capacity) + ' pcs/day, weekly off: ' + offNames(defaults.weekly_off_days) + '.', 'info'));
      if (!periods.length) { ui.mount(capacityHost, note); return; }
      ui.mount(capacityHost, note, h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', null, h('tr', null, ['From', 'To', 'Daily capacity', 'Weekly off', 'Notes', ''].map((t) => h('th', { scope: 'col', class: t === 'Daily capacity' ? 'num' : null, text: t })))),
        h('tbody', null, periods.map((p) => h('tr', null,
          h('td', { 'data-label': 'From', class: 'nowrap', text: ui.fmtDate(p.start_date) }),
          h('td', { 'data-label': 'To', class: 'nowrap', text: ui.fmtDate(p.end_date) }),
          h('td', { 'data-label': 'Capacity', class: 'num strong', text: ui.fmtNum(p.daily_capacity) + ' pcs' }),
          h('td', { 'data-label': 'Weekly off', text: offNames(p.weekly_off_days) }),
          h('td', { 'data-label': 'Notes', text: p.notes || '' }),
          h('td', { class: 'actions' }, user.role === 'MANAGER' ? [
            h('button', { class: 'btn btn-sm', type: 'button', text: 'Edit', 'aria-label': 'Edit period starting ' + p.start_date, onclick: () => openCapacityForm(p) }),
            h('button', { class: 'btn btn-sm btn-danger', type: 'button', text: 'Remove', 'aria-label': 'Remove period starting ' + p.start_date, onclick: () => removeCapacity(p) })
          ] : null)))))));
    } catch (err) {
      ui.mount(capacityHost, ui.errorState(err, loadCapacity));
    }
  }

  function openCapacityForm(existing) {
    const errorBox = h('div');
    const off = String(existing ? existing.weekly_off_days : defaults.weekly_off_days).split(',');
    const form = h('form', { class: 'form', id: 'cap-form' },
      errorBox,
      h('div', { class: 'form-row' },
        ui.field({ label: 'Start date', name: 'start_date', type: 'date', required: true, value: existing ? existing.start_date : ui.todayISO() }),
        ui.field({ label: 'End date', name: 'end_date', type: 'date', required: true, value: existing ? existing.end_date : ui.addDaysISO(ui.todayISO(), 90) })),
      ui.field({ label: 'Daily production capacity (pcs)', name: 'daily_capacity', type: 'number', required: true, value: existing ? existing.daily_capacity : defaults.daily_capacity, attrs: { min: '1', step: '1' } }),
      h('fieldset', null, h('legend', { text: 'Weekly off days' }),
        h('div', { class: 'check-group' }, DAY_NAMES.map((d, i) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', name: 'off', value: String(i), checked: off.includes(String(i)) }), d)))),
      ui.field({ label: 'Notes', name: 'notes', value: existing ? existing.notes : '', attrs: { maxlength: '255' }, hint: 'For example: 3 sewing lines, 2 shifts' }));
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'cap-form', text: 'Save period' });
    const m = ui.openModal({ title: existing ? 'Edit capacity period' : 'Add capacity period', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => m.close() }), save] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const body = {
        start_date: fd.get('start_date'), end_date: fd.get('end_date'),
        daily_capacity: Number(fd.get('daily_capacity')), notes: fd.get('notes') || null,
        weekly_off_days: fd.getAll('off').join(',')
      };
      if (body.end_date < body.start_date) { errorBox.replaceChildren(ui.alertBox('End date cannot be before start date.')); return; }
      if (fd.getAll('off').length === 7) { errorBox.replaceChildren(ui.alertBox('At least one day must be a working day.')); return; }
      ui.submitOnce(form, save, errorBox, async () => {
        if (existing) await api.put('/api/capacity/' + existing.id, body);
        else await api.post('/api/capacity', body);
        ui.toast('Capacity period saved', 'success');
        m.close();
        loadCapacity();
      });
    });
  }

  async function removeCapacity(p) {
    const ok = await ui.confirmDialog({ title: 'Remove capacity period', message: 'Remove the period ' + ui.fmtDate(p.start_date) + ' to ' + ui.fmtDate(p.end_date) + '? Dates in it will use the factory default.', confirmText: 'Remove', danger: true });
    if (!ok) return;
    try { await api.del('/api/capacity/' + p.id); ui.toast('Period removed', 'success'); loadCapacity(); }
    catch (err) { ui.toast(err.message, 'error'); }
  }

  // ---------- Calendar ----------
  async function loadCalendar() {
    ui.mount(calendarHost, ui.loadingState());
    try {
      const { days } = await api.get('/api/calendar', { from: ui.addDaysISO(ui.todayISO(), -30) });
      if (!days.length) {
        ui.mount(calendarHost, ui.emptyState('No holidays or special days', 'Add public holidays, factory closures or extra working days.'));
        return;
      }
      ui.mount(calendarHost, h('ul', { class: 'list' }, days.map((d) => h('li', null,
        h('div', { class: 'list-main' },
          h('span', { class: 'list-title', text: ui.fmtDate(d.calendar_date) }),
          h('span', { class: 'list-sub', text: d.description || '' })),
        h('div', { class: 'page-actions' },
          d.day_type === 'HOLIDAY' ? ui.badge('Holiday', 'danger') : ui.badge('Working day', 'ok'),
          user.role === 'MANAGER' ? h('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove ' + d.calendar_date, onclick: () => removeDay(d) }, ui.icon('trash')) : null)))));
    } catch (err) {
      ui.mount(calendarHost, ui.errorState(err, loadCalendar));
    }
  }

  function openCalendarForm() {
    const errorBox = h('div');
    const form = h('form', { class: 'form', id: 'cal-form' },
      errorBox,
      ui.field({ label: 'Date', name: 'calendar_date', type: 'date', required: true }),
      ui.field({ label: 'Type', name: 'day_type', type: 'select', value: 'HOLIDAY', options: [
        { value: 'HOLIDAY', label: 'Holiday or closure (no production)' },
        { value: 'WORKING', label: 'Special working day (normally a weekly off)' }] }),
      ui.field({ label: 'Description', name: 'description', attrs: { maxlength: '150' }, placeholder: 'e.g. Victory Day' }));
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'cal-form', text: 'Save date' });
    const m = ui.openModal({ title: 'Add calendar date', body: form, actions: [h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => m.close() }), save] });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      ui.submitOnce(form, save, errorBox, async () => {
        await api.post('/api/calendar', ui.formValues(form));
        ui.toast('Calendar updated', 'success');
        m.close();
        loadCalendar();
      });
    });
  }

  async function removeDay(d) {
    const ok = await ui.confirmDialog({ title: 'Remove date', message: 'Remove ' + ui.fmtDate(d.calendar_date) + ' from the factory calendar?', confirmText: 'Remove', danger: true });
    if (!ok) return;
    try { await api.del('/api/calendar/' + d.id); ui.toast('Date removed', 'success'); loadCalendar(); }
    catch (err) { ui.toast(err.message, 'error'); }
  }
})();
