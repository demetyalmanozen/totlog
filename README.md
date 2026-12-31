<p align="center">
  <img src="assets/logo.png" alt="TotLog logo" width="120">
</p>

<h1 align="center">TotLog</h1>

<p align="center">
  A calm, mobile-first baby tracking app for logging sleep, feedings, and diapers by tap or by voice.
</p>

<p align="center">
  HTML · CSS · JavaScript · No build step · No account
</p>

---

## Contents

- [About](#about)
- [Features](#features)
- [Getting started](#getting-started)
- [How to use TotLog](#how-to-use-totlog)
- [Sample data](#sample-data)
- [Privacy and storage](#privacy-and-storage)
- [Browser support](#browser-support)
- [Project structure](#project-structure)
- [Status and limitations](#status-and-limitations)
- [Credits](#credits)

## About

TotLog, an app developed and improved based on a real user experience research, that helps parents and caregivers keep track of a baby's day without fuss. Log a nap, bottle or diaper in a couple of taps, or say it out loud when your hands are full. The app then turns those entries into a plain-language overview, simple trends and a day-by-day timeline.

The design follows a light, gentle style: no alarms, no red warnings, and a day with nothing logged is simply left empty.

### Interact with the app here: https://demetyalmanozen.github.io/totlog/

## Features

| Screen | What it does |
| --- | --- |
| **Home** | Shows the latest sleep, feeding and diaper, and logs a new one with a tap |
| **Overview** | *Overview of Today*: a short, age-aware summary. *Trends & Numbers*: eight-day charts and averages |
| **Voice Log** | Hands-free logging with "Hey, Loggy", with typing as a backup |
| **Timeline** | Every entry by week and day, with edit and delete |
| **Child's Profile** | First name, birthday, sex and photo |
| **Settings** | Clear all data or restore the sample data |

## Getting started

You need a modern web browser. There is nothing to install or build.

1. Open a terminal in the project folder.
2. Start a local web server:

   ```bash
   python3 -m http.server 5517
   ```

3. Visit <http://localhost:5517>.

The **Live Server** extension for VS Code and **GitHub Pages** work too. On a desktop, TotLog appears inside a phone frame, which you can switch off with **Show device frame**.

> Opening `index.html` directly as a file is not recommended, because voice input won't work reliably.

## How to use TotLog

### Log an activity

1. Go to **Home**.
2. Tap the **Sleep**, **Feeding** or **Diaper** card.
3. Adjust the details and tap **Save**.

The time is filled in for you, and you can change it. If a nap is in progress, tap **Sleep** again to end it.

### Log with your voice

1. Go to **Voice Log** and allow the microphone if asked.
2. Say **"Hey, Loggy"**, followed by what happened:

   | Try saying | Logs |
   | --- | --- |
   | "Hey, Loggy, 4 oz bottle of formula" | A bottle feeding |
   | "Hey, Loggy, wet diaper 10 minutes ago" | A diaper change |
   | "Hey, Loggy, napped for 45 minutes" | A nap |

3. If a detail is missing, Loggy asks for it. Otherwise the entry is saved right away.

Say **"cancel"** to drop an entry that isn't saved yet. If your browser can't listen, use **Type or record** instead.

### Fix a mistake

- **Just saved or deleted something?** Tap **Undo** in the message that appears.
- **Older entry?** Open **Timeline**, tap the entry, then edit or delete it.

### Check on the day

- **Overview → Overview of Today:** tap Sleep, Feeding or Diaper to open its summary.
- **Overview → Trends & Numbers:** compare the latest logged day with earlier ones.
- **Timeline:** pick a week at the top to see its entries.

### Set up your child's profile

1. Tap the round profile button at the top left.
2. Enter the first name, birthday and sex, then tap **Save**.
3. Tap **+** to add a photo.

### Start over

Tap the gear at the top right, then **Reset Sample Data**, and choose:

| Option | Result |
| --- | --- |
| **Clear all data** | Removes every log and keeps the profile |
| **Restore original sample data** | Brings back the sample logs and profile, and removes your changes |
| **Cancel** | Changes nothing |

## Sample data

TotLog opens with example data for **Hazel**, a baby of 6 months and 1 week, taken from the original Figma designs: two days of entries, shown as today and yesterday, plus trend figures and written summaries.

- The sample dates move with the calendar until you log, edit or delete an entry. After that they stay as they are.
- The design's summary figures don't all match its individual entries. They appear as designed until you change an entry they cover, and are calculated from then on.
- Some sample entries are timed up to 2:10 pm, so earlier in the day they appear ahead of the clock.

## Privacy and storage

- Entries, profile and photo are saved in your browser's `localStorage`. There is no account and no TotLog server.
- Nothing syncs between devices. Each browser and web address keeps its own data.
- Photos are cropped and shrunk on your device and are not uploaded.
- In some private windows, storage is unavailable and entries last only until the tab closes.
- **Voice:** your browser's speech service may send audio off the device to turn it into text. Voice notes are not saved.
- Fonts are loaded from Google Fonts. Offline, system fonts are used.

## Browser support

Tapping and typing are the core of the app. Voice depends on the browser:

| Browser | Voice input |
| --- | --- |
| Chrome and Edge (desktop, Android) | Supported; needs an internet connection |
| Safari (macOS, iOS) | Supported with quirks; Siri or Dictation may need to be on |
| Firefox | Not supported; type or record a voice note |
| Other iOS browsers and in-app views | Varies |

> **Voice has not been tested on real devices or with a real microphone.** The table reflects how browser speech features generally behave.

Voice also requires the following:

- A secure address: `https://` or `localhost`.
- The Voice Log screen to be open. "Hey, Loggy" is not a background wake word.
- English (US). Check what Loggy heard, especially in noisy rooms.

## Project structure

```text
totlog/
├── index.html              App shell
├── styles.css              All styling
├── assets/                 Logo, icons and sample photo
└── js/
    ├── app.js              Navigation, top bar and device frame
    ├── baseline.js         Sample data from the designs
    ├── storage.js          Saving, reset and shared wording
    ├── summary.js          Daily summaries and trend figures
    ├── voice.js            Speech capture and phrase parser
    └── components/         One file per screen
```

## Status and limitations

TotLog is a front-end prototype.

- **Caregivers** and Home's **Customize** button are not built yet.
- It has been checked in a built-in desktop browser at phone widths. Safari, Firefox, real phones and screen readers are still untested.

> **Not medical advice.** The age-based notes and sleep tips have not been reviewed against medical guidance. Ask your pediatrician about your child's sleep, feeding and health.

## Credits

The sample photo, `assets/sample-baby.jpg`, is cropped from [Baby lying on white towel](https://commons.wikimedia.org/wiki/File:Baby_lying_on_white_towel.jpg) (Wikimedia Commons, originally Pixabay, CC0). CC0 covers copyright only; the file page warns that the person shown may still have personality rights.
