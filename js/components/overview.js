/*
 * Overview tab, after the Figma frames "Overview-OverviewOfToday-Sleep" and "-Feeding".
 * Two separate views switched at the top: Overview of Today (words only) and
 * Trends & Numbers (drawn by trends.js). Nothing is shared between their content.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, summary, home, trends } = TotLog;

  const SECTIONS = [
    { type: 'sleep', title: 'Sleep' },
    { type: 'feeding', title: 'Feeding' },
    { type: 'diaper', title: 'Diaper' },
  ];
  const VIEWS = [['today', 'Overview of<br>Today'], ['trends', 'Trends &amp;<br>Numbers']];

  let root = null;
  const open = { sleep: false, feeding: false, diaper: false };

  const $ = (selector) => root.querySelector(selector);

  function render() {
    if (!root) return;
    const story = summary.today();
    $('[data-story]').textContent = story.text;
    $('[data-tips]').textContent = story.tipsTitle;

    SECTIONS.forEach(({ type }) => {
      $(`[data-section="${type}"] [data-text]`).textContent = summary.section(type);
    });
    trends.render();
  }

  function show(view, moveFocus) {
    VIEWS.forEach(([name]) => {
      const tab = $(`#tab-${name}`);
      const on = name === view;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $(`#panel-${name}`).hidden = !on;
      if (on && moveFocus) tab.focus();
    });
    document.querySelector('.views').scrollTop = 0;
  }

  function toggle(button) {
    const type = button.dataset.toggle;
    open[type] = !open[type];
    button.setAttribute('aria-expanded', String(open[type]));
    $(`[data-section="${type}"]`).hidden = !open[type];
  }

  function openTips(from) {
    const story = summary.today();
    home.openPanel(story.tipsTitle, `
      <ul class="tips">${story.tips.map((tip) => `<li>${tip}</li>`).join('')}</ul>
      <p class="hint">General ideas, not medical advice. Your pediatrician knows your child best.</p>`, from);
  }

  function mount(element) {
    root = element;
    root.innerHTML = `
      <h2 class="sr-only" tabindex="-1">Overview</h2>
      <div class="panel story">
        <div class="switch" role="tablist" aria-label="Overview views">
          ${VIEWS.map(([name, label]) => `
            <button type="button" role="tab" id="tab-${name}" aria-controls="panel-${name}" data-view="${name}">${label}</button>`).join('')}
        </div>
        <div data-story-box>
          <p data-story></p>
          <p class="story-more">If you’d like gentle ideas, you can explore
            <button type="button" class="link" data-tips></button>.</p>
        </div>
      </div>
      <div id="panel-today" role="tabpanel" aria-labelledby="tab-today">
        ${SECTIONS.map(({ type, title }) => `
          <h3 class="fold-title">
            <button type="button" class="fold" data-toggle="${type}" aria-expanded="false" aria-controls="section-${type}">
              <span class="tile"><span class="tile-icon tile-${type}"></span></span>
              <span>${title}</span>
              <svg class="icon chevron" aria-hidden="true"><use href="#i-chevron"/></svg>
            </button>
          </h3>
          <div class="panel fold-body" id="section-${type}" data-section="${type}" hidden>
            <p data-text></p>
          </div>`).join('')}
      </div>
      <div id="panel-trends" role="tabpanel" aria-labelledby="tab-trends" hidden></div>`;

    trends.mount($('#panel-trends'));

    root.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const { view, toggle: fold } = button.dataset;
      if (view) {
        show(view);
        $('[data-story-box]').hidden = view !== 'today';
        root.classList.toggle('is-trends', view === 'trends');
      } else if (fold) toggle(button);
      else if (button.matches('[data-tips]')) openTips(button);
    });

    $('[role="tablist"]').addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const other = $('[role="tab"][aria-selected="false"]');
      other.click();
      other.focus();
    });

    store.subscribe(render);
    show('today');
    render();
    setInterval(render, 60 * 1000);
    document.addEventListener('visibilitychange', render);
  }

  TotLog.overview = { mount, render };
})();
