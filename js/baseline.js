/*
 * The original sample data, copied from the TotLog Figma screens. Amounts, clock times and
 * wording are fixed. Dates are placed so that Figma's January 21 is `today` (a local
 * midnight, in ms) and January 20 is yesterday. The app only ever works on copies.
 *
 * Figma's Trends and Overview figures don't all add up from its Timeline entries. By choice
 * they are shown as written, until an entry they cover is added, edited or deleted.
 */
(function () {
  'use strict';

  const TotLog = (window.TotLog = window.TotLog || {});

  // Figma's January `day`, at a local wall-clock time, moved so that January 21 is `today`.
  const at = (today, day, clock) => {
    const [h, m] = clock.split(':').map(Number);
    const d = new Date(today);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (21 - day), h, m).toISOString();
  };

  // 6 months and 1 week before `today`, as "2025-07-14" is before January 21, 2026.
  const birthDate = (today) => {
    const week = new Date(today);
    week.setDate(week.getDate() - 7);
    const birth = new Date(week.getFullYear(), week.getMonth() - 6, 1);
    const last = new Date(birth.getFullYear(), birth.getMonth() + 1, 0).getDate();
    const pad = (n) => String(n).padStart(2, '0');
    return `${birth.getFullYear()}-${pad(birth.getMonth() + 1)}-${pad(Math.min(week.getDate(), last))}`;
  };

  // "Timeline" frame, January 21 and 20. The 4:10 pm bottle on January 21 is left out: it is
  // what the Voice Log frames add, and the first Home frame still shows the 12:15 one.
  function entries(today) {
    const list = [];
    const add = (entry) => list.push(Object.assign({ id: 'figma-' + (list.length + 1) }, entry));
    const nap = (day, from, to, startDay) => add({ type: 'sleep', start: at(today, startDay || day, from), end: at(today, day, to) });
    const bottle = (day, clock, amount) =>
      add({ type: 'feeding', start: at(today, day, clock), kind: 'bottle', amount, unit: 'oz', milk: 'formula' });
    const diaper = (day, clock, kind) => add({ type: 'diaper', start: at(today, day, clock), kind });

    nap(21, '13:00', '14:10');
    bottle(21, '12:15', 2);
    diaper(21, '12:05', 'both');
    nap(21, '9:55', '10:40');
    bottle(21, '8:30', 4);
    diaper(21, '8:05', 'wet');
    nap(21, '4:30', '8:00');
    bottle(21, '4:10', 4);
    diaper(21, '4:05', 'wet');
    nap(21, '23:45', '4:00', 20);

    bottle(20, '16:10', 4);
    nap(20, '13:00', '14:00');
    bottle(20, '12:15', 4);
    diaper(20, '12:00', 'wet');
    nap(20, '9:55', '10:40');
    bottle(20, '8:30', 4);
    diaper(20, '8:05', 'wet');
    nap(20, '4:30', '7:45');
    bottle(20, '4:10', 4);
    diaper(20, '4:05', 'wet');
    nap(20, '23:45', '4:00', 19);
    return list;
  }

  // "Overview-Trends" frame. `bars` are [bottom, top] pixel heights for January 13 to 20 (the eight days before `today`),
  // measured by eye; `scale` turns them into the units of the calculated bars, from January 20.
  const trends = {
    sleep: {
      bars: [[75, 21], [83, 25], [66, 19], [83, 13], [75, 29], [83, 25], [66, 19], [83, 13]],
      scale: 750 / 96, // minutes
      current: { nap: 150, night: 600, total: 750 },
      averages: { nap: 180, night: 630, total: 810 },
    },
    feeding: {
      bars: [[58, 22], [50, 24], [34, 40], [50, 36], [50, 54], [58, 50], [40, 45], [50, 46]],
      scale: 6 / 96, // feedings
      current: { nursing: 3, minutes: 30, bottles: 3, ounces: 17, intake: 24 },
      currentText: { nursing: '3 sessions, 30 mins', bottles: '3 times, 17 oz total' },
      averages: { nursing: 3, minutes: 32, bottles: 3, ounces: 20, intake: 28 },
      averageText: { nursing: '3x/day, 32 mins', bottles: '3x/day, 20 oz total' },
    },
    diaper: {
      bars: [[65, 31], [83, 24], [65, 47], [74, 29], [74, 29], [83, 24], [65, 31], [65, 38]],
      scale: 8 / 103, // diapers
      current: { wet: 5, dirty: 0, mixed: 3, total: 8 },
      averages: { wet: 4, dirty: 2, mixed: 4, total: 8 },
    },
  };

  TotLog.baseline = {
    // "Profile" frames. The name keeps the last initial shown on Home.
    baby: (today) => ({ name: 'Hazel B.', sex: 'female', birthDate: birthDate(today), photo: 'assets/sample-baby.jpg' }),
    entries,
    designDay: new Date(2026, 0, 21).getTime(), // the date written in the Figma screens
    trends,
    // "Overview-OverviewOfToday" frames. They have no Diaper text.
    story: 'Today’s sleep has looked a little different for Hazel, with shorter naps and a few more wake-ups. ' +
      'At 6 months, this fits well with normal teething and a common sleep regression phase, while her feedings ' +
      'are still on track for her. This kind of shift is very typical and usually temporary.',
    tipsTitle: 'Sleep tips for 6-month-olds',
    sections: {
      sleep: 'Hazel slept for about 13 hours today in total, with 3 naps and a few extra night wake-ups. ' +
        'This is still within a typical range for her age.',
      feeding: 'Hazel had 6 feedings in the last 24 hours. That’s close to her usual pattern and is appropriate ' +
        'for a 6-month-old.',
    },
  };
})();
