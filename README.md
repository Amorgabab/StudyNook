<div align="center">

# StudyNook

**A focus timer that closes distracting apps and blocks distracting websites while you study.**

Pomodoro and free-focus timer · app guard · website blocking · Iron sessions · progress tracking<br>
English · العربية · Français · Español

[Website](https://amorgabab.github.io/StudyNook/) · [Design docs](studynook/docs/UI-REDESIGN-SPEC.md) · [Report an issue](https://github.com/Amorgabab/StudyNook/issues)

[![Latest release](https://img.shields.io/github/v/release/Amorgabab/StudyNook?label=release&color=C8643F)](https://github.com/Amorgabab/StudyNook/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Amorgabab/StudyNook/total?color=C8643F)](https://github.com/Amorgabab/StudyNook/releases)
[![Stars](https://img.shields.io/github/stars/Amorgabab/StudyNook?style=flat&color=C8643F)](https://github.com/Amorgabab/StudyNook/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Windows](https://img.shields.io/badge/platform-Windows-0078D6)](https://github.com/Amorgabab/StudyNook/releases/latest)
[![CI](https://github.com/Amorgabab/StudyNook/actions/workflows/ci.yml/badge.svg)](https://github.com/Amorgabab/StudyNook/actions/workflows/ci.yml)

### [Download for Windows (free)](https://github.com/Amorgabab/StudyNook/releases/latest)

Free and open source · no account · no ads · no tracking

<img src="docs/assets/demo.gif" alt="A short tour of StudyNook: picking a task, using its planned time, starting a 25-minute focus round with its round dots, then the Tasks, Apps, Websites and Progress pages" width="880">

</div>

## Why StudyNook

Most blockers only cover one thing, and they are easy to switch off in a weak moment. StudyNook covers the programs on your computer **and** the websites in your browser, keeps working when its window is hidden, and has an optional **Iron** mode that makes giving up take effort. It has no account, no cloud and no tracking, and it makes no internet connections of its own: everything stays in one folder on your PC.

If StudyNook helps you study, please **[give it a star](https://github.com/Amorgabab/StudyNook/stargazers)** It is free, made by one person, and stars are how other students find it.

## Features

| | |
|---|---|
| **Focus timer** | Pomodoro rounds with breaks, shown as round dots under the countdown, or one free-focus block of any length up to 9 h 59 min. Keeps running from the tray, with an optional always-on-top mini timer. |
| **App guard** | Closes the programs you list while you focus. Blocklist or allowlist mode, with a warning countdown, instant close, or reminder-only. System processes are never touched, and in allowlist mode only programs with a visible window are closed (background and tray programs are left alone). |
| **Website blocking** | A Chrome, Edge or Brave extension blocks distracting sites, including single paths such as `youtube.com/shorts`. If StudyNook is closed mid-session the extension keeps blocking until the session would have ended. Study links attached to a task always stay open. |
| **Normal and Iron sessions** | A normal session is gentle: you can edit your lists, switch blocking off, end the session or close the app whenever you like. Quit from the tray keeps the session, and it continues the next time you open StudyNook. An Iron session is a promise to yourself: the blockers can't be paused or switched off, blocking more is instant but removing a blocked app or site (or allowing a new one) asks "Are you sure?" and then waits 60 seconds, StudyNook can't be closed until the session ends, ending early needs a 60-second cool-down and a typed sentence, and the switch stays locked for days you choose. If the extension disappears, the browser is closed after about 90 seconds. Blocklist or allowlist is your choice in both. |
| **Crash recovery** | In an Iron session, if the app is killed a small background helper reopens it and the session continues where it left off. After a crash in a normal session, the session continues the next time you open StudyNook. |
| **Tasks and notes** | Task cards with a subject colour, a progress bar, planned minutes or Pomodoro sets, and study sources (websites, files, folders and installed programs) that open in one click. Plain-text notes with PDF attachments that save as you type. |
| **Progress** | XP, levels, streaks, a daily focus goal, a 13-week activity map, 24 achievements and a companion that grows with your focus time. |
| **Made for everyone** | Light, dark, system or automatic theme. English, Arabic (full right-to-left layout), French and Spanish. Labelled controls and a visible keyboard focus. |

## Screenshots

<table>
  <tr>
    <td><img src="docs/assets/tasks-light.png" alt="Tasks page with task cards, subject colours, a progress bar for each task and its study sources" width="440"></td>
    <td><img src="docs/assets/websites-dark.png" alt="Websites page in dark mode with blocked and allowed site lists" width="440"></td>
  </tr>
  <tr>
    <td><img src="docs/assets/progress-light.png" alt="Progress page with level, streak, weekly chart and activity map" width="440"></td>
    <td><img src="docs/assets/settings-dark.png" alt="Blocking settings in dark mode" width="440"></td>
  </tr>
  <tr>
    <td><img src="docs/assets/arabic-light.png" alt="The Focus page in Arabic with the layout mirrored right to left" width="440"></td>
    <td><img src="docs/assets/blocked-light.png" alt="The page shown in the browser in place of a blocked website" width="440"></td>
  </tr>
</table>

## Install

StudyNook is built for **Windows**.

**Installer.** Download the latest `StudyNook-Setup-<version>.exe` from the [latest release](https://github.com/Amorgabab/StudyNook/releases/latest) and run it.

The installer is not code-signed, so Windows SmartScreen may say "Windows protected your PC" or show "unknown publisher". Click **More info**, then **Run anyway**. You can read the source in this repository.

**From source.** You need [Node.js](https://nodejs.org) (LTS).

```bash
git clone https://github.com/Amorgabab/StudyNook.git
cd StudyNook/studynook
npm install
npm start
```

To build the installer yourself, run `Make-Installer.bat` in the `studynook` folder (it runs `npm install` and `npm run dist`, then opens the installer).

### Connect the browser extension

Website blocking needs the extension, which is bundled with the app:

1. Open Chrome, Edge or Brave and go to `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder (the Websites page shows its exact location and has a **Copy path** button).
4. Click the StudyNook extension icon, enter the pairing code shown on the Websites page, and click **Pair**.

## How it works

```
 StudyNook (Electron)  ──────────►  closes distracting programs (app guard)
   timer · data · tray
        │   127.0.0.1:47470 (token + pairing code, this computer only)
        ▼
 Browser extension (Manifest V3)  ─►  redirects blocked sites to a calm page
```

Everything is stored as readable JSON in `studynook/data/` (or your user-data folder when installed): settings, tasks, notes, progress, a daily backup (a .zip with your data and your notes' PDFs; the last seven are kept) and `lifecycle.log`. The extension talks only to the app on your own computer. See the in-app **Help** for details on every feature.

## Good to know

- Browsers never let an app stop you from removing or turning off an extension. StudyNook warns you if the extension stops responding during a focus, and in an Iron session it closes the browser. It cannot do more than that.
- Force-closing StudyNook during an Iron session is a speed bump, not a lock. It is relaunched, but ending every StudyNook process at once (including the hidden helper) defeats it. A normal session, or no session, is never relaunched.
- Iron mode protects a session that exists. It cannot start one for you, and it only holds while a session is running or paused.
- If StudyNook is closed while a focus is running, the extension keeps blocking until the session would have ended. A paused Iron focus keeps sites blocked for up to 12 hours after the last sync.
- Import data and Reset all data are refused while a session runs and while Iron holds your data (the Iron lock or the guarded lists).
- Backups and Export data are .zip files with your notes' PDFs inside, so they can be large if your notes hold many PDFs. Seven daily backups are kept.
- The app closes programs you choose with a forced close, so save your work before a focus session.
- Website blocking works in Chrome-family browsers only (Chrome, Edge, Brave).

## Development

Run everything from the `studynook` folder.

| Command | What it does |
|---|---|
| `npm start` | Run the app from source |
| `npm test` | Unit tests (plain Node, no Electron needed) |
| `npm run lint` | ESLint |
| `npm run smoke` | Boot the engine and the extension bridge in plain Node and talk to it like the extension does |
| `npm run dist` | Build the Windows installer into `dist-installer/` |

Pushes to `main` and pull requests run lint and the tests on Windows ([workflow](.github/workflows/ci.yml)).

**Project layout**

| Path | Contents |
|---|---|
| `studynook/app/main/` | Electron main process: data store, timer engine, app guard, extension bridge, watchdog, IPC |
| `studynook/app/ui/` | The windows: plain HTML, CSS and JavaScript (no bundler), pages, help articles |
| `studynook/app/shared/` | Pure modules shared by main and the windows: progress, Iron rules, themes, translations, icons |
| `studynook/extension/` | The Manifest V3 browser extension |
| `studynook/tests/` | Unit and integration tests |
| `studynook/docs/` | Design specification and engineering notes |
| `docs/` | This project's website (GitHub Pages) |

Contributor notes for working in the code, including the rules that are easy to break, are in [`CLAUDE.md`](CLAUDE.md). The design system is described in [`studynook/docs/UI-REDESIGN-SPEC.md`](studynook/docs/UI-REDESIGN-SPEC.md).

## License

StudyNook is open source under the [MIT License](LICENSE). You may use, copy, modify and share it, including commercially, as long as you keep the copyright notice (Copyright (c) 2026 Amorgabab) and the license text in every copy. Pull requests, issues, translations and ideas are welcome, and sharing StudyNook with a friend who studies helps too.

Third-party components keep their own licenses: the Inter typeface (SIL OFL 1.1), Lucide icons (ISC) and Electron (MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
