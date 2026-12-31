/*
 * App shell: mounts each tab, switches between them, opens the top bar panels
 * and runs the desktop frame toggle. Loaded last, after storage and components.
 *
 * Logging lives in components/home.js (log, edit, delete, Undo, Reset Sample Data)
 * and saving in storage.js.
 */
(function () {
  'use strict';

  const { store, format, home, voiceSheet, overview, timeline, profile } = window.TotLog;
  const $ = (id) => document.getElementById(id);
  const TABS = ['home', 'overview', 'voice', 'timeline', 'caregivers', 'profile']; // profile opens from the top bar

  function showTab(moveFocus) {
    const wanted = location.hash.slice(1);
    const tab = TABS.includes(wanted) ? wanted : 'home';
    if (tab !== 'voice') voiceSheet.deactivate();
    home.closeSheet();
    TABS.forEach((name) => { $('view-' + name).hidden = name !== tab; });
    document.querySelectorAll('[data-tab]').forEach((link) => {
      if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.querySelector('.views').scrollTop = 0;
    const onProfile = tab === 'profile';
    $('app').classList.toggle('on-profile', onProfile);
    if (onProfile) $('open-profile').setAttribute('aria-current', 'page');
    else $('open-profile').removeAttribute('aria-current');
    if (onProfile) profile.activate();
    if (tab === 'voice') voiceSheet.activate();
    if (tab === 'overview') overview.render();
    if (tab === 'timeline') timeline.activate();
    const heading = $('view-' + tab).querySelector('h2[tabindex]');
    if (moveFocus && heading) heading.focus({ preventScroll: true });
  }

  // The child's photo stands in for the profile icon once there is one.
  function showBaby() {
    const photo = store.baby.photo;
    const has = format.hasPhoto(photo);
    const button = $('open-profile');
    const img = button.querySelector('img');
    if (has) img.src = photo;
    else img.removeAttribute('src');
    button.classList.toggle('has-photo', has);
    button.setAttribute('aria-label', `${format.firstName()}’s profile`);
    $('caregivers-note').textContent = `The people who care for ${format.firstName() === 'Your baby' ? 'your baby' : format.firstName()} will be here.`;
  }

  const bezel = $('bezel-toggle');
  try { bezel.checked = localStorage.getItem('totlog.bezel') !== 'off'; } catch (err) { /* keep default */ }

  // On desktop the phone keeps the frame's exact 402 x 874 layout and is scaled down
  // to fit shorter windows, instead of squeezing the spacing.
  const desktop = matchMedia('(min-width: 481px) and (min-height: 600px)');
  function applyBezel() {
    const device = $('device');
    device.classList.toggle('has-bezel', bezel.checked);
    const full = bezel.checked ? 892 : 874;
    const room = window.innerHeight - 76; // checkbox row and margins
    const zoom = desktop.matches ? Math.min(1, Math.max(0.7, room / full)) : 1;
    device.style.zoom = zoom;
    device.style.height = desktop.matches ? Math.min(full, room / zoom) + 'px' : '';
  }
  window.addEventListener('resize', applyBezel);
  bezel.addEventListener('change', () => {
    applyBezel();
    try { localStorage.setItem('totlog.bezel', bezel.checked ? 'on' : 'off'); } catch (err) { /* not saved */ }
  });

  home.mount($('view-home'));
  voiceSheet.mount($('view-voice'));
  overview.mount($('view-overview'));
  timeline.mount($('view-timeline'));
  profile.mount($('view-profile'));
  store.subscribe(showBaby);
  showBaby();
  $('open-profile').addEventListener('click', () => { location.hash = 'profile'; });
  $('open-settings').addEventListener('click', (event) => home.openSettings(event.currentTarget));
  applyBezel();
  showTab(false);
  window.addEventListener('hashchange', () => showTab(true));
})();
