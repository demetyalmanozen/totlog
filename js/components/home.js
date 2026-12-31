/*
 * Home, after the Figma frame "Homepage-withoutPhoto".
 * Each card shows the latest entry; tapping anywhere on it logs a new one. Editing is in Timeline.
 * Also holds the sheet used to log or edit an entry.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, format } = TotLog;

  const TYPES = {
    sleep: { empty: ['No nap logged yet', 'Tap Sleep to add one'], add: 'Log a nap', edit: 'Edit nap' },
    feeding: { empty: ['No feeding logged yet', 'Tap Feeding to add one'], add: 'Log a feeding', edit: 'Edit feeding' },
    diaper: { empty: ['No diaper logged yet', 'Tap Diaper to add one'], add: 'Log a diaper', edit: 'Edit diaper' },
  };
  const ORDER = ['sleep', 'feeding', 'diaper'];
  const AMOUNT = {
    oz: { step: 0.5, min: 0.5, max: 12, start: 4 },
    ml: { step: 10, min: 10, max: 360, start: 120 },
  };
  const ML_PER_OZ = 29.57;
  const TOAST_MS = 9000;

  let root = null;
  let opener = null;
  let closing = null; // runs once when the open sheet closes
  let toastTimer = 0;
  let justLogged = null; // The row shown in bold, as in "Homepage-withoutPhoto-logged"

  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  /* ---------- Activity rows ---------- */

  // The two lines on the right of each row.
  function statusLines(type) {
    const e = store.latest(type);
    if (!e) return TYPES[type].empty;
    if (type === 'sleep') {
      if (!e.end) return [`Asleep since ${format.clock(e.start)}`, 'Tap Sleep to end nap'];
      return [
        `Last nap ended ${format.at(e.end)}`,
        `Duration: ${format.duration(Date.parse(e.end) - Date.parse(e.start))}`,
      ];
    }
    if (type === 'feeding') {
      const what = e.kind === 'bottle'
        ? `Bottle of ${e.amount} ${e.unit}${e.milk ? ' of ' + e.milk : ''}`
        : `Breastfed, ${e.side === 'both' ? 'both sides' : e.side + ' side'}`;
      return [what, `Started ${format.at(e.start)}`];
    }
    return [`Changed ${format.at(e.start)}`, { wet: 'Wet', dirty: 'Dirty', both: 'Wet & Dirty' }[e.kind]];
  }

  // Fills the existing buttons in place so keyboard focus survives each refresh.
  function render() {
    if (!root) return;
    root.querySelector('[data-name]').textContent = store.baby.name || 'Your baby';
    root.querySelector('[data-age]').textContent = format.age(store.baby.birthDate);
    root.querySelector('[data-date]').textContent =
      new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

    ORDER.forEach((type) => {
      const status = root.querySelector(`.status[data-type="${type}"]`);
      const lines = statusLines(type);
      status.querySelectorAll('[data-line]').forEach((line, i) => { line.textContent = lines[i]; });
      status.querySelector('.sr-only').textContent =
        type === 'sleep' && store.napInProgress() ? 'End nap' : TYPES[type].add;
      status.classList.toggle('is-new', justLogged === type);
    });

    const napping = !!store.napInProgress();
    const nap = root.querySelector('.log-button[data-type="sleep"]');
    nap.classList.toggle('is-active', napping);
    nap.setAttribute('aria-label', napping ? 'Sleep: end nap' : 'Sleep: log a nap');
    root.querySelector('[data-note]').hidden = store.persistent;
  }

  function mount(element) {
    root = element;
    root.innerHTML = `
      <div class="baby">
        <p class="baby-date" data-date></p>
        <h1 data-name></h1>
        <p class="baby-age" data-age></p>
      </div>
      <h2 class="section-title">Log activity</h2>
      <ul class="activities">
        ${ORDER.map((type) => `
          <li class="activity">
            <button type="button" class="log-button" data-type="${type}" aria-label="${capital(type)}: ${TYPES[type].add.toLowerCase()}">
              <span class="log-label log-label-${type}"></span>
            </button>
            <button type="button" class="status" data-type="${type}">
              <span data-line></span>
              <span data-line></span>
              <span class="sr-only"></span>
            </button>
          </li>`).join('')}
      </ul>
      <button type="button" class="customize" data-customize>Customize</button>
      <p class="note" data-note hidden>This browser isn't saving data, so entries last until you close this tab.</p>`;

    root.addEventListener('click', (event) => {
      // The whole card logs, including the rim around its two buttons.
      const card = event.target.closest('.activity');
      const button = event.target.closest('button') || (card && card.querySelector('.log-button'));
      if (!button) return;
      const type = button.dataset.type;
      if (card) {
        const nap = type === 'sleep' && store.napInProgress();
        if (nap) endNap(nap);
        else openSheet(type, null, button);
      } else if (button.matches('[data-customize]')) {
        openPanel('Customize', "<p>Customizing this list isn't built yet.</p>", button);
      }
    });

    store.subscribe(render);
    render();
    setInterval(render, 30 * 1000);
    document.addEventListener('visibilitychange', render);
  }

  function endNap(nap) {
    const before = store.snapshot();
    justLogged = 'sleep';
    const saved = store.update(nap.id, Object.assign({}, nap, { end: new Date().toISOString() }));
    toast('Saved: ' + format.summary(saved), before);
  }

  /* ---------- Small panels from the top bar ---------- */

  function openSettings(from) {
    openPanel('Settings', `
      <p>Clear the logs, or put the original sample data back.</p>
      <button type="button" class="btn btn-quiet" data-reset>Reset Sample Data</button>`, from);
    document.querySelector('#sheet-layer [data-reset]').addEventListener('click', () => confirmReset(from));
  }

  function confirmReset(from) {
    const layer = document.getElementById('sheet-layer');
    openPanel('Reset data?', `
      <p><strong>Clear all data</strong> removes every log. The profile stays.</p>
      <p><strong>Restore original sample data</strong> brings back the sample logs and profile, and removes your changes.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-quiet" data-clear>Clear all data</button>
        <button type="button" class="btn btn-quiet" data-restore>Restore original sample data</button>
        <button type="button" class="btn btn-text" data-close>Cancel</button>
      </div>`, from, () => layer.classList.remove('is-card'));
    layer.classList.add('is-card');

    const run = (action, message) => () => {
      const before = store.snapshot();
      justLogged = null;
      action();
      closeSheet();
      toast(message, before);
    };
    layer.querySelector('[data-clear]').addEventListener('click', run(() => store.clearAll(), 'All logs cleared'));
    layer.querySelector('[data-restore]').addEventListener('click', run(() => store.resetSample(), 'Sample data is back'));
  }

  /* ---------- Saved message with Undo ---------- */

  function hideToast() {
    clearTimeout(toastTimer);
    document.getElementById('toast').textContent = '';
  }

  function toast(message, undoTo) {
    const slot = document.getElementById('toast');
    clearTimeout(toastTimer);
    slot.innerHTML = `
      <div class="toast">
        <span class="toast-check">${icon('check')}</span>
        <p>${escapeHtml(message)}</p>
        ${undoTo ? '<button type="button" class="btn btn-text">Undo</button>' : ''}
      </div>`;
    const undo = slot.querySelector('button');
    if (undo) {
      undo.addEventListener('click', () => {
        justLogged = null;
        store.restore(undoTo);
        toast('Undone');
        const target = root.hidden
          ? document.querySelector('.view:not([hidden]) h2[tabindex]')
          : root.querySelector('.log-button');
        if (target) target.focus({ preventScroll: true });
      });
      undo.addEventListener('focus', () => clearTimeout(toastTimer));
      undo.addEventListener('blur', () => { toastTimer = setTimeout(hideToast, TOAST_MS); });
    }
    toastTimer = setTimeout(hideToast, TOAST_MS);
  }

  /* ---------- Log / edit sheet ---------- */

  // "2026-12-30T14:05" in local time, the format datetime-local inputs use.
  function toLocalInput(time) {
    const d = new Date(time);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function choices(name, legend, options, selected) {
    return `
      <fieldset class="group" data-group="${name}">
        <legend>${legend}</legend>
        <div class="choices">
          ${options.map(([value, label]) => `
            <label><input type="radio" name="${name}" value="${value}"${value === selected ? ' checked' : ''}><span>${label}</span></label>`).join('')}
        </div>
      </fieldset>`;
  }

  function stepper(name, legend) {
    return `
      <div class="group" role="group" aria-label="${legend}" data-group="${name}">
        <div class="stepper">
          <button type="button" class="btn btn-quiet" data-step="${name}" data-by="-1" aria-label="Less">${icon('minus')}</button>
          <output data-output="${name}" aria-live="polite"></output>
          <button type="button" class="btn btn-quiet" data-step="${name}" data-by="1" aria-label="More">${icon('plus')}</button>
        </div>
      </div>`;
  }

  function timeField(name, label, time) {
    return `
      <div class="group" data-group="${name}">
        <label for="field-${name}">${label}</label>
        <input class="field" type="datetime-local" id="field-${name}" name="${name}" value="${toLocalInput(time)}" required>
      </div>`;
  }

  // `values` is what the form starts from: the entry being edited, or what Voice Log heard.
  function fieldsFor(type, entry, values, draft) {
    const now = Date.now();
    const start = (values && values.start) || (values && values.end ? Date.parse(values.end) - 30 * 60000 : now);
    if (type === 'sleep') {
      const isNew = !entry;
      const finished = !!(values && values.end);
      return `
        ${isNew ? choices('mode', 'Is the nap over?', [['now', 'Just falling asleep'], ['done', 'Nap is over']], finished ? 'done' : 'now') : ''}
        ${timeField('start', 'Fell asleep', start)}
        ${isNew || finished ? timeField('end', 'Woke up', finished ? values.end : now) : ''}`;
    }
    if (type === 'feeding') {
      return `
        ${choices('kind', 'Type', [['bottle', 'Bottle'], ['breast', 'Breast']], draft.kind)}
        ${stepper('amount', 'Bottle amount')}
        ${choices('milk', 'What was in it?', [['formula', 'Formula'], ['breast milk', 'Breast milk']], draft.milk)}
        ${choices('unit', 'Unit', [['oz', 'oz'], ['ml', 'ml']], draft.unit)}
        ${choices('side', 'Side', [['left', 'Left'], ['right', 'Right'], ['both', 'Both']], draft.side)}
        ${stepper('minutes', 'Minutes at the breast')}
        ${timeField('start', 'When', start)}`;
    }
    return `
      ${choices('kind', 'What was it?', [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both']], draft.kind)}
      ${timeField('start', 'When', start)}`;
  }

  function startingDraft(type, entry) {
    if (type === 'diaper') return { kind: (entry && entry.kind) || 'wet' };
    if (type !== 'feeding') return {};
    // A new feeding starts from the last one of each kind, so repeats are two taps.
    const past = store.list('feeding');
    const bottle = (entry && entry.kind === 'bottle' && entry) || past.find((e) => e.kind === 'bottle') || {};
    const breast = (entry && entry.kind === 'breast' && entry) || past.find((e) => e.kind === 'breast') || {};
    const unit = bottle.unit || 'oz';
    return {
      kind: (entry && entry.kind) || (past[0] || { kind: 'bottle' }).kind,
      unit,
      amount: bottle.amount || AMOUNT[unit].start,
      milk: bottle.milk || 'formula',
      side: breast.side || 'left',
      minutes: breast.minutes || 15,
    };
  }

  // Opens the sheet with a title and a body; everything behind it is inert until it closes.
  function openPanel(title, body, from, onClose) {
    const layer = document.getElementById('sheet-layer');
    opener = from;
    closing = onClose || null;
    hideToast();
    layer.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-head">
          <h2 id="sheet-title" tabindex="-1">${title}</h2>
          <button type="button" class="btn btn-icon" data-close aria-label="Close">${icon('close')}</button>
        </div>
        <div class="sheet-body">${body}</div>
      </div>`;
    layer.onclick = (event) => {
      if (event.target === layer || event.target.closest('[data-close]')) closeSheet();
    };
    layer.onkeydown = (event) => {
      if (event.key === 'Escape') closeSheet();
    };
    document.querySelectorAll('[data-shell]').forEach((el) => { el.inert = true; });
    layer.hidden = false;
    layer.querySelector('h2').focus({ preventScroll: true });
    return layer;
  }

  // options (from Voice Log): prefill = values heard but not saved yet; onSaved replaces the toast.
  function openSheet(type, entry, from, options) {
    const { prefill, onSaved } = options || {};
    const values = prefill || entry;
    const draft = startingDraft(type, values);
    const layer = openPanel(entry ? TYPES[type].edit : TYPES[type].add, `
      <form novalidate>
        ${fieldsFor(type, entry, values, draft)}
        <p class="hint" role="status" hidden></p>
        <div class="sheet-actions">
          <button type="submit" class="btn btn-primary">Save</button>
          ${entry && !prefill ? '<button type="button" class="btn btn-text" data-delete>Delete this entry</button>' : ''}
        </div>
      </form>`, from);

    const form = layer.querySelector('form');
    const hint = layer.querySelector('.hint');
    const group = (name) => form.querySelector(`[data-group="${name}"]`);
    let startTouched = !!prefill;

    function sync() {
      if (type === 'feeding') {
        const bottle = draft.kind === 'bottle';
        group('amount').hidden = group('unit').hidden = group('milk').hidden = !bottle;
        group('side').hidden = group('minutes').hidden = bottle;
        form.querySelector('[data-output="amount"]').textContent = `${draft.amount} ${draft.unit}`;
        form.querySelector('[data-output="minutes"]').textContent = `${draft.minutes} min`;
      }
      if (type === 'sleep' && !entry) {
        const done = form.elements.mode.value === 'done';
        group('end').hidden = !done;
        if (!startTouched) form.elements.start.value = toLocalInput(Date.now() - (done ? 45 * 60000 : 0));
      }
    }

    form.addEventListener('change', (event) => {
      const { name, value } = event.target;
      hint.hidden = true;
      if (name === 'start') startTouched = true;
      if (name === 'unit' && value !== draft.unit) {
        const next = AMOUNT[value];
        const raw = value === 'ml' ? draft.amount * ML_PER_OZ : draft.amount / ML_PER_OZ;
        draft.amount = clamp(Math.round(raw / next.step) * next.step, next.min, next.max);
      }
      if (['kind', 'unit', 'side', 'milk'].includes(name)) draft[name] = value;
      sync();
    });

    form.addEventListener('click', (event) => {
      const step = event.target.closest('[data-step]');
      if (step) {
        const by = Number(step.dataset.by);
        if (step.dataset.step === 'amount') {
          const { step: size, min, max } = AMOUNT[draft.unit];
          draft.amount = clamp(draft.amount + by * size, min, max);
        } else {
          draft.minutes = clamp(draft.minutes + by * 5, 5, 90);
        }
        sync();
      }
      if (event.target.closest('[data-delete]')) {
        const before = store.snapshot();
        justLogged = null;
        store.remove(entry.id);
        closeSheet();
        toast('Deleted: ' + format.what(entry), before);
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const result = buildEntry(type, entry, draft, form);
      if (result.hint) {
        hint.textContent = result.hint;
        hint.hidden = false;
        form.elements[result.field].focus();
        return;
      }
      const before = store.snapshot();
      justLogged = type;
      const saved = entry ? store.update(entry.id, result.entry) : store.add(result.entry);
      closeSheet();
      if (onSaved) onSaved(saved, before);
      else toast('Saved: ' + format.summary(saved), before);
    });

    sync();
  }

  function buildEntry(type, entry, draft, form) {
    const start = Date.parse(form.elements.start.value);
    const hasEnd = type === 'sleep' && form.elements.end && !group(form, 'end').hidden;
    const end = hasEnd ? Date.parse(form.elements.end.value) : null;
    const now = Date.now();

    if (Number.isNaN(start)) return { field: 'start', hint: 'Add a time to save this.' };
    if (start > now) return { field: 'start', hint: 'That time is later than now. Pick an earlier one.' };
    if (hasEnd) {
      if (Number.isNaN(end)) return { field: 'end', hint: 'Add a wake-up time to save this.' };
      if (end > now) return { field: 'end', hint: 'That wake-up time is later than now. Pick an earlier one.' };
      // A nap ended within the minute it began can still be re-saved.
      if (end < start || (end === start && !entry)) return { field: 'end', hint: 'The wake-up time needs to be after falling asleep.' };
    }

    const base = { type, start: new Date(start).toISOString() };
    if (type === 'sleep') return { entry: Object.assign(base, { end: hasEnd ? new Date(end).toISOString() : null }) };
    if (type === 'diaper') return { entry: Object.assign(base, { kind: draft.kind }) };
    if (draft.kind === 'bottle') {
      return { entry: Object.assign(base, { kind: 'bottle', amount: draft.amount, unit: draft.unit, milk: draft.milk }) };
    }
    return { entry: Object.assign(base, { kind: 'breast', side: draft.side, minutes: draft.minutes }) };
  }

  function group(form, name) {
    return form.querySelector(`[data-group="${name}"]`);
  }

  function closeSheet() {
    const layer = document.getElementById('sheet-layer');
    if (layer.hidden) return;
    layer.hidden = true;
    layer.textContent = '';
    document.querySelectorAll('[data-shell]').forEach((el) => { el.inert = false; });
    if (opener) opener.focus({ preventScroll: true });
    opener = null;
    const onClose = closing;
    closing = null;
    if (onClose) onClose();
  }

  // Lets Voice Log bold the row it just logged.
  function markLogged(type) {
    justLogged = type;
    render();
  }

  // Where Voice Log lands after its checkmark: the same message and Undo as a tapped entry.
  function showSaved(type, message, undoTo) {
    toast(message, undoTo);
    root.querySelector(`.status[data-type="${type}"]`).focus({ preventScroll: true });
  }

  TotLog.home = { mount, closeSheet, openPanel, openSheet, markLogged, showSaved, hideToast, openSettings, toast };
})();
