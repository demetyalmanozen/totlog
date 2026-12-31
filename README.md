# TotLog

A mobile-first baby log app for naps, feedings and diapers, developed and improved based on real user experience research results.

## Run it

```bash
python3 -m http.server 5517
```

Then open <http://localhost:5517>. VS Code Live Server and GitHub Pages work too. On a desktop the app sits in a phone frame.

## What you can do

- **Log by tapping:** on Home, tap Sleep, Feeding or Diaper. While a nap is going, tapping Sleep ends it.
- **Log by voice:** open Voice Log and say "Hey, Loggy, 4 oz bottle of formula".
- **Undo:** each tapped save or delete shows an Undo button for a few seconds.
- **Edit or delete:** tap any row in Timeline.
- **Profile and photo:** tap the profile button (top left) to edit the first name, birthday and sex, or tap + to add a photo. The photo then replaces the profile icon on the other screens.
- **Reset Sample Data:** Settings (gear, top right). A pop-up offers **Clear all data** (removes every log, keeps the profile), **Restore original sample data** (the Figma sample and profile, dated today and yesterday) or **Cancel**.

Caregivers and Customize are not built yet.

## Your data

Entries, the profile and the photo are saved in `localStorage`, in this browser only. The photo is cropped square, shrunk, and never uploaded. Pictures the browser can't open (HEIC outside Safari, for example) are declined. Nothing syncs between devices, and each address (including each port) has its own data. If storage is unavailable, such as in some private windows, entries last until the tab closes.

## Sample data

The sample is copied from the Figma screens: two days of entries, plus the Trends and Overview figures and wording. Figma's January 21 is shown as today and January 20 as yesterday, and the sample child is 6 months and 1 week old. The dates move with the calendar until you log, edit or delete an entry; after that they stay put. Figma's figures don't all add up from the entries; they are shown as written until you change an entry they cover, after which that part is calculated.

## Voice and browser caveats

These come from how the browser speech APIs generally behave. **Voice has not been tested on real devices or with a real microphone for this draft**, so check each browser you care about.

| Browser | What to expect |
| --- | --- |
| Chrome, Edge (desktop and Android) | Speech recognition works through `webkitSpeechRecognition`. Audio is sent to the browser maker's servers, so it needs a connection. |
| Safari (macOS, iOS) | Supported with quirks: Siri or Dictation may need to be on, sessions end often, and results are not always marked final. |
| Firefox | No speech recognition. Voice Log offers typing, or a voice note to play back while you type. |
| Other iOS browsers and in-app web views | Support varies. Assume typing may be the only option. |

- **Secure address required:** the microphone works on `https://` or `localhost`. Opening `index.html` as a file, or visiting your computer's network IP over `http://` from a phone, won't give reliable voice.
- **"Hey, Loggy" only works while Voice Log is on screen.** It is not a background wake word, and it stops when the tab is hidden or the screen locks.
- **English (US) only.** The parser is rule-based, so check what it heard. Noise, accents and unusual phrasing can cause misses.
- **Privacy:** recognition may process audio off the device. Voice notes recorded in the fallback stay on the page and are not saved.
- **Spoken replies** may stay silent until you have tapped the page once.
- **Level meter:** shown on mouse-and-trackpad devices only. Phones use a simple animation, because a second microphone stream can cut off recognition.

## Other notes

- Fonts load from Google Fonts; offline, system fonts are used.
- The age-based notes and sleep tips in `js/summary.js` have not been reviewed against medical guidance.

## Files

| File | Holds |
| --- | --- |
| `js/app.js` | Tab switching, top bar, desktop frame |
| `js/baseline.js` | The fixed sample data from the Figma screens |
| `js/storage.js` | Saving, reset, shared wording |
| `js/voice.js`, `js/components/voice-sheet.js` | Speech capture, parser, Voice Log |
| `js/components/home.js` | Home, log and edit forms, Undo, reset |
| `js/components/overview.js`, `trends.js`, `js/summary.js` | Overview |
| `js/components/timeline.js` | Timeline |
| `js/components/profile.js` | Child's Profile and photo |

## Sample photo

`assets/sample-baby.jpg` is cropped from [Baby lying on white towel](https://commons.wikimedia.org/wiki/File:Baby_lying_on_white_towel.jpg) (Wikimedia Commons, originally Pixabay, CC0). CC0 covers copyright only; the file page warns that the person shown may still have personality rights.
