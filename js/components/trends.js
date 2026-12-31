/*
 * Trends & Numbers, after the Figma frame "Overview-Trends": for Sleep, Feeding and Diaper,
 * eight days of stacked bars, then the latest day's figures beside the average of earlier days.
 * A day with nothing logged is simply left empty.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { summary } = TotLog;

  const round = (n) => Math.round(n * 2) / 2; // nearest half
  const hours = (minutes) => `${Math.round(minutes / 6) / 10} hrs`;
  const times = (n) => `${round(n)} ${round(n) === 1 ? 'time' : 'times'}`;
  const date = (day) => new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // `bars` are [bottom, top] per day. `rows` are [label, average label, value(figures)].
  const CHARTS = [
    {
      type: 'sleep',
      title: 'Sleep',
      legend: ['Night', 'Naps'],
      bars: (f) => [f.night, f.nap],
      spoken: (f) => `night ${hours(f.night)}, naps ${hours(f.nap)}`,
      rows: [['Nap', 'Average Nap', (f) => hours(f.nap)], ['Night Sleep', 'Average Night Sleep', (f) => hours(f.night)]],
      total: ['Total Sleep', 'Average Total Sleep', (f) => hours(f.total)],
    },
    {
      type: 'feeding',
      title: 'Feeding',
      legend: ['Bottles', 'Nursing'],
      bars: (f) => [f.bottles, f.nursing],
      spoken: (f) => `bottles ${times(f.bottles)}, nursing ${times(f.nursing)}`,
      rows: [
        ['Nursing', 'Average nursing', (f) => `${times(f.nursing)}, ${Math.round(f.minutes)} min`, 'nursing'],
        ['Bottles', 'Average Bottles', (f) => `${times(f.bottles)}, ${round(f.ounces)} oz`, 'bottles'],
      ],
      total: ['Total intake', 'Average Intake', (f) => `${round(f.intake)} oz`],
    },
    {
      type: 'diaper',
      title: 'Diaper',
      legend: ['Wet', 'Dirty or mixed'],
      bars: (f) => [f.wet, f.dirty + f.mixed],
      spoken: (f) => `wet ${round(f.wet)}, dirty ${round(f.dirty)}, mixed ${round(f.mixed)}`,
      rows: [
        ['Wet', 'Average Wet', (f) => round(f.wet)],
        ['Dirty', 'Average Dirty', (f) => round(f.dirty)],
        ['Mixed', 'Average Mixed', (f) => round(f.mixed)],
      ],
      total: ['Total Diapers', 'Average Total Diapers', (f) => round(f.total)],
    },
  ];

  let root = null;

  function chart(spec, week) {
    const { days, current, averages, averageText } = week;
    const values = days.map((d) => d.bars || (d.figures ? spec.bars(d.figures) : [0, 0]));
    const max = Math.max(1, ...values.map(([a, b]) => a + b));
    const pct = (n) => (n / max) * 100;
    // `written` is Figma's own phrasing for a row, where it differs from the calculated one.
    const value = (figures, written, format, key) =>
      (written && written[key]) || (figures ? format(figures) : '—');
    const line = ([label, usual, format, key], extra) => `
      <div class="stat${extra || ''}">
        <p>${label}: ${value(current.figures, current.text, format, key)}</p>
        <p>${usual}: ${value(averages, averageText, format, key)}</p>
      </div>`;
    const spoken = (d) => (d.figures ? spec.spoken(d.figures) : d.designed ? 'sample chart bar, no figures' : 'nothing logged');

    return `
      <section class="trend" aria-labelledby="trend-${spec.type}">
        <div class="panel">
          <h3 class="fold" id="trend-${spec.type}">
            <span class="tile"><span class="tile-icon tile-${spec.type}"></span></span>
            <span>${spec.title}</span>
          </h3>
          <div class="chart" aria-hidden="true">
            ${values.map(([bottom, top], i) => `
              <div class="chart-day">
                <div class="chart-bar"><i style="height:${pct(top)}%"></i><i style="height:${pct(bottom)}%"></i></div>
                <span>${date(days[i].day)}</span>
              </div>`).join('')}
          </div>
          <p class="legend" aria-hidden="true"><span>${spec.legend[0]}</span><span>${spec.legend[1]}</span></p>
          <ul class="sr-only">
            ${days.map((d) => `<li>${date(d.day)}: ${spoken(d)}</li>`).join('')}
          </ul>
          <p class="stat-day">${week.isToday ? 'Today so far' : date(week.day)}, beside earlier days</p>
          ${spec.rows.map((row) => line(row)).join('')}
          ${line(spec.total, ' stat-total')}
        </div>
      </section>`;
  }

  function render() {
    if (!root) return;
    root.innerHTML = CHARTS.map((spec) => chart(spec, summary.week(spec.type))).join('');
  }

  function mount(element) {
    root = element;
    render();
  }

  TotLog.trends = { mount, render };
})();
