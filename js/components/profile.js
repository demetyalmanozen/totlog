/*
 * Child's Profile, after the Figma frames "Profile-withoutPhoto", "Profile-addPhoto"
 * and "Profile-withPhoto". Opened from the top bar.
 *
 * A chosen picture is cropped square and shrunk before saving, so it fits in localStorage.
 * It is kept in this browser only and is never uploaded.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, format, home } = TotLog;

  const PHOTO_PX = 480; // 3x the largest circle it is shown in
  const SEXES = [['female', 'Female'], ['male', 'Male']];

  let root = null;
  let filled = null; // the saved details the form was last filled with

  const $ = (selector) => root.querySelector(selector);

  // "Hazel B." is shown on Home; the field asks for the first name only.
  const firstPart = (name) => String(name || '').replace(/\s+\p{Lu}\.$/u, '');

  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  function hint(message) {
    const box = $('[data-hint]');
    box.textContent = message || '';
    box.hidden = !message;
  }

  // Saves, then says what happened. `undo` puts back the profile as it was.
  function save(patch, message) {
    const before = store.snapshot();
    store.updateBaby(patch);
    home.toast(store.persistent ? message : message + '. This browser isn’t keeping it after you close the tab', before);
  }

  /* ---------- Photo ---------- */

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const size = Math.min(side, PHOTO_PX);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        context.fillStyle = '#F5F3EC'; // behind see-through pictures, which JPEG would turn black
        context.fillRect(0, 0, size, size);
        context.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        if (side) resolve(canvas.toDataURL('image/jpeg', 0.85));
        else reject(new Error('empty image'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable image')); };
      img.src = url;
    });
  }

  // "Profile-addPhoto": look at the picture first, then Add or Cancel.
  function preview(photo) {
    const layer = home.openPanel('Add photo', `
      <img class="photo-preview" alt="The photo you chose">
      <div class="pill-row">
        <button type="button" class="pill" data-use>Add</button>
        <button type="button" class="pill" data-close>Cancel</button>
      </div>`, $('[data-choose]'), () => layer.classList.remove('is-card'));
    layer.classList.add('is-card');
    layer.querySelector('img').src = photo;
    layer.querySelector('[data-use]').addEventListener('click', () => {
      home.closeSheet();
      save({ photo }, 'Photo added');
    });
  }

  async function choose(input) {
    const file = input.files && input.files[0];
    input.value = ''; // so the same picture can be chosen again
    if (!file) return;
    hint('');
    try {
      const photo = await shrink(file);
      if (!root.hidden) preview(photo);
    } catch (err) {
      hint('That picture couldn’t be opened here. A JPEG or PNG will work.');
    }
  }

  function confirmDelete(from) {
    const layer = home.openPanel('Delete profile?', `
      <p>This clears the name, birthday, sex and photo. Logged sleep, feedings and diapers stay.</p>
      <div class="pill-row">
        <button type="button" class="pill" data-confirm>Delete</button>
        <button type="button" class="pill" data-close>Keep</button>
      </div>`, from, () => layer.classList.remove('is-card'));
    layer.classList.add('is-card');
    layer.querySelector('[data-confirm]').addEventListener('click', () => {
      home.closeSheet();
      save({ name: '', birthDate: '', sex: '', photo: '' }, 'Profile deleted');
    });
  }

  /* ---------- Screen ---------- */

  function fill() {
    const { name, birthDate, sex } = store.baby;
    const form = $('form');
    form.elements.name.value = firstPart(name);
    form.elements.birthDate.value = birthDate || '';
    SEXES.forEach(([value]) => { form.querySelector(`[value="${value}"]`).checked = sex === value; });
    filled = JSON.stringify([name, birthDate, sex]);
    hint('');
  }

  function render() {
    const { name, birthDate, sex, photo } = store.baby;
    const picture = $('[data-photo]');
    const has = format.hasPhoto(photo);
    picture.hidden = !has;
    $('[data-placeholder]').hidden = has;
    if (has) picture.src = photo;
    else picture.removeAttribute('src');
    picture.alt = `Photo of ${format.firstName()}`;
    $('[data-choose]').setAttribute('aria-label', has ? 'Change photo' : 'Add photo');
    $('[data-remove]').hidden = !has;
    // Adding a photo must not wipe what's half-typed in the form.
    if (JSON.stringify([name, birthDate, sex]) !== filled) fill();
  }

  function submit(event) {
    event.preventDefault();
    const form = event.target;
    const typed = form.elements.name.value.trim();
    const birthDate = form.elements.birthDate.value;
    if (!typed) {
      hint('Add a first name to save this.');
      form.elements.name.focus();
      return;
    }
    if (birthDate > today()) {
      hint('That birthday is later than today. Pick an earlier one.');
      form.elements.birthDate.focus();
      return;
    }
    const current = store.baby.name;
    const chosen = form.querySelector('[name="sex"]:checked');
    hint('');
    save({
      name: typed === firstPart(current) ? current : typed,
      birthDate,
      sex: chosen ? chosen.value : '',
    }, 'Profile saved');
  }

  function mount(element) {
    root = element;
    root.innerHTML = `
      <h2 class="sr-only" tabindex="-1">Child’s Profile</h2>
      <div class="profile-hero">
        <div class="profile-photo">
          <span class="profile-placeholder" data-placeholder></span>
          <img data-photo hidden>
          <button type="button" class="photo-add" data-choose><svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg></button>
          <input type="file" accept="image/*" data-file tabindex="-1" aria-hidden="true" hidden>
        </div>
        <button type="button" class="btn btn-text photo-remove" data-remove hidden>Remove photo</button>
      </div>
      <form class="profile-form" novalidate>
        <div class="profile-row">
          <label for="profile-name">First Name:</label>
          <input class="profile-input" id="profile-name" name="name" type="text" maxlength="40" autocomplete="off">
        </div>
        <div class="profile-row">
          <label for="profile-birthday">Birthday:</label>
          <input class="profile-input" id="profile-birthday" name="birthDate" type="date">
        </div>
        <fieldset class="profile-row">
          <legend class="sr-only">Sex</legend>
          <span aria-hidden="true">Sex:</span>
          <span class="sexes">
            ${SEXES.map(([value, label]) => `
              <label><input type="radio" name="sex" value="${value}"><span>${label}</span></label>`).join('')}
          </span>
        </fieldset>
        <p class="hint" data-hint role="status" hidden></p>
        <div class="pill-row">
          <button type="submit" class="pill">Save</button>
          <button type="button" class="pill" data-delete>Delete</button>
        </div>
      </form>`;

    const input = $('[data-file]');
    input.addEventListener('change', () => choose(input));
    $('[data-choose]').addEventListener('click', () => input.click());
    $('[data-remove]').addEventListener('click', () => {
      save({ photo: '' }, 'Photo removed');
      $('[data-choose]').focus({ preventScroll: true });
    });
    $('[data-delete]').addEventListener('click', (event) => confirmDelete(event.currentTarget));
    $('form').addEventListener('submit', submit);

    store.subscribe(render);
    render();
  }

  // Each visit starts from what's saved, dropping anything typed and left unsaved.
  function activate() {
    $('[data-file]').value = '';
    $('#profile-birthday').max = today();
    fill();
    render();
  }

  TotLog.profile = { mount, activate };
})();
