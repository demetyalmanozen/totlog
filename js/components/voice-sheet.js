/*
 * Voice Log, after the Figma frames "VoiceLogging-4" and "VoiceLogging-confirmation".
 * A spoken conversation with Loggy, shown as chat bubbles.
 *
 * Hands-free: the microphone is on whenever this page is showing. No button starts it.
 *   standby    waiting for "Hey, Loggy"; everything else that is heard is ignored
 *   listening  woken up, taking down what happened
 *   confirm    "Not saved yet": only when a detail is missing, and Loggy asks for it
 *   saved      checkmark and chime with the microphone off, then Home
 *
 * A complete entry is logged straight away. Home offers Undo.
 *
 * The microphone pauses while Loggy talks, so Loggy never answers itself.
 * Only "saved" ever shows a checkmark, and the waveform shows only while the microphone is on.
 * Also holds the type-or-record sheet for browsers without speech recognition.
 */
(function () {
  'use strict';

  const TotLog = window.TotLog;
  const { store, format, voice, home } = TotLog;

  const THINK_MS = 450;  // long enough to see that the words were taken in
  const CHECK_MS = 2500; // the least time the checkmark shows before moving to Home
  const AWAKE_MS = 8000; // quiet after "Hey, Loggy" before going back to waiting for it
  const GREET_MS = 1200; // how long to wait for the engine to finish "Hey, Loggy" before answering anyway
  const ECHO_MS = 250;   // lets the speaker go quiet before the microphone comes back
  const CHIME_MS = 800;  // Loggy waits for the chime before speaking
  const MUTE_KEY = 'totlog.loggyMuted';
  const HELLO = 'Hey, there! I’m listening...';
  const EXAMPLES = ['4 oz bottle of formula', 'Wet diaper 10 minutes ago', 'Napped for 45 minutes'];
  const BLOCKED = {
    'not-allowed': 'I need the microphone to hear “Hey, Loggy”. Allow it for this page, then turn listening on.',
    'service-not-allowed': 'Voice is turned off in this browser. You can type instead.',
    'audio-capture': "I couldn't find a microphone. You can type instead.",
    network: "Voice needs a connection in this browser and couldn't reach it. You can type instead.",
  };
  const UNKNOWN = "I couldn't tell if that was a feeding, a nap, or a diaper. Can you say it again?";

  let root = null;
  let phase = 'standby';
  let thread = [];         // the conversation on screen: { who: 'me' | 'loggy', text }
  let shownBubbles = 0;
  let pageOpen = false;    // Voice Log is the tab on screen
  let blocked = '';        // why the microphone isn't on
  let pending = null;      // the parsed entry still missing a detail
  let saved = null;        // { id, before, after, also }
  let interim = '';        // words heard so far
  let mic = null;          // the running speech capture
  let talking = null;      // cuts Loggy off, while Loggy is talking
  let muted = false;
  let speechBlocked = false;
  let greeted = false;     // Loggy has answered this "Hey, Loggy" out loud
  let stopMeter = null;
  let session = 0;         // bumps on every change of state, to drop late callbacks
  let timer = 0;           // the checkmark
  let awakeTimer = 0;
  let greetTimer = 0;
  let resumeTimer = 0;
  let speakTimer = 0;

  const $ = (selector) => root.querySelector(selector);
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const button = (action, label, style, value) =>
    `<button type="button" class="btn ${style}" data-action="${action}"${value === undefined ? '' : ` data-value="${value}"`}>${label}</button>`;
  const bubble = (who, text, extra) => `<p class="bubble bubble-${who}${extra ? ' ' + extra : ''}">${escapeHtml(text)}</p>`;
  const add = (who, text) => thread.push({ who, text });

  /* ---------- What Loggy says ---------- */

  // "", " at 2:50 pm" or " yesterday at 4:00 pm"
  const since = (iso) => (Date.now() - Date.parse(iso) < 2 * 60000 ? '' : ' ' + format.at(iso));
  const lasted = (e) => format.duration(Date.parse(e.end) - Date.parse(e.start));
  const sideName = (side) => (side === 'both' ? 'both sides' : `the ${side} side`);

  function describe(result) {
    const e = result.entry;
    if (e.type === 'diaper') {
      const kind = { wet: 'wet diaper', dirty: 'dirty diaper', both: 'wet and dirty diaper' }[e.kind];
      return `a ${kind || 'diaper change'}${since(e.start)}`;
    }
    if (e.type === 'feeding') {
      if (e.kind === 'bottle') return `a bottle of ${e.amount ? `${e.amount} ${e.unit} of ` : ''}${e.milk}${since(e.start)}`;
      if (e.kind === 'breast') {
        return `breastfeeding${e.side ? ' on ' + sideName(e.side) : ''}${e.minutes ? ` for ${e.minutes} min` : ''}${since(e.start)}`;
      }
      return `a feeding${since(e.start)}`;
    }
    if (!e.start) return `a nap that ended${since(e.end) || ' just now'}`;
    if (!e.end) return `the start of a nap${since(e.start)}`;
    const span = `from ${format.clock(e.start)} to ${format.clock(e.end)}`;
    return result.replaces ? `the end of the nap, ${lasted(e)} long` : `a ${lasted(e)} nap, ${span}`;
  }

  const QUESTIONS = {
    kind: ['Was it wet, dirty, or both?', [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both']]],
    feedKind: ['Was it a bottle or breast?', [['bottle', 'Bottle'], ['breast', 'Breast']]],
    side: ['Which side?', [['left', 'Left'], ['right', 'Right'], ['both', 'Both']]],
    amount: ['How much was in the bottle?', null],
    duration: ['How long was the nap?', [30, 45, 60, 90].map((n) => [n, `${n} min`])],
    time: ['What time was that? Tap Edit to set it.', []],
  };

  function choices(result) {
    const unit = result.entry.unit;
    return QUESTIONS[result.missing][1] || (unit === 'ml' ? [60, 90, 120, 150] : [2, 3, 4, 5]).map((n) => [n, `${n} ${unit}`]);
  }

  // Asked only when something is missing: "I heard a bottle of formula. How much was in the bottle?"
  const ask = (result) => `I heard ${describe(result)}. ${QUESTIONS[result.missing][0]}`;

  // "Feeding with a bottle of 4 oz of formula has been logged."
  function logged(e) {
    let what;
    if (e.type === 'diaper') what = `A ${format.what(e)}`;
    else if (e.type === 'sleep') what = e.end ? `A ${lasted(e)} nap` : 'The start of a nap';
    else if (e.kind === 'bottle') what = `Feeding with a bottle of ${e.amount} ${e.unit} of ${e.milk}`;
    else what = `Breastfeeding on ${sideName(e.side)}`;
    return `${what} has been logged.`;
  }

  // Spell out the short forms so the voice doesn't read them as letters.
  const speakable = (text) => text
    .replace(/\b(\d+) min nap\b/g, '$1 minute nap').replace(/\b(\d+) hr(?= (?:\d+ minute )?nap\b)/g, '$1 hour')
    .replace(/\b1 oz\b/g, '1 ounce').replace(/\boz\b/g, 'ounces')
    .replace(/\bml\b/g, 'milliliters')
    .replace(/\b1 min\b/g, '1 minute').replace(/\bmin\b/g, 'minutes')
    .replace(/\b1 hr\b/g, '1 hour').replace(/\bhr\b/g, 'hours');

  /* ---------- Drawing ---------- */

  function statusText() {
    if (phase === 'saved') return 'Saved: ' + format.summary(store.get(saved.id));
    if (phase === 'confirm') return 'Not saved yet';
    if (talking) return 'Loggy is talking…';
    if (phase === 'listening') return 'I’m listening… go ahead';
    if (phase === 'thinking') return 'Working it out…';
    if (!voice.supported) return 'Voice isn’t available in this browser';
    return blocked ? 'Microphone is off' : 'Listening for “Hey, Loggy”';
  }

  function conversation() {
    let html = thread.map((line) => bubble(line.who, line.text)).join('');
    const type = button('type', voice.supported ? 'Type instead' : 'Type or record', 'btn-quiet');

    if (phase === 'listening') {
      if (interim) html += bubble('me', interim + ' …', 'is-live');
      return html + `<div class="talk-actions">${button('stop-listening', 'Cancel', 'btn-quiet')}</div>`;
    }
    if (phase === 'thinking') return html + bubble('loggy', '…');
    if (phase === 'confirm') {
      return html + `
        <div class="chips">${choices(pending).map(([value, label]) => button('fill', label, 'btn-quiet', value)).join('')}</div>
        <div class="talk-actions">${button('edit', 'Edit', 'btn-quiet')}${button('cancel', 'Cancel', 'btn-quiet')}</div>`;
    }
    if (phase === 'saved') return html;

    // standby
    const invite = !voice.supported ? 'This browser can’t listen. Type or record what happened instead.'
      : blocked || (thread.length ? '' : 'Say “Hey, Loggy”, then tell me about a feeding, a nap, or a diaper.');
    if (invite) html += bubble('loggy', invite);
    if (!thread.length && voice.supported) {
      html += `<p class="talk-try">Try “Hey, Loggy, ${EXAMPLES[0]}” or “Hey, Loggy, ${EXAMPLES[1].toLowerCase()}”.</p>`;
    }
    return html + `<div class="talk-actions">${blocked ? button('listen', 'Turn on listening', 'btn-quiet') : ''}${type}</div>`;
  }

  function render() {
    root.dataset.phase = phase;
    root.dataset.mic = mic ? 'on' : 'off';
    $('.mic').setAttribute('aria-label', mic ? 'Microphone is on' : 'Microphone is off');
    $('.voice-status').textContent = statusText();

    const sound = $('[data-action="sound"]');
    sound.hidden = !voice.canSpeak;
    sound.textContent = speechBlocked ? 'Tap to hear Loggy' : muted ? 'Turn Loggy’s voice on' : 'Mute Loggy';

    const talk = $('.talk');
    // The bubbles are redrawn each time, so keep keyboard focus on the same button.
    const held = talk.contains(document.activeElement) ? Object.assign({}, document.activeElement.dataset) : null;
    talk.innerHTML = conversation();
    const bubbles = talk.querySelectorAll('.bubble');
    bubbles.forEach((el, i) => { if (i >= shownBubbles) el.classList.add('is-new'); });
    const grew = bubbles.length !== shownBubbles;
    shownBubbles = bubbles.length;
    if (held && held.action) {
      const again = talk.querySelector(`[data-action="${held.action}"]${held.value ? `[data-value="${held.value}"]` : ''}`);
      if (again) again.focus({ preventScroll: true });
    }

    const views = root.closest('.views');
    if (!root.hidden && (grew || phase !== 'standby')) {
      views.scrollTop = phase === 'standby' && !thread.length ? 0 : views.scrollHeight;
    }
  }

  // For screen readers, when Loggy isn't saying it out loud.
  function announce(text) {
    $('.voice-announce').textContent = text;
  }

  function showCheck(show) {
    clearTimeout(timer);
    root.classList.toggle('is-checking', show);
    root.closest('.app').querySelector('.voice-check').hidden = !show;
    const off = show ? '-off' : '';
    $('.mic-icon').src = `assets/voice-mic${off}.svg`;
    $('.mic-ring').src = `assets/voice-ring${off}.svg`;
    if (show) timer = setTimeout(goHome, CHECK_MS);
  }

  // Home takes over from the checkmark: the new entry's row in bold, with Undo.
  function goHome() {
    if (talking) { timer = setTimeout(goHome, 500); return; } // let Loggy finish
    const entry = saved && store.get(saved.id);
    // Don't pull the page away from someone who has just opened Profile or Settings.
    if (!entry || sheetOpen()) { showCheck(false); startMic(); render(); return; }
    // Stay and listen if they mentioned something else that still needs logging.
    if (saved.also.length) {
      showCheck(false);
      saved = null;
      phase = 'standby';
      startListeningAgain();
      return;
    }
    const message = 'Saved: ' + format.summary(entry);
    const undoTo = store.snapshot() === saved.after ? saved.before : null;
    window.addEventListener('hashchange', () => home.showSaved(entry.type, message, undoTo), { once: true });
    location.hash = 'home';
  }

  /* ---------- Microphone and voice ---------- */

  const sheetOpen = () => !document.getElementById('sheet-layer').hidden;

  function setLevel(element, level) {
    element.style.setProperty('--level', level.toFixed(3));
  }

  // Ends the "awake" extras: level meter, quiet timeout and any reply still on its way.
  function endAwake() {
    session += 1;
    clearTimeout(awakeTimer);
    clearTimeout(greetTimer);
    if (stopMeter) stopMeter();
    stopMeter = null;
    root.classList.remove('is-metered');
  }

  function startMic() {
    if (mic || talking || !voice.supported || !pageOpen || document.hidden) return;
    blocked = '';
    mic = voice.listen({
      onSpeech,
      onActivity: (speaking) => root.classList.toggle('is-hearing', speaking),
      onBlocked(code) {
        mic = null;
        root.classList.remove('is-hearing');
        blocked = BLOCKED[code] || "Voice isn't working right now. You can type instead.";
        if (phase === 'listening') rest(); else render();
        announce(blocked);
      },
    });
  }

  function stopMic() {
    if (mic) mic.stop();
    mic = null;
    root.classList.remove('is-hearing');
  }

  function hush() {
    clearTimeout(speakTimer);
    clearTimeout(greetTimer);
    clearTimeout(resumeTimer);
    if (talking) talking();
    talking = null;
  }

  // Says a line out loud with the microphone off, then turns it back on.
  function speak(text, then) {
    hush();
    speechBlocked = false;
    if (muted || !voice.canSpeak || !pageOpen) {
      announce(text);
      startListeningAgain();
      if (then) then();
      return;
    }
    announce('');
    stopMic();
    const done = () => {
      talking = null;
      resumeTimer = setTimeout(startListeningAgain, ECHO_MS);
      if (then) then();
      render();
    };
    talking = voice.speak(speakable(text), {
      onDone: done,
      onBlocked: () => { speechBlocked = true; done(); },
    });
    render();
  }

  function startListeningAgain() {
    if (phase !== 'saved') startMic(); // the grey microphone means what it says
    render();
  }

  function loggySays(text, then) {
    add('loggy', text);
    speak(text, then);
  }

  /* ---------- The conversation ---------- */

  // Back to waiting: for "Hey, Loggy", or for the missing detail if something is unsaved.
  function rest(message) {
    endAwake();
    hush();
    interim = '';
    phase = pending ? 'confirm' : 'standby';
    if (message) { loggySays(message); return; }
    if (!pending) thread = [];
    startListeningAgain();
  }

  function stayAwake() {
    clearTimeout(awakeTimer);
    awakeTimer = setTimeout(() => rest(), AWAKE_MS);
  }

  function wakeUp() {
    showCheck(false);
    endAwake();
    hush();
    const mine = session;
    if (!pending) thread = []; // a new conversation
    add('me', 'Hey, Loggy!');
    add('loggy', HELLO);
    phase = 'listening';
    saved = null;
    interim = '';
    greeted = false;
    startMic();
    render();
    stayAwake();

    // A true level needs its own microphone stream. On phones that can cut off the
    // speech engine, so touch screens get the gentle built-in motion instead.
    if (mic && voice.canMeter && matchMedia('(pointer: fine)').matches) {
      voice.openMeter((level) => setLevel(root, level)).then((stop) => {
        if (mine !== session) { stop(); return; }
        stopMeter = stop;
        root.classList.add('is-metered');
      }, () => { /* the built-in motion stays */ });
    }
  }

  function greet() {
    greeted = true;
    interim = '';
    speak(HELLO, stayAwake);
    stayAwake();
  }

  // Can anything be done with these words?
  const useful = (text) => !['unknown', 'greeting'].includes(voice.parse(text, context()).status) ||
    !!(pending && voice.answer(pending, text));

  // The tail of Loggy's own voice, picked up as the microphone comes back.
  function isEcho(text) {
    const plain = (words) => ` ${words.toLowerCase().replace(/[^a-z0-9 ]/g, '')} `;
    const last = thread.filter((line) => line.who === 'loggy').pop();
    return !!last && plain(last.text).includes(plain(text));
  }

  // Everything the microphone hears comes through here.
  function onSpeech(alternatives, isFinal) {
    if (sheetOpen() || phase === 'thinking') return;
    clearTimeout(greetTimer);
    const after = alternatives.map(voice.wake).filter((words) => words !== null);
    const woken = after.length > 0;
    const command = after.filter(Boolean); // what followed "Hey, Loggy" in the same breath

    if (phase === 'standby' || phase === 'saved') {
      if (!woken) return; // not meant for Loggy
      wakeUp();
    } else if (phase === 'confirm') {
      if (!woken) { if (isFinal) reply(alternatives); return; }
      if (!isFinal) return;
      if (command.length) heard(command);
      else { wakeUp(); greet(); }
      return;
    }

    // Awake
    let words = woken ? command : alternatives;
    // Not every guess spells it "Hey, Loggy", so look for something to log in the others too.
    if (woken && !words.length) words = alternatives.filter((text) => voice.wake(text) === null && useful(text));

    if (!isFinal) {
      if (words.length) {
        interim = words[0];
        render();
      } else if (!greeted) {
        greetTimer = setTimeout(greet, GREET_MS);
      }
      stayAwake();
      return;
    }
    if (words.some(useful)) { heard(words); return; }
    // Just "Hey, Loggy", or the engine's final spelling of it ("hey lovely"): answer, don't complain.
    if (!words.length || !greeted) { greet(); return; }
    if (words.every(isEcho)) { stayAwake(); return; }
    heard(words);
  }

  // While an entry waits, only an answer to Loggy counts; other talk in the room is ignored.
  function reply(alternatives) {
    const said = alternatives.find(voice.isCancel);
    if (said) { add('me', capital(said)); cancel(); return; }
    for (const text of alternatives) {
      const answered = voice.answer(pending, text);
      if (answered) { add('me', capital(text)); take(answered); return; }
    }
  }

  const context = () => ({ now: Date.now(), nap: store.napInProgress(), lastBottle: store.list('feeding').find((e) => e.kind === 'bottle') });

  // alternatives: what was said after "Hey, Loggy", likeliest first.
  function heard(alternatives) {
    const first = alternatives[0];
    add('me', capital(first));
    interim = '';
    if (pending) {
      if (voice.isCancel(first)) { cancel(); return; }
      const answered = voice.answer(pending, first);
      if (answered) { take(answered); return; }
    }
    const results = alternatives.map((text) => voice.parse(text, context()));
    const result = results.find((r) => r.status === 'entry') || results[0];

    endAwake();
    phase = 'thinking';
    render();
    const mine = session;
    setTimeout(() => { if (mine === session) understood(result); }, THINK_MS);
  }

  function understood(result) {
    if (result.status === 'entry') { take(result); return; }
    if (result.status === 'cancel') { cancel(); return; }
    if (result.status === 'already-napping') {
      pending = null;
      rest(`A nap has been going since ${format.clock(result.nap.start)}. Say “woke up” when it ends.`);
      return;
    }
    // Stay awake for another try.
    endAwake();
    phase = 'listening';
    greeted = true;
    loggySays(result.status === 'greeting' ? HELLO : UNKNOWN, stayAwake);
  }

  /* ---------- Saving ---------- */

  // Logs a complete entry straight away; asks for the missing detail otherwise.
  function take(result) {
    endAwake();
    pending = result;
    if (!result.missing) { save(); return; }
    phase = 'confirm';
    loggySays(ask(result));
    ($('[data-action="fill"]') || $('[data-action="edit"]')).focus({ preventScroll: true });
  }

  function cancel() {
    pending = null;
    rest('Okay, nothing was saved.');
  }

  // Called after the entry is in storage, whether it was spoken, typed or edited.
  function celebrate(entry, before, also) {
    pending = null;
    saved = { id: entry.id, before, after: store.snapshot(), also };
    endAwake();
    hush();
    stopMic();
    phase = 'saved';
    home.markLogged(entry.type);
    home.hideToast(); // never two "Saved" messages at once
    const more = also.length ? ` I also heard a ${also[0] === 'sleep' ? 'nap' : also[0]}, so tell me about that next.` : '';
    const line = logged(entry) + more;
    add('loggy', line);
    render();
    showCheck(true);
    if (!muted) voice.chime();
    speakTimer = setTimeout(() => speak(line), muted ? 0 : CHIME_MS);
    $('h2').focus({ preventScroll: true });
  }

  function save() {
    const { entry, replaces, also } = pending;
    // Things may have changed since this was heard (another tab, or Home).
    const current = store.napInProgress();
    if (replaces && (!current || current.id !== replaces)) {
      pending = null;
      rest('That nap was already ended, so I left it as it is.');
      return;
    }
    if (entry.type === 'sleep' && !entry.end && current) {
      pending = null;
      rest(`A nap has been going since ${format.clock(current.start)}.`);
      return;
    }
    const before = store.snapshot();
    celebrate(replaces ? store.update(replaces, entry) : store.add(entry), before, also);
  }

  // The same form Home uses, filled with what was heard.
  function edit(from) {
    const { entry, replaces, also } = pending;
    home.openSheet(entry.type, replaces ? store.get(replaces) : null, from, {
      prefill: entry,
      onSaved: (stored, before) => celebrate(stored, before, also),
    });
  }

  function toggleSound() {
    if (speechBlocked) {
      const last = thread.filter((line) => line.who === 'loggy').pop();
      if (last) speak(last.text);
      return;
    }
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? 'yes' : 'no'); } catch (err) { /* not saved */ }
    startListeningAgain();
  }

  /* ---------- Type or record ---------- */

  function openFallback(from) {
    showCheck(false);
    if (phase === 'listening') rest();
    stopMic(); // the voice-note recorder needs the microphone to itself

    let recorder = null;
    let url = '';
    let closed = false;
    const why = voice.supported
      ? 'Type what happened.'
      : 'This browser can’t turn speech into text, so type it here. The mic key on your keyboard works too.';

    const layer = home.openPanel(voice.supported ? 'Type it' : 'Type or record', `
      <form novalidate>
        <p>${why}</p>
        ${voice.canRecord ? `
          <div class="note-recorder">
            <button type="button" class="btn btn-quiet" data-record>Record a voice note</button>
            <span class="note-level" aria-hidden="true" hidden><i></i><i></i><i></i><i></i><i></i></span>
            <audio controls hidden></audio>
            <p class="bubble-small">Play it back while you type. The recording stays on this page and isn’t saved.</p>
          </div>` : ''}
        <div class="group">
          <label for="voice-text">What happened?</label>
          <textarea class="field" id="voice-text" rows="3" placeholder="e.g. ${EXAMPLES[0]}"></textarea>
        </div>
        <div class="chips">${EXAMPLES.map((text) => `<button type="button" class="btn btn-quiet" data-example>${text}</button>`).join('')}</div>
        <p class="hint" role="status" hidden></p>
        <div class="sheet-actions">
          <button type="submit" class="btn btn-primary">Log it</button>
          <a class="btn btn-text" href="#home">Log by tapping instead</a>
        </div>
      </form>`, from, () => {
      closed = true;
      if (recorder) recorder.cancel();
      recorder = null;
      if (url) URL.revokeObjectURL(url);
      const held = root.contains(document.activeElement);
      startListeningAgain();
      if (held) ($('[data-action="type"]') || $('h2')).focus({ preventScroll: true });
    });

    const form = layer.querySelector('form');
    const text = form.querySelector('textarea');
    const hint = form.querySelector('.hint');
    const say = (message) => { hint.textContent = message; hint.hidden = !message; };

    async function toggleRecording(control) {
      const meter = form.querySelector('.note-level');
      const player = form.querySelector('audio');
      control.disabled = true;
      try {
        if (recorder) {
          const active = recorder;
          recorder = null;
          if (url) URL.revokeObjectURL(url);
          url = await active.stop();
          player.src = url;
          player.hidden = false;
          meter.hidden = true;
          control.textContent = 'Record again';
        } else {
          const started = await voice.record((level) => setLevel(meter, level));
          if (closed) { started.cancel(); return; }
          recorder = started;
          player.pause();
          player.hidden = true;
          meter.hidden = false;
          control.textContent = 'Stop recording';
          say('');
        }
      } catch (err) {
        say('I couldn’t use the microphone. You can still type it below.');
      }
      control.disabled = false;
    }

    form.addEventListener('click', (event) => {
      const example = event.target.closest('[data-example]');
      if (example) { text.value = example.textContent; say(''); text.focus(); }
      const control = event.target.closest('[data-record]');
      if (control) toggleRecording(control);
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const words = text.value.trim();
      if (!words) { say('Type a few words first, like “wet diaper”.'); text.focus(); return; }
      const result = voice.parse(words, context());
      if (result.status === 'unknown' || result.status === 'greeting') { say(UNKNOWN); text.focus(); return; }
      home.closeSheet();
      pending = null;
      saved = null;
      thread = [];
      add('me', words);
      understood(result);
    });
  }

  /* ---------- Mount ---------- */

  function mount(element) {
    root = element;
    root.innerHTML = `
      <h2 class="sr-only" tabindex="-1">Voice Log</h2>
      <div class="voice-head">
        <div class="voice-stage">
          <span class="waves" aria-hidden="true">
            ${[1, 2, 3, 4].map((n) => `<img class="wave wave-${n}" src="assets/voice-wave-${n}.svg" alt="">`).join('')}
          </span>
          <span class="mic" role="img">
            <img class="mic-ring" src="assets/voice-ring.svg" alt="">
            <img class="mic-icon" src="assets/voice-mic.svg" alt="">
          </span>
        </div>
        <p class="voice-status"></p>
        <button type="button" class="btn btn-text voice-sound" data-action="sound"></button>
      </div>
      <div class="talk"></div>
      <p class="sr-only voice-announce" aria-live="polite"></p>`;

    const check = document.createElement('div');
    check.className = 'voice-check';
    check.hidden = true;
    check.innerHTML = '<img src="assets/voice-saved.svg" width="150" height="150" alt="">';
    root.closest('.app').appendChild(check);

    // Fetch the "saved" images now so the checkmark never arrives late.
    ['saved', 'mic-off', 'ring-off'].forEach((name) => { new Image().src = `assets/voice-${name}.svg`; });

    try { muted = localStorage.getItem(MUTE_KEY) === 'yes'; } catch (err) { /* stays on */ }
    document.addEventListener('pointerdown', voice.prime);

    root.addEventListener('click', (event) => {
      const control = event.target.closest('button');
      if (!control) return;
      const { action, value } = control.dataset;
      if (action === 'sound') { toggleSound(); return; }
      hush(); // a tap always interrupts Loggy
      if (action === 'type') openFallback(control);
      if (action === 'listen') { blocked = ''; startListeningAgain(); }
      if (action === 'stop-listening') rest();
      if (action === 'cancel') cancel();
      if (action === 'edit') { startListeningAgain(); edit($('[data-action="edit"]')); }
      if (action === 'fill') { add('me', control.textContent); take(voice.fill(pending, value)); }
    });

    // If the saved entry is changed or removed elsewhere, don't keep claiming it.
    store.subscribe(() => {
      if (phase !== 'saved' || !saved || store.get(saved.id)) return;
      showCheck(false);
      hush();
      saved = null;
      thread = [];
      phase = 'standby';
      startListeningAgain();
    });

    document.addEventListener('visibilitychange', () => {
      if (!pageOpen) return;
      if (document.hidden) {
        hush();
        stopMic();
        if (phase === 'listening') rest(); else render();
      } else {
        startListeningAgain();
      }
    });
    render();
  }

  // Opening the tab turns the microphone on.
  function activate() {
    if (!root || pageOpen) return;
    pageOpen = true;
    blocked = '';
    startListeningAgain();
  }

  // Leaving the tab turns it off. An unsaved entry waits; a finished one clears.
  function deactivate() {
    if (!root) return;
    pageOpen = false;
    showCheck(false);
    endAwake();
    hush();
    stopMic();
    interim = '';
    saved = null;
    phase = pending ? 'confirm' : 'standby';
    if (!pending) thread = [];
    render();
  }

  TotLog.voiceSheet = { mount, activate, deactivate };
})();
