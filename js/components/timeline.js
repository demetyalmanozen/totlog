/*
 * Timeline, after the Figma Timeline frame: week buttons, then one card per day, newest first.
 * A nap belongs to the day it ended. Tapping a row opens the same edit sheet Home uses.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, format, home } = TotLog;

  const MIN_WEEKS = 4;
  const TILE = { sleep: 'tile-sleep', feeding: 'tile-feeding', diaper: 'tile-diaper' };

  let root = null;
  let selected = null;     // start of the chosen week; null follows the current one
  const rows = new Map();  // by entry id, so the row that opened the sheet can take focus back

  const $ = (selector) => root.querySelector(selector);

  // Midnight on the Sunday that starts the week, `offset` weeks away.
  function weekStart(time, offset) {
    const d = new Date(time);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay() + 7 * (offset || 0)).getTime();
  }

  const short = (date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  function weekLabel(start) {
    const last = new Date(start);
    last.setDate(last.getDate() + 6);
    return `${short(new Date(start))}\u2009–\u2009${short(last)}`; // thin spaces fit four weeks across a phone
  }

  function dayLabel(date) {
    const options = { month: 'long', day: 'numeric' };
    if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
    return date.toLocaleDateString('en-US', options);
  }

  const dayOf = (e) => new Date(e.type === 'sleep' && e.end ? e.end : e.start);

  function sentence(e) {
    const name = format.firstName();
    if (e.type === 'sleep') {
      return e.end ? `${name} slept ${format.duration(Date.parse(e.end) - Date.parse(e.start))}` : `${name} is sleeping`;
    }
    if (e.type === 'diaper') {
      return `${name} had a ${{ wet: 'wet', dirty: 'dirty', both: 'wet & dirty' }[e.kind]} diaper`;
    }
    if (e.kind === 'bottle') return `${name} had ${e.amount} ${e.unit} of ${e.milk || 'formula'}`;
    const side = e.side === 'both' ? 'both sides' : `${e.side} side`;
    return `${name} breastfed${e.minutes ? ` for ${e.minutes} min` : ''}, ${side}`;
  }

  function when(e) {
    if (e.type !== 'sleep') return format.clock(e.start);
    return e.end ? `${format.clock(e.start)} – ${format.clock(e.end)}` : `Since ${format.clock(e.start)}`;
  }

  function row(entry) {
    let li = rows.get(entry.id);
    if (!li) {
      li = document.createElement('li');
      li.innerHTML = `
        <button type="button" class="entry" data-id="${entry.id.replace(/[^\w-]/g, '')}">
          <span class="entry-icon"><span class="tile-icon"></span></span>
          <span class="entry-text"><span></span><span></span></span>
          <span class="sr-only">, edit</span>
          <svg class="icon entry-go" aria-hidden="true"><use href="#i-chevron"/></svg>
        </button>`;
      rows.set(entry.id, li);
    }
    li.querySelector('.tile-icon').className = `tile-icon ${TILE[entry.type]}`;
    const [what, time] = li.querySelector('.entry-text').children;
    what.textContent = sentence(entry);
    time.textContent = when(entry);
    return li;
  }

  // The last four weeks up to today, plus any older week that has entries.
  function renderWeeks(current, entries) {
    const logged = entries.map((e) => weekStart(dayOf(e))).filter((start) => start <= current);
    const recent = Array.from({ length: MIN_WEEKS }, (_, i) => weekStart(current, -i));
    const starts = Array.from(new Set(logged.concat(recent))).sort((a, b) => a - b);
    const chosen = selected === null || !starts.includes(selected) ? current : selected;
    const bar = $('.weeks');
    const key = starts.join();
    if (bar.dataset.key !== key) {
      bar.dataset.key = key;
      bar.innerHTML = starts.map((start) =>
        `<button type="button" class="week" data-week="${start}">${weekLabel(start)}</button>`).join('');
    }
    Array.from(bar.children).forEach((button) => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.week) === chosen));
    });
    return chosen;
  }

  function render() {
    if (!root) return;
    const entries = store.list();
    const chosen = renderWeeks(weekStart(Date.now()), entries);

    const days = new Map();
    entries.forEach((entry) => {
      const date = dayOf(entry);
      if (weekStart(date) !== chosen) return;
      const key = date.toDateString();
      if (!days.has(key)) days.set(key, { date, entries: [] });
      days.get(key).entries.push(entry);
    });

    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const list = $('.days');
    list.textContent = '';
    days.forEach(({ date, entries: logged }) => {
      const section = document.createElement('section');
      section.className = 'day';
      section.innerHTML = '<h3></h3><ul></ul>';
      section.firstChild.textContent = dayLabel(date);
      logged.forEach((entry) => section.lastChild.appendChild(row(entry)));
      list.appendChild(section);
    });
    if (focused && focused.isConnected) focused.focus({ preventScroll: true });
    $('[data-empty]').hidden = days.size > 0;

    const kept = new Set(entries.map((e) => e.id));
    rows.forEach((li, id) => { if (!kept.has(id)) rows.delete(id); });
  }

  // Keeps the chosen week in sight when there are more than fit.
  function reveal() {
    const button = $('.week[aria-pressed="true"]');
    const bar = $('.weeks');
    if (button) bar.scrollLeft = button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2;
  }

  // Opening the tab starts on the current week.
  function activate() {
    selected = null;
    render();
    reveal();
  }

  function mount(element) {
    root = element;
    root.innerHTML = `
      <h2 class="sr-only" tabindex="-1">Timeline</h2>
      <div class="weeks" role="group" aria-label="Week"></div>
      <div class="days"></div>
      <p class="days-empty" data-empty hidden>Nothing logged this week.</p>`;

    root.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.week) {
        const start = Number(button.dataset.week);
        selected = start === weekStart(Date.now()) ? null : start;
        render();
        reveal();
        return;
      }
      const entry = store.get(button.dataset.id);
      if (entry) home.openSheet(entry.type, entry, button);
    });

    store.subscribe(render);
    render();
    setInterval(render, 60 * 1000);
    document.addEventListener('visibilitychange', render);
  }

  TotLog.timeline = { mount, activate };
})();
