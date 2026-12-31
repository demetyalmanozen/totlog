/*
 * TotLog storage + wording.
 *
 * Entry shapes (all times are ISO strings):
 *   sleep    { id, type, start, end }            end is null while a nap is going on
 *   feeding  { id, type, start, kind: 'bottle', amount, unit: 'oz' | 'ml', milk: 'formula' | 'breast milk' }
 *            { id, type, start, kind: 'breast', side: 'left' | 'right' | 'both', minutes }
 *   diaper   { id, type, start, kind: 'wet' | 'dirty' | 'both' }
 */
(function () {
  'use strict';

  const TotLog = (window.TotLog = window.TotLog || {});
  const KEY = 'totlog.v1';
  const UNREAD_KEY = 'totlog.v1.unread';
  const PREVIOUS_KEY = 'totlog.v1.before-figma';
  const MIN = 60 * 1000;
  const baseline = TotLog.baseline;
  // CC0 photo, Wikimedia Commons "Baby lying on white towel.jpg", cropped square.
  const SAMPLE_PHOTO = baseline.baby(baseline.designDay).photo;

  /* ---------- Sample data ---------- */

  function makeId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  // `origin` says whether the fixed Figma figures may be shown: not after "Clear all data".
  // `anchor` is the day that stands for Figma's January 21.
  const startOfToday = () => new Date().setHours(0, 0, 0, 0);
  const sampleData = (anchor = startOfToday()) =>
    ({ origin: 'figma', anchor, baby: baseline.baby(anchor), entries: baseline.entries(anchor) });

  // A nap that crosses midnight counts on the day it ended.
  const dayOf = (e) => new Date(e.type === 'sleep' && e.end ? e.end : e.start).setHours(0, 0, 0, 0);

  // Entries as comparable text, ignoring ids and order.
  const fingerprint = (entries) => entries
    .map((e) => Object.keys(e).filter((k) => k !== 'id').sort().map((k) => k + '=' + e[k]).join())
    .sort()
    .join(';');
  const onDay = (entries, day, type) => entries.filter((e) => e.type === type && dayOf(e) === day);

  /* ---------- Reading and writing ---------- */

  let persistent = true;
  const listeners = new Set();

  function isEntry(e) {
    return !!e && typeof e.id === 'string' &&
      ['sleep', 'feeding', 'diaper'].includes(e.type) &&
      !Number.isNaN(Date.parse(e.start));
  }

  function read() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (err) {
      persistent = false;
      return null;
    }
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.baby || !Array.isArray(parsed.entries)) throw new Error('shape');
      return {
        origin: parsed.origin,
        anchor: parsed.anchor || baseline.designDay, // saved while the sample was dated January 2026
        baby: parsed.baby,
        entries: parsed.entries.filter(isEntry),
      };
    } catch (err) {
      // Keep whatever was there instead of overwriting it with the sample.
      try { localStorage.setItem(UNREAD_KEY, raw); } catch (e) { /* storage full */ }
      return null;
    }
  }

  function write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      persistent = true;
    } catch (err) {
      persistent = false; // Private mode or full storage: carry on in memory.
    }
  }

  function commit() {
    write();
    listeners.forEach((fn) => fn());
  }

  let data = read();
  if (data && !data.origin) {
    // Saved before the fixed Figma sample: keep a copy, then start from the sample.
    try { localStorage.setItem(PREVIOUS_KEY, JSON.stringify(data)); } catch (err) { /* storage full */ }
    data = null;
  }
  if (!data) {
    data = sampleData();
    write();
  }
  // A sample with untouched entries moves on to today and yesterday. Once anything is
  // logged, edited or deleted, every date stays as it is.
  if (data.origin === 'figma' && data.anchor !== startOfToday() &&
      fingerprint(data.entries) === fingerprint(baseline.entries(data.anchor))) {
    const next = sampleData();
    if (data.baby.birthDate !== baseline.baby(data.anchor).birthDate) next.baby = data.baby;
    else next.baby = Object.assign({}, data.baby, { birthDate: next.baby.birthDate });
    data = next;
    write();
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    const next = read();
    if (next) {
      data = next;
      listeners.forEach((fn) => fn());
    }
  });

  // A finished nap is "latest" by when it ended; everything else by when it started.
  const sortTime = (e) => Date.parse(e.type === 'sleep' && e.end ? e.end : e.start);

  TotLog.store = {
    get baby() { return data.baby; },
    get persistent() { return persistent; },
    get anchor() { return data.anchor || startOfToday(); },

    list(type) {
      return data.entries
        .filter((e) => !type || e.type === type)
        .sort((a, b) => sortTime(b) - sortTime(a));
    },
    get(id) { return data.entries.find((e) => e.id === id) || null; },
    latest(type) {
      // Sample entries later today than the clock don't count as the latest yet.
      const list = this.list(type);
      return (type === 'sleep' && this.napInProgress()) || list.find((e) => sortTime(e) <= Date.now()) || list[0] || null;
    },
    napInProgress() {
      return data.entries.find((e) => e.type === 'sleep' && !e.end) || null;
    },

    add(entry) {
      const saved = Object.assign({}, entry, { id: makeId() });
      data.entries.push(saved);
      commit();
      return saved;
    },
    // Replaces the entry, so switching bottle to breast leaves no stale fields.
    update(id, entry) {
      const saved = Object.assign({}, entry, { id });
      data.entries = data.entries.map((e) => (e.id === id ? saved : e));
      commit();
      return saved;
    },
    remove(id) {
      data.entries = data.entries.filter((e) => e.id !== id);
      commit();
    },

    // name, birthDate, sex, photo (a data: URL, or '' for none)
    updateBaby(patch) {
      data.baby = Object.assign({}, data.baby, patch);
      commit();
    },

    snapshot() { return JSON.stringify(data); },
    restore(snapshot) { data = JSON.parse(snapshot); commit(); },
    resetSample() { data = sampleData(); commit(); },
    // Removes every log. The child's profile stays.
    clearAll() { data = { origin: 'empty', anchor: data.anchor, baby: data.baby, entries: [] }; commit(); },
    // True while that day's entries of one kind are still exactly the Figma ones.
    matchesSample(day, type) {
      return data.origin === 'figma' &&
        fingerprint(onDay(data.entries, day, type)) === fingerprint(onDay(baseline.entries(data.anchor), day, type));
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };

  /* ---------- Wording (shared by Home now, and Voice Log's "Saved" state later) ---------- */

  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  const format = (TotLog.format = {
    firstName() {
      return String((TotLog.store.baby.name || '')).split(' ')[0] || 'Your baby';
    },
    hasPhoto(photo) {
      return photo === SAMPLE_PHOTO || String(photo || '').startsWith('data:image/');
    },

    duration(ms) {
      const total = Math.max(0, Math.round(ms / MIN));
      if (total < 1) return 'under 1 min';
      const h = Math.floor(total / 60);
      const m = total % 60;
      return [h ? h + ' hr' : '', m ? m + ' min' : ''].filter(Boolean).join(' ');
    },

    ago(iso) {
      const ms = Date.now() - Date.parse(iso);
      if (ms < 2 * MIN) return 'just now';
      if (ms < 24 * 60 * MIN) return format.duration(ms) + ' ago';
      return plural(Math.floor(ms / (24 * 60 * MIN)), 'day') + ' ago';
    },

    clock(iso) {
      return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
        .replace(/[AP]M$/, (half) => half.toLowerCase())
        .replace(/\s/g, '\u00a0'); // keeps "2:10 pm" on one line
    },

    // "at 2:10 pm" within the last 24 hours, then "yesterday at 2:10 pm", "Dec 27 at 2:10 pm"
    at(iso) {
      const then = new Date(iso);
      const yesterday = new Date();
      const time = 'at\u00a0' + format.clock(iso);
      if (Date.now() - then < 24 * 60 * MIN) return time;
      yesterday.setDate(yesterday.getDate() - 1);
      if (then.toDateString() === yesterday.toDateString()) return 'yesterday ' + time;
      const date = then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return date.replace(' ', '\u00a0') + ' ' + time; // "Jan 21" stays on one line
    },

    age(birthDate) {
      const [y, m, d] = String(birthDate).split('-').map(Number);
      if (!y || !m || !d) return '';
      const now = new Date();
      let months = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m;
      if (now.getDate() < d) months -= 1;
      const weeksSince = (date) => Math.max(0, Math.floor((now - date) / (7 * 24 * 60 * MIN)));
      if (months < 1) return plural(weeksSince(new Date(y, m - 1, d)), 'week') + ' old';
      if (months < 24) {
        const weeks = Math.min(4, weeksSince(new Date(y, m - 1 + months, d)));
        return plural(months, 'month') + (weeks ? ' and ' + plural(weeks, 'week') : '') + ' old';
      }
      return plural(Math.floor(months / 12), 'year') + ' old';
    },

    // What happened, without when: "4 oz bottle"
    what(e) {
      if (e.type === 'sleep') {
        return e.end ? format.duration(Date.parse(e.end) - Date.parse(e.start)) + ' nap' : 'nap started';
      }
      if (e.type === 'feeding') {
        if (e.kind === 'bottle') return e.amount + ' ' + e.unit + ' bottle';
        const side = e.side === 'both' ? 'both sides' : e.side + ' side';
        return (e.minutes ? e.minutes + ' min ' : '') + 'breastfeed, ' + side;
      }
      return { wet: 'wet diaper', dirty: 'dirty diaper', both: 'wet and dirty diaper' }[e.kind];
    },

    // Full readable sentence part: "4 oz bottle just now"
    summary(e) {
      if (e.type === 'sleep' && e.end) return format.what(e) + ', woke ' + format.ago(e.end);
      return format.what(e) + ' ' + format.ago(e.start);
    },
  });
})();
