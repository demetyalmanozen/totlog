/*
 * TotLog daily summary.
 *
 *   TotLog.summary.today()          the age-aware narrative for Overview of Today
 *   TotLog.summary.section(type)    one or two sentences for the Sleep, Feeding or Diaper section
 *   TotLog.summary.week(type)       eight days of one kind for Trends & Numbers
 *
 * The narrative and section text are words only. Counts and totals belong to Trends & Numbers.
 * On the Figma sample's own days, its wording and figures (js/baseline.js) stand in until
 * an entry they cover changes.
 * Comparisons are against this child's own recent days, never a medical standard.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, format, baseline } = TotLog;
  const MIN = 60 * 1000;
  const DAYS = 8;          // days shown in a chart, as in the Figma frame "Overview-Trends"
  const SIMILAR = 0.15;    // within 15% of recent days reads as "about the same"
  const ML_PER_OZ = 29.57;

  /* ---------- Age ---------- */

  const AGES = [
    {
      upTo: 4,
      note: 'sleep and feeding come in short rounds around the clock, and no two days look quite alike.',
      tips: ['Watch for early sleepy cues such as yawning or looking away.', 'Keep nights dim and quiet, and days bright.', 'Put your baby down on their back, on a flat, clear sleep surface.'],
    },
    {
      upTo: 8,
      note: 'new skills like rolling and sitting, and sometimes teething, can shift naps and nights for a while.',
      tips: ['A short, repeated wind-down can help signal sleep.', 'Give plenty of floor time to practice new skills while awake.', 'Put your baby down on their back, on a flat, clear sleep surface.'],
    },
    {
      upTo: 12,
      note: 'crawling, pulling up and wanting you close can all show up in naps and nights.',
      tips: ['A calm, predictable goodbye can ease bedtime.', 'Practice standing and sitting back down during the day.', 'Keep the sleep space flat and clear.'],
    },
    {
      upTo: 18,
      note: 'naps often start to merge and appetite can vary from day to day.',
      tips: ['Let nap times move gradually when one starts to drop away.', 'Keep a familiar bedtime routine.', 'Offer meals and snacks at steady times.'],
    },
    {
      upTo: Infinity,
      note: 'big days can show up in both sleep and appetite.',
      tips: ['A steady bedtime routine helps after a busy day.', 'Offer simple choices, like which book to read.', 'Keep wake-up time fairly steady.'],
    },
  ];

  function months() {
    const [y, m, d] = String(store.baby.birthDate).split('-').map(Number);
    if (!y || !m || !d) return null;
    const now = new Date();
    return Math.max(0, (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0));
  }

  function ageInfo() {
    const age = months();
    if (age === null) return { label: '', note: '', tips: AGES[1].tips, tipsTitle: 'Gentle sleep tips' };
    const band = AGES.find((b) => age < b.upTo);
    const label = age < 1 ? 'In these first weeks' : `At ${age} month${age === 1 ? '' : 's'}`;
    return {
      label,
      note: band.note,
      tips: band.tips,
      tipsTitle: age < 1 ? 'Sleep tips for newborns' : `Sleep tips for ${age}-month-olds`,
    };
  }

  const firstName = () => TotLog.format.firstName();

  /* ---------- Days ---------- */

  const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0);
  const addDays = (day, n) => { const d = new Date(day); d.setDate(d.getDate() + n); return d.getTime(); };
  // A nap that crosses midnight counts on the day it ended.
  const dayOf = (e) => startOfDay(e.type === 'sleep' && e.end ? e.end : e.start);
  const on = (type, day) => store.list(type).filter((e) => dayOf(e) === day);
  const napping = () => store.napInProgress();

  // Today, or the latest day with anything logged so the page isn't blank first thing.
  function reference() {
    const today = startOfDay(Date.now());
    const days = store.list().map(dayOf).filter((day) => day <= today);
    const day = days.includes(today) || !days.length ? today : Math.max(...days);
    const isToday = day === today;
    let name = 'today';
    if (!isToday) {
      name = day === addDays(today, -1)
        ? 'yesterday'
        : 'on ' + new Date(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    }
    return { day, isToday, name };
  }

  /* ---------- Figma's own wording ---------- */

  // Written about Hazel, so it steps aside if the profile describes someone else.
  function sampleChild() {
    const { sex, birthDate } = store.baby;
    const original = baseline.baby(store.anchor);
    return firstName() === original.name.split(' ')[0] && sex === original.sex && birthDate === original.birthDate;
  }
  const asDesigned = (day, types) =>
    day === store.anchor && day === startOfDay(Date.now()) && // the wording says "today"
    sampleChild() && types.every((type) => store.matchesSample(day, type));

  /* ---------- Figures ---------- */

  const isNight = (e) => { const h = new Date(e.start).getHours(); return h >= 19 || h < 6; };
  const length = (e) => Math.max(0, Date.parse(e.end) - Date.parse(e.start));
  const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);
  const average = (list) => (list.length ? sum(list, (n) => n) / list.length : null);
  const ounces = (e) => (e.unit === 'ml' ? e.amount / ML_PER_OZ : e.amount) || 0;

  function figures(day) {
    const sleeps = on('sleep', day).filter((e) => e.end);
    const feeds = on('feeding', day);
    const diapers = on('diaper', day);
    const bottles = feeds.filter((e) => e.kind === 'bottle');
    const nursing = feeds.filter((e) => e.kind === 'breast');
    const kind = (k) => diapers.filter((e) => e.kind === k).length;
    const nap = sum(sleeps.filter((e) => !isNight(e)), length) / MIN;
    const night = sum(sleeps.filter(isNight), length) / MIN;
    return {
      day,
      sleep: sleeps.length ? { nap, night, total: nap + night } : null,
      feeding: feeds.length ? {
        bottles: bottles.length,
        ounces: sum(bottles, ounces),
        nursing: nursing.length,
        minutes: sum(nursing, (e) => e.minutes || 0),
        intake: sum(bottles, ounces),
      } : null,
      diaper: diapers.length ? { wet: kind('wet'), dirty: kind('dirty'), mixed: kind('both'), total: diapers.length } : null,
    };
  }

  // One kind's last DAYS days, ending on the latest day it was logged. Each day is
  // { day, figures, bars, text }: Figma's days carry fixed bar heights instead of figures,
  // except January 20, which has both. Averages use the earlier days that have figures.
  function week(type) {
    const today = startOfDay(Date.now());
    const logged = store.list(type).map(dayOf).filter((day) => day <= today);
    let end = logged.length ? Math.max(...logged) : today;
    // Figma's trends stop the day before its "today", which joins once it has been changed.
    if (end === store.anchor && store.matchesSample(end, type)) end = addDays(end, -1);
    const trendsStart = addDays(store.anchor, -DAYS);

    const design = baseline.trends[type];
    const lastDesigned = addDays(trendsStart, design.bars.length - 1);
    const days = Array.from({ length: DAYS }, (_, i) => {
      const day = addDays(end, i - DAYS + 1);
      const at = Math.round((day - trendsStart) / (24 * 60 * MIN));
      if (design.bars[at] && store.matchesSample(day, type)) {
        const last = day === lastDesigned;
        return {
          day,
          designed: true,
          bars: design.bars[at].map((height) => height * design.scale),
          figures: last ? design.current : null,
          text: last ? design.currentText : null,
        };
      }
      return { day, figures: figures(day)[type] };
    });

    const current = days[days.length - 1];
    let averages = null;
    let averageText = null;
    if (current.designed && current.figures && days.every((d) => store.matchesSample(d.day, type))) {
      averages = design.averages;
      averageText = design.averageText;
    } else {
      const known = days.slice(0, -1).map((d) => d.figures).filter(Boolean);
      if (known.length) {
        averages = Object.fromEntries(Object.keys(known[0]).map((key) => [key, average(known.map((f) => f[key]))]));
      }
    }
    return { day: end, isToday: end === today, days, current, averages, averageText };
  }

  /* ---------- Words ---------- */

  // 'less', 'more', 'same', or null when there is nothing to compare.
  function compare(value, usual) {
    if (value === null || usual === null || !usual) return null;
    if (value < usual * (1 - SIMILAR)) return 'less';
    if (value > usual * (1 + SIMILAR)) return 'more';
    return 'same';
  }

  const recent = (type, day) => store.list(type).filter((e) => dayOf(e) < day && dayOf(e) >= addDays(day, 1 - DAYS));

  // Average lengths and sizes, so a day that is only half over still compares fairly.
  function napTrend(day) {
    const naps = (list) => average(list.filter((e) => e.end && !isNight(e)).map(length));
    return compare(naps(on('sleep', day)), naps(recent('sleep', day)));
  }

  function bottleTrend(day) {
    const size = (list) => average(list.filter((e) => e.kind === 'bottle').map(ounces));
    return compare(size(on('feeding', day)), size(recent('feeding', day)));
  }

  const NAP_WORDS = { less: 'shorter than lately', more: 'longer than lately', same: 'much like recent days' };
  const BOTTLE_WORDS = { less: 'a little smaller than lately', more: 'a little bigger than lately', same: 'about their usual size' };
  const opening = (ref) => (ref.isToday ? 'So far today' : `Looking at ${ref.name.replace(/^on /, '')}`);

  function today() {
    const ref = reference();
    const name = firstName();
    const age = ageInfo();
    const nap = napTrend(ref.day);
    const bottle = bottleTrend(ref.day);
    const has = (type) => on(type, ref.day).length > 0;
    const sentences = [];

    if (!has('sleep') && !has('feeding') && !has('diaper')) {
      sentences.push(`Nothing is logged for ${name} yet. Whenever you add something, a short summary will appear here.`);
    } else if (nap) {
      sentences.push(`${opening(ref)}, ${name}’s naps ${ref.isToday ? 'have been' : 'were'} ${NAP_WORDS[nap]}.`);
    } else if (has('sleep')) {
      sentences.push(`${opening(ref)}, ${name} ${ref.isToday ? 'has had' : 'had'} some sleep logged.`);
    } else {
      sentences.push(`${opening(ref)}, there’s no sleep noted for ${name}.`);
    }

    if (bottle) sentences.push(`Bottles ${ref.isToday ? 'have been' : 'were'} ${BOTTLE_WORDS[bottle]}.`);
    else if (has('feeding')) sentences.push('Feedings are noted too.');

    if (age.note) sentences.push(`${age.label}, ${age.note}`);
    if (nap === 'less' || nap === 'more') sentences.push('A change like this is often temporary.');

    const designed = asDesigned(ref.day, ['sleep', 'feeding', 'diaper']) && !napping();

    return {
      text: designed ? baseline.story : sentences.join(' '),
      tipsTitle: designed ? baseline.tipsTitle : age.tipsTitle,
      tips: designed ? AGES[1].tips : age.tips, // the 6-month band
    };
  }

  function section(type) {
    const ref = reference();
    const name = firstName();
    const list = on(type, ref.day);
    const current = napping();

    if (type === 'sleep' && current) return `${name} is asleep now, since ${format.clock(current.start)}.`;
    if (baseline.sections[type] && asDesigned(ref.day, [type])) return baseline.sections[type];
    if (!list.length) return `Nothing noted here ${ref.isToday ? 'yet today' : ref.name}. That’s okay.`;

    if (type === 'sleep') {
      const trend = napTrend(ref.day);
      return trend ? `${name}’s naps ${ref.isToday ? 'have been' : 'were'} ${NAP_WORDS[trend]}.` : `${name}’s sleep has been noted.`;
    }
    if (type === 'feeding') {
      const bottles = list.some((e) => e.kind === 'bottle');
      const breast = list.some((e) => e.kind === 'breast');
      const how = bottles && breast ? 'bottles and breastfeeding' : bottles ? 'bottles' : 'breastfeeding';
      const trend = bottleTrend(ref.day);
      return `${name} ${ref.isToday ? 'has been' : 'was'} fed with ${how}.${trend ? ` Bottles ${ref.isToday ? 'have been' : 'were'} ${BOTTLE_WORDS[trend]}.` : ''}`;
    }
    const wet = list.some((e) => e.kind !== 'dirty');
    const dirty = list.some((e) => e.kind !== 'wet');
    return `${wet && dirty ? 'Both wet and dirty diapers have' : wet ? 'Wet diapers have' : 'Dirty diapers have'} been noted.`;
  }

  TotLog.summary = { today, section, week, isNight };
})();
