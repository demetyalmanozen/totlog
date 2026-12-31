/*
 * Voice Log engine: no UI here.
 *   TotLog.voice.listen()      continuous Web Speech API capture
 *   TotLog.voice.wake()        finds "Hey, Loggy" in what was heard
 *   TotLog.voice.speak()       Loggy's spoken replies (speech synthesis)
 *   TotLog.voice.chime()       the "logged" sound
 *   TotLog.voice.openMeter()   microphone level, for the waveform
 *   TotLog.voice.record()      audio note, for browsers without speech recognition
 *   TotLog.voice.parse()       rule-based English parser for feeds, naps and diapers
 *   TotLog.voice.fill()        answers a follow-up question about a parsed entry
 *
 * parse() never writes anything. The caller saves once nothing is missing.
 */
(function () {
  'use strict';

  const TotLog = (window.TotLog = window.TotLog || {});
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const RANGE = { oz: [0.25, 12], ml: [5, 360] };

  /* ---------- Capture ---------- */

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Microphones only work on https or localhost.
  const secure = window.isSecureContext !== false;

  // These won't fix themselves by trying again.
  const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];
  const PAUSE_MS = 2000; // silence that ends a sentence, if the browser hasn't already
  const STUCK_MS = 2500; // some browsers never send "end" after being told to stop

  /*
   * Listens until stop() is called. Browsers end a recognition session after a while,
   * so a new one is started each time.
   *   onSpeech(alternatives, isFinal)  likeliest transcript first
   *   onActivity(speaking)
   *   onBlocked(code)                  listening can't continue
   */
  function listen({ onSpeech, onActivity, onBlocked }) {
    let recognition = null;
    let stopped = false;
    let failures = 0;
    let restartTimer = 0;
    let pauseTimer = 0;
    let stuckTimer = 0;

    function start() {
      const session = new Recognition();
      let unfinished = null; // words not yet marked final
      let errorCode = '';
      let ended = false;
      const startedAt = Date.now();
      recognition = session;

      session.lang = 'en-US';
      session.continuous = true;
      session.interimResults = true;
      session.maxAlternatives = 3;

      function end() {
        if (ended || stopped) return;
        ended = true;
        clearTimeout(pauseTimer);
        clearTimeout(stuckTimer);
        // Safari can end without ever marking a result final, so the last words still count.
        if (unfinished) onSpeech(unfinished, true);
        onActivity(false);
        if (stopped) return; // the words just delivered may have turned listening off

        const failed = errorCode && errorCode !== 'no-speech' && errorCode !== 'aborted';
        failures = failed ? failures + 1 : 0;
        if (FATAL.includes(errorCode) || failures >= 3) {
          stopped = true;
          onBlocked(errorCode);
          return;
        }
        const delay = failed ? 1000 * failures : Date.now() - startedAt < 1000 ? 1000 : 250;
        restartTimer = setTimeout(start, delay);
      }

      session.onresult = (event) => {
        if (stopped || ended) return;
        failures = 0;
        clearTimeout(pauseTimer);
        unfinished = null;
        for (let i = event.resultIndex; i < event.results.length && !stopped; i++) {
          const result = event.results[i];
          const alternatives = Array.from(result, (a) => a.transcript.trim()).filter(Boolean);
          if (!alternatives.length) continue;
          if (!result.isFinal) unfinished = alternatives;
          onSpeech(alternatives, result.isFinal);
        }
        if (unfinished && !stopped) {
          pauseTimer = setTimeout(() => {
            stuckTimer = setTimeout(() => { session.abort(); end(); }, STUCK_MS);
            session.stop();
          }, PAUSE_MS);
        }
      };
      session.onspeechstart = () => { if (!stopped) onActivity(true); };
      session.onspeechend = () => { if (!stopped) onActivity(false); };
      session.onerror = (event) => { errorCode = event.error; };
      session.onend = end;

      try {
        session.start();
      } catch (err) {
        errorCode = 'start-failed';
        restartTimer = setTimeout(end, 0);
      }
    }

    start();
    return {
      stop() {
        stopped = true;
        clearTimeout(restartTimer);
        clearTimeout(pauseTimer);
        clearTimeout(stuckTimer);
        try { recognition.abort(); } catch (err) { /* already stopped */ }
      },
    };
  }

  /* ---------- Loggy's voice ---------- */

  const synth = window.speechSynthesis;
  const canSpeak = !!(synth && window.SpeechSynthesisUtterance);
  let utterance = null; // held so the browser doesn't drop it before "end" fires

  // Says the words. Calls onDone when finished, or onBlocked if the browser wants a tap first.
  // Returns a function that cuts it off without calling either.
  function speak(words, { onDone, onBlocked }) {
    let finished = false;
    let watchdog = 0;
    const finish = (callback) => {
      if (finished) return;
      finished = true;
      clearTimeout(watchdog);
      callback();
    };
    utterance = new window.SpeechSynthesisUtterance(words);
    utterance.lang = 'en-US';
    utterance.onend = () => finish(onDone);
    utterance.onerror = (event) => finish(event.error === 'not-allowed' ? onBlocked : onDone);
    synth.cancel();
    synth.speak(utterance);
    // Some browsers never report the end.
    watchdog = setTimeout(() => { synth.cancel(); finish(onDone); }, 2500 + words.length * 90);
    return () => finish(() => synth.cancel());
  }

  /* ---------- Chime ---------- */

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let audio = null;
  let primed = false;

  function audioContext() {
    if (AudioContextClass && !audio) audio = new AudioContextClass();
    return audio;
  }

  // Two soft rising notes, made here so there's no sound file to load.
  function chime() {
    const context = audioContext();
    if (!context) return;
    const asked = Date.now();
    const play = () => {
      if (Date.now() - asked > 600) return; // too late to belong to the checkmark
      [[659.25, 0], [987.77, 0.14]].forEach(([pitch, delay]) => {
        const note = context.createOscillator();
        const volume = context.createGain();
        const start = context.currentTime + delay;
        note.frequency.value = pitch;
        volume.gain.setValueAtTime(0.0001, start);
        volume.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
        note.connect(volume).connect(context.destination);
        note.start(start);
        note.stop(start + 0.75);
      });
    };
    if (context.state === 'running') play();
    else context.resume().then(play, () => {});
  }

  // Call from a tap: browsers hold back sound, and iPhone speech, until then.
  function prime() {
    const context = audioContext();
    if (context && context.state === 'suspended') context.resume().catch(() => {});
    if (primed || !canSpeak || synth.speaking) return;
    primed = true;
    const silent = new window.SpeechSynthesisUtterance(' ');
    silent.volume = 0;
    synth.speak(silent);
  }

  const canUseMic = secure && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  // Reports loudness from 0 to 1 on every frame until the returned function is called.
  function meter(stream, onLevel) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return () => {};
    const context = new Context();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    (function tick() {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = (samples[i] - 128) / 128;
        sum += v * v;
      }
      onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 5));
      frame = requestAnimationFrame(tick);
    })();
    return () => {
      cancelAnimationFrame(frame);
      context.close();
    };
  }

  const stopTracks = (stream) => stream.getTracks().forEach((track) => track.stop());

  // A level meter on its own stream. Resolves to a stop function.
  async function openMeter(onLevel) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const stopMeter = meter(stream, onLevel);
    return () => { stopMeter(); stopTracks(stream); };
  }

  // Records an audio note that stays in memory. Resolves to { stop(): Promise<url>, cancel() }.
  async function record(onLevel) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let recorder;
    try {
      recorder = new MediaRecorder(stream);
    } catch (err) {
      stopTracks(stream);
      throw err;
    }
    const chunks = [];
    const stopMeter = meter(stream, onLevel);
    const release = () => { stopMeter(); stopTracks(stream); };
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.start();
    return {
      stop: () => new Promise((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })));
        };
        recorder.stop();
      }),
      cancel() {
        recorder.onstop = null;
        if (recorder.state !== 'inactive') recorder.stop();
        release();
      },
    };
  }

  /* ---------- Parser: tidying the words ---------- */

  // Speech engines spell "Loggy" many ways.
  const WAKE = /\b(?:hey|hay|hi|hello|okay|ok)[\s,]*(?:loggy|loggie|logie|logi|logy|log e|log ee|luggy|lucky|lockie|lockey|loki|lodgy|laggy)\b[\s,.!?]*/i;
  const GREETING = new RegExp('^\\s*' + WAKE.source, 'i');

  // What follows "Hey, Loggy" ('' if nothing yet), or null if the words weren't said.
  function wake(raw) {
    const match = WAKE.exec(String(raw));
    return match ? match.input.slice(match.index + match[0].length).trim() : null;
  }

  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
    'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  // "one hundred and twenty five" -> "125"
  function digits(text) {
    const value = (word) => (ONES.includes(word) ? ONES.indexOf(word) : (TENS.indexOf(word) + 2) * 10);
    const ones = ONES.join('|');
    const tens = TENS.join('|');
    const below100 = `(?:(?:${tens})(?: (?:${ONES.slice(1, 10).join('|')}))?|${ones})`;
    const small = (words) => words.split(' ').reduce((sum, word) => sum + value(word), 0);
    return text
      .replace(new RegExp(`\\b(a|one|two|three) hundred(?:(?: and)? (${below100}))?\\b`, 'g'),
        (m, count, rest) => String((count === 'a' ? 1 : value(count)) * 100 + (rest ? small(rest) : 0)))
      .replace(new RegExp(`\\b${below100}\\b`, 'g'), (m) => String(small(m)));
  }

  function normalize(raw) {
    let t = ' ' + String(raw).toLowerCase() + ' ';
    t = t.replace(/[’‘]/g, "'")
      .replace(/\b([ap])\.\s?m\.?/g, '$1m')
      .replace(/(\d)\s?([ap]m)\b/g, '$1 $2')
      .replace(/o'clock/g, '')
      .replace(/½/g, ' 1/2')
      .replace(/([a-z])-([a-z])/g, '$1 $2')
      .replace(/(\d)-([a-z])/g, '$1 $2')
      .replace(/[,;!?]|\.(?!\d)/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\bright (?:now|away)\b/g, 'now')
      .replace(/\bfl(?:uid)?\.? ?(?=oz|ounce)/g, '')
      .replace(/\bnoon\b/g, '12:00 pm')
      .replace(/\bmidnight\b/g, '12:00 am');
    t = digits(t)
      .replace(/(\d+) (?:and )?1\/2\b/g, '$1.5')
      // Speech engines often hear "two ounces" as "to ounces" and "four" as "for".
      .replace(/(\d )?\b(to|too|for) (?=(?:oz|ounces?)\b)/g, (m, number, word) => (number ? m : word === 'for' ? '4 ' : '2 '))
      .replace(/\b(\d+) and a half\b/g, '$1.5')
      .replace(/\b(\d+) (hours?|ounces?|oz) and a half\b/g, '$1.5 $2')
      .replace(/\ban? (hour|ounce) and a half\b/g, '1.5 $1')
      .replace(/\b(?:half an hour|a half hour|half hour)\b/g, '30 minutes')
      .replace(/\b(?:a )?quarter (?:of an )?hour\b/g, '15 minutes')
      .replace(/\bhalf an? (?=ounce|oz)/g, '0.5 ')
      .replace(/\ba couple (?:of )?(?=hours|minutes|ounces)/g, '2 ')
      .replace(/\ban? (?=(?:hour|minute|ounce)\b)/g, '1 ');
    return t.replace(/\s+/g, ' ').trim();
  }

  /* ---------- Parser: times and durations ---------- */

  const DURATION = /(\d+(?:\.\d+)?) ?(?:hours?|hrs?)\b(?: (?:and )?(\d+)(?![\d.:]| ?(?:oz|ounce|ml))(?: ?(?:minutes?|mins?)\b)?)?|(\d+) ?(?:minutes?|mins?)\b/g;
  const toMs = (m) => (m[1] ? Number(m[1]) * HOUR + Number(m[2] || 0) * MIN : Number(m[3]) * MIN);
  const CLOCK = '(\\d{1,2})(?:[:.]([0-5]\\d))?(?: ?(am|pm))?';
  const NOT_A_TIME = '(?![\\d.:]| ?(?:oz|ounce|ml|milli|min|hour|hr))';

  // The most recent moment, at or before `ref`, that the spoken clock time could mean.
  function resolve(hour, minute, half, ref) {
    const h = Number(hour);
    const m = Number(minute || 0);
    if (h > 23) return null;
    let hours;
    if (half) hours = [(h % 12) + (half === 'pm' ? 12 : 0)];
    else if (h > 12 || h === 0) hours = [h];
    else hours = [h % 12, (h % 12) + 12];
    return Math.max(...hours.map((candidate) => {
      const date = new Date(ref);
      date.setHours(candidate, m, 0, 0);
      if (date.getTime() > ref + MIN) date.setDate(date.getDate() - 1);
      return date.getTime();
    }));
  }

  // Pulls "10 minutes ago", "from 1 to 2" and "at 2:30" out of the text.
  function readTimes(text, now) {
    const out = { ago: null, range: null, clocks: [], rest: text };

    out.rest = out.rest.replace(
      /(\d+(?:\.\d+)?) ?(?:hours?|hrs?)(?: (?:and )?(\d+) ?(?:minutes?|mins?)?)? ago|(\d+) ?(?:minutes?|mins?) ago/,
      (...m) => { out.ago = now - toMs(m); return ' '; });

    out.rest = out.rest.replace(new RegExp(`\\bfrom ${CLOCK} ?(?:to|until|till|-) ?${CLOCK}${NOT_A_TIME}`),
      (m, h1, m1, a1, h2, m2, a2) => {
        const end = resolve(h2, m2, a2, now);
        const start = end === null ? null : resolve(h1, m1, a1, end - MIN);
        if (start !== null) out.range = [start, end];
        return ' ';
      });

    const found = (m, hour, minute, half) => {
      const time = resolve(hour, minute, half, now);
      if (time !== null) out.clocks.push(time);
      return ' ';
    };
    out.rest = out.rest
      .replace(/\b(at|around|since) (\d{1,2})([0-5]\d)\b(?! ?(?:oz|ounce|ml))/g, '$1 $2:$3')
      .replace(new RegExp(`\\b(?:at|around|about|since|until|till) ${CLOCK}${NOT_A_TIME}`, 'g'), found)
      .replace(/\b(\d{1,2}):([0-5]\d)(?: ?(am|pm))?/g, found)
      .replace(/\b(\d{1,2})()(?: (am|pm))\b/g, found);

    if (/\byesterday\b/.test(text)) {
      const today = new Date(now).toDateString();
      const back = (time) => (new Date(time).toDateString() === today ? time - 24 * HOUR : time);
      out.clocks = out.clocks.map(back);
      if (out.range) out.range = out.range.map(back);
      out.needsTime = !out.clocks.length && !out.range && out.ago === null;
    }
    return out;
  }

  const durations = (text) => Array.from(text.matchAll(DURATION), toMs);
  const iso = (time) => new Date(time).toISOString();

  /* ---------- Parser: what happened ---------- */

  const WORDS = {
    feeding: /\b(?:bottle|formula|breast ?milk|breast ?fed|breast ?feed(?:ing)?|breast|boob|nurs(?:e|ed|ing)|feed|feeding|fed|drank|drink|ate|eaten|oz|ounces?|ml|mls|milli(?:liter|litre)s?|milk)\b/,
    sleep: /\b(?:nap|naps|napped|napping|sleep|sleeping|sleeps|slept|asleep|woke|woken|wake|wakes|waking|awake|dozed|doze|snooze|snoozed|went down|put (?:\w+ )?down)\b/,
    diaper: /\b(?:diaper|nappy|wet|dirty|pee|peed|peeing|poo|poop|pooped|pooping|poopy|soiled|bowel|bm|blow ?out|number [12])\b/,
  };
  const AMOUNT = /(\d+(?:\.\d+)?) ?(oz|ounces?|ml|mls|milli(?:liters?|litres?)|ccs?)\b/;

  function diaper(text) {
    const said = text.replace(/\b(?:no|not|without|didn't|did not|hasn't)(?: a| any)? (?:wet|dirty|pee|poo|poop)\w*/g, ' ');
    const wet = /\b(?:wet|pee|peed|peeing|number 1)\b/.test(said);
    const dirty = /\b(?:dirty|poo|poop|pooped|pooping|poopy|soiled|bowel|bm|blow ?out|number 2)\b/.test(said);
    if (/\b(?:both|mixed)\b/.test(said) || (wet && dirty)) return 'both';
    return wet ? 'wet' : dirty ? 'dirty' : null;
  }

  function feeding(text, times, context) {
    const last = context.lastBottle || {};
    let amount = null;
    let unit = null;
    const exact = text.match(AMOUNT);
    if (exact) {
      amount = Number(exact[1]);
      unit = /^o/.test(exact[2]) ? 'oz' : 'ml';
    } else {
      // "a bottle of 4" or "4 of formula": guess the unit from the size.
      const bare = times.rest.match(/\bbottle (?:of |with )?(\d+(?:\.\d+)?)(?![\d.:]| ?(?:min|hour|am\b|pm\b))/) ||
        times.rest.match(/\b(\d+(?:\.\d+)?) (?:of )?(?:formula|breast ?milk)\b/);
      if (bare) {
        amount = Number(bare[1]);
        unit = amount <= RANGE.oz[1] ? 'oz' : 'ml';
      }
    }
    if (amount !== null && (amount < RANGE[unit][0] || amount > RANGE[unit][1])) amount = null;

    const left = /\bleft\b/.test(text);
    const right = /\bright\b/.test(text);
    const side = /\bboth (?:sides|breasts)\b/.test(text) || (left && right) ? 'both' : left ? 'left' : right ? 'right' : null;
    // "10 minutes on the left and 5 on the right": the second number has no unit of its own.
    const bare = Array.from(times.rest.matchAll(/\band (\d+) on (?:the |her |his |their )?(?:left|right)\b/g), (m) => Number(m[1]) * MIN);
    const length = durations(times.rest).concat(bare).reduce((sum, ms) => sum + ms, 0);
    const minutes = length ? Math.min(90, Math.round(length / MIN)) : null;

    const bottled = !!exact || /\b(?:bottle|formula)\b/.test(text);
    const nursed = /\b(?:breast ?fed|breast ?feed\w*|boob|nurs(?:e|ed|ing))\b|\bbreast\b(?! ?milk)/.test(text) || !!side;
    const kind = bottled ? 'bottle' : nursed ? 'breast' : /\bbreast ?milk\b/.test(text) ? 'bottle' : minutes ? 'breast' : null;

    const entry = { type: 'feeding', start: iso(times.clocks[0] || (times.range && times.range[0]) || times.ago || context.now) };
    const milk = /\b(?:breast ?milk|pumped)\b/.test(text) ? 'breast milk' : /\bformula\b/.test(text) ? 'formula' : last.milk || 'formula';
    if (kind === 'breast') Object.assign(entry, { kind, side }, minutes ? { minutes } : {});
    else Object.assign(entry, { kind, amount, unit: unit || last.unit || 'oz', milk });
    return entry;
  }

  // Returns { entry, replaces } where replaces is the id of the nap being ended.
  function sleep(text, times, context) {
    const nap = context.nap;
    const woke = /\b(?:woke|woken|wakes? up|waking up|is awake|awake now|just awake)\b|\b(?:nap|sleep) (?:is )?(?:over|ended|done|finished)\b|\bend(?:ed)? (?:the |her |his |their )?(?:nap|sleep)\b/.test(text);
    const falling = /\b(?:asleep|sleeping|napping|nap time|naptime|down for|went down|dozed off)\b|\bput (?:\w+ )?down\b|\b(?:start|starts|started|starting)(?: a| the| her| his| their)? (?:nap|sleep)\b|\b(?:going|went|gone) (?:to )?sleep\b/.test(text);
    const length = durations(times.rest)[0] || null;
    const stated = times.clocks[0] || times.ago;
    const finished = (start, end) => {
      // A finished nap that overlaps the one in progress is that nap.
      const same = nap && end > Date.parse(nap.start);
      return { entry: { type: 'sleep', start: iso(start), end: iso(end) }, replaces: same ? nap.id : null };
    };

    if (times.range) return finished(times.range[0], times.range[1]);
    if (times.clocks.length >= 2) {
      const [a, b] = times.clocks.slice(0, 2).sort((x, y) => x - y);
      return finished(a, b);
    }
    if (length) {
      if (!stated) return finished(context.now - length, context.now);
      // "woke at 3" gives the end; otherwise the time is the start, if the nap fits before now.
      if (woke || stated + length > context.now) return finished(stated - length, stated);
      return finished(stated, stated + length);
    }
    if (woke) {
      const end = stated || context.now;
      if (nap && end > Date.parse(nap.start)) {
        return { entry: { type: 'sleep', start: nap.start, end: iso(end) }, replaces: nap.id };
      }
      return { entry: { type: 'sleep', start: null, end: iso(end) }, replaces: null };
    }
    if (falling) return { entry: { type: 'sleep', start: iso(stated || context.now), end: null }, replaces: null };
    return { entry: { type: 'sleep', start: null, end: iso(stated || context.now) }, replaces: null };
  }

  // What still has to be asked before the entry can be saved.
  function missing(result) {
    const e = result.entry;
    if (result.needsTime) return 'time';
    if (e.type === 'diaper') return e.kind ? null : 'kind';
    if (e.type === 'sleep') return e.start ? null : 'duration';
    if (!e.kind) return 'feedKind';
    if (e.kind === 'bottle') return e.amount ? null : 'amount';
    return e.side ? null : 'side';
  }

  /*
   * context: { now, nap (in progress, or null), lastBottle }
   * status:  'entry' | 'cancel' | 'greeting' | 'unknown' | 'already-napping'
   */
  function parse(raw, context) {
    const heard = String(raw || '').trim();
    const spoken = heard.replace(GREETING, '');
    if (!spoken) return { status: heard ? 'greeting' : 'unknown', heard };

    const text = normalize(spoken);
    if (/^(?:cancel|never ?mind|stop|forget it|scratch that)\b/.test(text)) return { status: 'cancel', heard };

    const found = Object.keys(WORDS)
      .map((type) => ({ type, at: text.search(WORDS[type]) }))
      .filter((match) => match.at >= 0)
      .sort((a, b) => a.at - b.at);
    if (!found.length) return { status: 'unknown', heard };

    // A measured amount is the clearest sign of what the sentence is about.
    const type = AMOUNT.test(text) ? 'feeding' : found[0].type;
    const times = readTimes(text, context.now);
    const result = {
      status: 'entry',
      heard,
      replaces: null,
      needsTime: !!times.needsTime,
      also: found.map((match) => match.type).filter((other) => other !== type),
    };

    if (type === 'sleep') {
      Object.assign(result, sleep(text, times, context));
      if (!result.entry.end && context.nap) return { status: 'already-napping', heard, nap: context.nap };
    } else if (type === 'diaper') {
      result.entry = { type, start: iso(times.clocks[0] || times.ago || context.now), kind: diaper(text) };
    } else {
      result.entry = feeding(text, times, context);
    }
    result.missing = missing(result);
    return result;
  }

  // Answers the question named by result.missing and returns the updated result.
  function fill(result, value) {
    const entry = Object.assign({}, result.entry);
    if (result.missing === 'kind') entry.kind = value;
    if (result.missing === 'feedKind') {
      entry.kind = value;
      if (value === 'breast') { delete entry.amount; delete entry.unit; delete entry.milk; entry.side = entry.side || null; }
    }
    if (result.missing === 'amount') entry.amount = Number(value);
    if (result.missing === 'side') entry.side = value;
    if (result.missing === 'duration') entry.start = iso(Date.parse(entry.end) - Number(value) * MIN);
    const next = Object.assign({}, result, { entry });
    next.missing = missing(next);
    return next;
  }

  // "Cancel" or "never mind" while Loggy is waiting for a detail.
  function isCancel(raw) {
    return /^(?:no|nope|no thanks|cancel|never ?mind|stop|forget it|scratch that)$/.test(normalize(String(raw).replace(GREETING, '')));
  }

  // A short spoken answer to the follow-up question ("left", "4 ounces"). Null if it isn't one.
  function answer(result, raw) {
    const text = normalize(String(raw).replace(GREETING, ''));
    if (!result.missing || !text || text.split(' ').length > 4) return null;
    const number = text.match(/\d+(?:\.\d+)?/);
    let value = null;
    if (result.missing === 'kind') value = diaper(text);
    if (result.missing === 'feedKind') value = /\bbottle\b/.test(text) ? 'bottle' : /\b(?:breast|nurs\w*)\b/.test(text) ? 'breast' : null;
    if (result.missing === 'side') value = /\bboth\b/.test(text) ? 'both' : /\bleft\b/.test(text) ? 'left' : /\bright\b/.test(text) ? 'right' : null;
    if (result.missing === 'amount' && number) {
      const unit = /\b(?:ml|mls|milli\w+)\b/.test(text) ? 'ml' : /\b(?:oz|ounces?)\b/.test(text) ? 'oz' : result.entry.unit;
      const amount = Number(number[0]);
      if (amount >= RANGE[unit][0] && amount <= RANGE[unit][1]) {
        return fill(Object.assign({}, result, { entry: Object.assign({}, result.entry, { unit }) }), amount);
      }
    }
    if (result.missing === 'duration') {
      const length = durations(text)[0];
      value = length ? Math.round(length / MIN) : number ? Number(number[0]) : null;
    }
    return value ? fill(result, value) : null;
  }

  TotLog.voice = {
    supported: !!Recognition && secure,
    canMeter: canUseMic,
    canRecord: canUseMic && !!window.MediaRecorder,
    listen,
    wake,
    canSpeak,
    speak,
    prime,
    chime,
    openMeter,
    record,
    parse,
    fill,
    answer,
    isCancel,
  };
})();
