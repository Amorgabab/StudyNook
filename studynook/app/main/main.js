/* ============================================================
   StudyNook · main.js — application entry point
   ------------------------------------------------------------
   Wires together:
     store.js      → your data (data/data.json)
     session.js    → focus timer engine
     guardian.js   → app blocker
     sync-server.js→ localhost bridge for the Chrome extension
     windows       → main window, mini floating timer, reminder card
     tray          → little nest icon in your taskbar
   Every UI action arrives over IPC (see preload.js) and every
   interesting moment is broadcast back as an event.
   ============================================================ */
'use strict';

const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, shell, dialog, nativeImage, nativeTheme, screen, powerMonitor, safeStorage } = require('electron');
const { IdleWatch } = require('./idle.js');
const path = require('path');
const fs = require('fs');

const { Store, isBlank } = require('./store.js');
const BackupFile = require('./backup-file.js');
const { clampToArea } = require('./bounds.js');
const { writeFileAtomic } = require('./atomic.js');
const Watchdog = require('./watchdog.js');
const Seal = require('./seal.js');
const { SessionEngine } = require('./session.js');
const Iron = require('../shared/iron.js');
const { Guardian } = require('./guardian.js');
const { SyncServer } = require('./sync-server.js');
const progress = require('../shared/progress.js');

const Lifecycle = require('./lifecycle.js');
const I18n = require('../shared/i18n.js');
const Prefs = require('../shared/uiprefs.js');
const TaskProgress = require('../shared/task-progress');
const { registerIpc } = require('./ipc.js');
const { createWatch } = require('./watch.js');
const { createSnapshots } = require('./snapshot.js');

const APP_ROOT = path.join(__dirname, '..', '..');          // project folder
// Packaged (installed) apps keep data in the user's AppData room; dev keeps it in the project folder.
// NOOK_DATA_DIR (tests and side-by-side checks only) points both StudyNook's files and Chromium's profile at
// a throwaway folder, so a check never touches the installed app's data.
// Dev runs only: the installed app always uses its own folder (a packaged test profile uses --user-data-dir).
const TEST_DIR = !app.isPackaged && process.env.NOOK_DATA_DIR ? process.env.NOOK_DATA_DIR : '';
const DATA_DIR = TEST_DIR || (app.isPackaged ? app.getPath('userData') : path.join(APP_ROOT, 'data'));
if (TEST_DIR) { fs.mkdirSync(DATA_DIR, { recursive: true }); app.setPath('userData', DATA_DIR); }
const SOUNDS_DIR = app.isPackaged ? path.join(app.getPath('userData'), 'sounds') : path.join(APP_ROOT, 'assets', 'sounds');
// The recordings that ship with the installer (copied by electron-builder's extraResources). Files the user
// puts in SOUNDS_DIR win over these; in dev SOUNDS_DIR is already assets/sounds.
const BUNDLED_SOUNDS_DIR = app.isPackaged ? path.join(process.resourcesPath, 'sounds') : null;
const EXT_DIR = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(APP_ROOT, 'extension');
const UI = (f) => path.join(__dirname, '..', 'ui', f);
const ASSET = (f) => path.join(APP_ROOT, 'assets', f);
const APP_ID = 'app.studynook.desktop';
// Windows picks the right size out of the multi-size .ico (16 to 256 px) for the title bar, taskbar and tray.
const APP_ICON = process.platform === 'win32' ? ASSET('icon.ico') : ASSET('icon-256.png');
// Plain-text trail of boots, quits, crashes and watchdog relaunches (data/lifecycle.log).
const lifeLog = Lifecycle.makeLogger(path.join(DATA_DIR, 'lifecycle.log'), 'app');

let store, session, guardian, server;
let win = null, miniWin = null, remindWin = null, tray = null;
let idleWatch = null;
let rendererReloads = 0;     // crash-reload budget for the main window
const START_HIDDEN = process.argv.includes('--hidden');   // launched at Windows sign-in → stay in the tray

/** Text in the user's chosen language (same dictionary as the windows). */
const T = (key, vars) => I18n.t(key, vars, Prefs.normLang(store && store.data.settings.language));
const mins = (n) => { I18n.setLang(Prefs.normLang(store && store.data.settings.language)); return I18n.minutes(n); };
function addFeed(d, entry) {
  d.feed = d.feed || [];
  d.feed.unshift(Object.assign({ t: Date.now(), emoji: '' }, entry));
  if (d.feed.length > 40) d.feed.length = 40;
}
/** Resolved light/dark right now (for native window backgrounds before the page paints). */
function resolvedTheme() { return Prefs.resolveTheme(store ? store.data.settings.theme : 'system', nativeTheme.shouldUseDarkColors, new Date().getHours()); }

/* ---------- interrupted-session recovery (task manager / crash / power loss) ----------
   The engine persists its exact state to session.json every few seconds.
   On boot we RESTORE it instead of wiping it: after an "End task" kill the
   session continues right where it left off (dead time doesn't count), so
   you never have to start from scratch. Only genuinely unrecoverable states
   (stale/corrupt file, or a focus whose full length elapsed while dead) are
   salvaged as credit + a feed note. */
const SESSION_FILE = () => path.join(DATA_DIR, 'session.json');
const STALE_MS = 12 * 60 * 60 * 1000;   // older than this → not worth restoring

function readSessionFile() {
  const f = SESSION_FILE();
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
}

/* The protected copy (seal.js): created once the app is ready, since the OS encryption needs that. */
let seal = null;
let lastSealedStart = 0;   // startedAt of the session the seal last held, for its "ended" record
function writeSessionCopies(st) {
  if (st) lastSealedStart = Number(st.startedAt) || lastSealedStart;
  /* A session that ended is remembered by its start, so the extension's copy of it is never restored
     (finished rounds also log rows with that start, so the history alone cannot tell). */
  else if (lastSealedStart && store && !(store.data.endedStarts || []).includes(lastSealedStart)) {
    const ended = lastSealedStart;
    store.mutate((d) => { d.endedStarts = [ended].concat(d.endedStarts || []).slice(0, 20); });
  }
  try { if (seal) seal.save(st, lastSealedStart); } catch (e) { /* session.json still gets written */ }
  try {
    const f = SESSION_FILE();
    if (!st) { if (fs.existsSync(f)) fs.unlinkSync(f); return; }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileAtomic(f, JSON.stringify(st));
  } catch (e) {}
}

/** Was this saved focus round already credited? handlePhaseEnd saves data.json (credit + lastCredit) before the
    engine rewrites session.json, so a kill in between leaves a session file in a round that was credited. */
function roundAlreadyCredited(s) {
  const lc = store.data.lastCredit;
  return !!s && s.phase === 'focus' && !!lc && lc.startedAt === Number(s.startedAt) && lc.round === (Number(s.roundIdx) || 0) + 1;
}

/** Credit + feed note for a session that can't be resumed any more. */
function salvageInterruptedSession(s, why) {
  if (s && s.startedAt) lastSealedStart = Number(s.startedAt) || lastSealedStart;
  if (!s || !s.active) { writeSessionCopies(null); return; }
  /* Only the open focus round is new: every finished round was credited when it ended (accumSec is the
     whole session, so crediting it counted those rounds twice). The task gets the minutes too. */
  /* handlePhaseEnd saves data.json (with the credit and lastCredit) BEFORE the engine rewrites session.json, so
     a kill in between leaves a session file still in a round that was already credited: count it once. */
  const credited = roundAlreadyCredited(s);
  const minutes = s.phase === 'focus' && !credited ? Math.floor(SessionEngine._phaseBankedSec(s) / 60) : 0;
  const iron = !!s.iron;   // the saved session's own mode, not the switch as it is now
  if (minutes > 0 && !iron) {
    store.mutate((d) => {
      progress.focusRewards(d, minutes, false, { abandoned: true });
      TaskProgress.credit(d.tasks.find((t) => t.id === s.taskId), { phase: 'focus', minutes, completed: false, mode: s.mode });
      d.lastCredit = { startedAt: Number(s.startedAt), round: (Number(s.roundIdx) || 0) + 1 };   // a kill before the copies go cannot credit it again
    });
  }
  const whyKey = { 'the focus round finished while the app was closed': 'main.why.finished', 'unknown phase in saved state': 'main.why.corrupt' }[why] || 'main.why.closed';
  store.mutate((d) => addFeed(d, { kind: 'warn', text: T(iron ? 'main.feed.interruptedIron' : 'main.feed.interrupted', { why: T(whyKey), min: mins(minutes) }) }));
  /* The credit is on disk before the session copies go: a kill in between must not lose the round's minutes. */
  store.saveNow();
  writeSessionCopies(null);
}

let watchdogAsked = false;   // true while the current session has already triggered a watchdog check
function recoverInterruptedSession() {
  const file = readSessionFile();
  const sealRes = seal ? seal.load() : { ok: false, why: 'missing' };
  /* Three copies (seal.js): the protected seal wins over session.json; session.json alone is used only
     when the seal is missing or broken; the extension's copy is offered later (restoreFromExtension). */
  const pick = Seal.choose(sealRes, file);
  if (pick.conflict) lifeLog('session-file-overridden', { by: 'seal', fileActive: !!(file && file.active) });
  if (sealRes.ok && sealRes.st && !sealRes.st.active) lastSealedStart = Number(sealRes.st.endedStartedAt) || 0;
  if (!sealRes.ok && sealRes.why === 'tampered') lifeLog('seal-unreadable');
  const s = pick.st;
  if (!s) { if (file) { try { fs.unlinkSync(SESSION_FILE()); } catch (e) {} } return; }
  if (!s.active) { writeSessionCopies(null); return; }
  const age = Date.now() - (Number(s.savedAt) || 0);
  if (!(s.savedAt > 0) || age > STALE_MS) { salvageInterruptedSession(s, 'app closed mid-focus'); return; }
  // Pure pre-flight check (shared with the engine so both agree on the math):
  // a running FOCUS whose entire length elapsed while the app was dead has
  // nothing left to resume — bank whatever was actually focused and move on.
  const chk = SessionEngine.recoverable(s);
  if (!chk.ok) { salvageInterruptedSession(s, chk.why); return; }
  // Otherwise: restore exactly where it was left off. session.restore()
  // rebuilds the countdown from the saved state (dead time is free), starts
  // the tick loop, and re-derives the iron flag — then we keep persisting so
  // another kill can be recovered again. Wrapped in try/catch so even a bug
  // or a half-corrupt snapshot can never block the app from booting: worst
  // case we fall back to salvaging the earned minutes.
  let st = null;
  try { st = session.restore(s); } catch (e) { console.error('[recover]', e); st = null; }
  if (!st || !st.active) { salvageInterruptedSession(s, 'app closed mid-focus'); return; }
  if (roundAlreadyCredited(s)) { st = session.finishCreditedRound(); lifeLog('round-already-credited', { round: s.roundIdx + 1 }); if (!st.active) return; }
  session._persist();
  lifeLog('session-restored', { phase: st.phase, remainingSec: st.remainingSec, from: pick.source });
  const fromSeal = pick.source === 'seal' && (pick.conflict || !file);
  store.mutate((d) => addFeed(d, { kind: 'info', text: T(fromSeal ? 'main.feed.restoredSeal' : 'main.feed.restored') }));
}

/** The extension sent back the last state the app gave it (sync-server /keep). Used only when the app has
    no session and its own copies are gone: someone deleted session.json and the seal. */
function restoreFromExtension(keep) {
  if (!session || session.isActive()) return false;
  /* Ended sessions, recorded when each one ends. History rows cannot tell: a finished or skipped round logs a
     row with its session's start while the session goes on. (Sessions that ended before 1.7.0 are older than
     the staleness limit, which acceptExtensionCopy checks too.) */
  const endedStarts = store.data.endedStarts || [];
  const sealRes = seal ? seal.load() : { ok: false, why: 'missing' };
  if (!Seal.acceptExtensionCopy(keep, sealRes, endedStarts, Date.now(), STALE_MS)) return false;
  if (!SessionEngine.recoverable(keep).ok) return false;
  let st = null;
  try { st = session.restore(keep); } catch (e) { st = null; }
  if (!st || !st.active) return false;
  if (roundAlreadyCredited(keep)) { st = session.finishCreditedRound(); if (!st.active) return false; }
  session._persist();
  lifeLog('session-restored', { phase: st.phase, remainingSec: st.remainingSec, from: 'extension' });
  store.mutate((d) => addFeed(d, { kind: 'warn', text: T('main.feed.restoredExt') }));
  if (win) { win.show(); win.focus(); }
  return true;
}

/* ---------- one-time migration from the old folder-based install ---------- */
function migrateOldData() {
  try {
    if (!app.isPackaged) return;
    const target = path.join(DATA_DIR, 'data.json');
    if (fs.existsSync(target)) return;
    const dl = app.getPath('downloads');
    const cands = [
      path.join(dl, 'studynook', 'studynook', 'data', 'data.json'),
      path.join(dl, 'studynook', 'data', 'data.json')
    ];
    for (const c of cands) {
      if (fs.existsSync(c)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.copyFileSync(c, target);
        console.log('[migrate] imported your data from', c);
        return;
      }
    }
  } catch (e) { console.error('[migrate]', e.message); }
}

/* ---------- daily automatic backups (keep newest 7) ---------- */
function writeBackup() {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.zip`;
  BackupFile.writeBackupFile(path.join(dir, name), store.data, path.join(DATA_DIR, 'attachments'));   // the data plus the notes' PDFs
  return name;
}
function ensureBackups() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const p = (n) => String(n).padStart(2, '0');
    const d = new Date();
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const list = () => fs.readdirSync(dir).filter(BackupFile.isBackupName).sort();   // .zip, and .json from older versions
    let all = list();
    // a blank profile next to older backups is not backed up: rotating those out would lose the last good data
    const skip = all.length > 0 && isBlank(store.data);
    if (!skip && !all.some((f) => f.includes(today))) { writeBackup(); all = list(); }
    while (all.length > 7) fs.unlinkSync(path.join(dir, all.shift()));
  } catch (e) { console.error('[backup]', e.message); }
}

/* Everything the extracted modules (ipc.js, watch.js, snapshot.js) need.
   Live objects (store, session, guardian, server) are added in whenReady. */
const ctx = {
  app, ipcMain, shell, dialog, nativeTheme, nativeImage, DATA_DIR, SOUNDS_DIR, BUNDLED_SOUNDS_DIR, EXT_DIR,
  extConnected: false,     // is the Chrome extension talking to the bridge?
  gateCleared: false,      // iron session: window-close gate passed?
  T, notify, broadcast, pushSnapshot, addFeed, lifeLog, snapshotFor,
  grantXp, sendRewardEvents, grantAchievements, writeBackup, applyLoginItem, buildTrayMenu, hideReminderWindow, quitApp: () => app.quit(),
  trayHint: () => trayHint(),
  win: () => win
};

/* ------------------------------------------------------------
   Boot
------------------------------------------------------------ */
/* The installed app never runs with a debugger attached (devtools-lock.js). */
const DevtoolsLock = require('./devtools-lock.js');
const debugSwitch = app.isPackaged ? DevtoolsLock.debugSwitch(app.commandLine, process.argv) : '';
if (debugSwitch) { lifeLog('refused-debug-switch', { switch: debugSwitch }); app.exit(0); }
const gotLock = !debugSwitch && app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

/* The relaunch helper must already exist when an "End task" lands, including one seconds after the app
   opens. The 2-second timer in watch.js used to start it, which left the first ~2 s unprotected: a kill
   then was never relaunched. So start it here, as soon as the session file says one is active. */
function startWatchdogEarly() {
  try {
    const s = Seal.watchView(DATA_DIR);   // session.json, or the seal's header if session.json was deleted
    // Only an Iron session is relaunched; a normal session may be closed freely.
    if (!(s && s.active && s.iron && Number(s.savedAt) > 0 && Date.now() - Number(s.savedAt) <= Watchdog.STALE_MS)) return;
    const started = Watchdog.ensure({
      execPath: process.execPath, scriptPath: path.join(__dirname, 'watchdog.js'), mainPid: process.pid,
      dataDir: DATA_DIR, launch: [process.execPath].concat(app.isPackaged ? [] : [app.getAppPath()])
    });
    if (started) lifeLog('watchdog-started', { watching: process.pid, early: true });
  } catch (e) { /* watch.js starts it a moment later anyway */ }
}
if (gotLock && !process.env.NOOK_SMOKE) startWatchdogEarly();
app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });

/* Local only: StudyNook's windows load files from the app folder and nothing else. Any http(s)/ws(s)/ftp
   request they could make (a stray image URL, a future feature, a hostile string) is cancelled here, before
   Chromium opens a connection. The extension bridge is a server on 127.0.0.1 and is not affected. */
const Offline = require('./offline.js');
Offline.switches(app);   // before ready: Chromium reads its switches at startup
/* Every window (main, mini timer, warning card) opens no popups and only shows the app's own local pages. */
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e, url) => { if (!/^file:/i.test(String(url || '')) || Offline.isRemoteFile(url)) e.preventDefault(); });
});
app.whenReady().then(() => {
  Offline.install(require('electron').session.defaultSession, lifeLog);
  // A second copy must not boot at all: it would race the first for the data
  // files, session.json recovery and the bridge port while it quits.
  if (!gotLock) return;
  // Installed app: drop Electron's default menu, whose shortcuts open DevTools (Ctrl+Shift+I, F12) and reload.
  if (app.isPackaged) Menu.setApplicationMenu(Menu.buildFromTemplate(DevtoolsLock.menuTemplate()));
  // Must equal build.appId: the installer's shortcuts carry this id, and Windows takes the taskbar
  // and notification icon from the shortcut whose id matches. Any other id left a blank icon there.
  if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
  // Sounds are optional. A read-only folder here used to throw out of boot and
  // leave the student with no window at all.
  try { fs.mkdirSync(SOUNDS_DIR, { recursive: true }); } catch (e) { console.error('[sounds]', e.message); }
  migrateOldData();
  store = new Store(path.join(DATA_DIR, 'data.json'));
  lifeLog('boot', { version: app.getVersion(), packaged: app.isPackaged, afterWatchdogRelaunch: process.argv.includes('--restarted-by-watchdog') });
  store.onSaveError = (e) => lifeLog('save-failed', { error: String(e && (e.code || e.message)) });
  if (store.restoredFrom) {
    lifeLog('data-restored-from-backup', { backup: store.restoredFrom });
    store.mutate((d) => addFeed(d, { kind: 'warn', text: T('main.feed.restoredBackup', { name: store.restoredFrom }) }));
    store.saveNow();
  }
  /* data.json exists but could not be read (locked by another program): nothing is saved over it this run. */
  if (store.unreadable) {
    lifeLog('data-unreadable', { error: store.unreadable });
    store.mutate((d) => addFeed(d, { kind: 'warn', text: T('main.feed.unreadable') }));
  }
  // A person opened the app: earlier relaunches no longer count against the crash-loop budget.
  if (!process.argv.includes('--restarted-by-watchdog')) Watchdog.resetHistory(DATA_DIR);
  progress.refreshStreak(store.data);
  ensureBackups();
  setInterval(ensureBackups, 60 * 60 * 1000);   // an app that lives in the tray for weeks still gets its daily backup
  applyLoginItem();
  // "System" theme: follow Windows live; every window re-resolves from the snapshot.
  nativeTheme.on('updated', () => pushSnapshot());

  /* --- headless smoke-test hook (used by `npm run smoke`) --- */
  if (process.env.NOOK_SMOKE) {
    const logFile = path.join(DATA_DIR, 'smoke.log');
    const slog = (m) => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.appendFileSync(logFile, new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} };
    global.__slog = slog;
    setTimeout(() => { slog('SMOKE OK — app booted, quitting'); store.saveNow(); app.quit(); }, 6000);
    process.on('uncaughtException', (e) => { slog('SMOKE CRASH ' + (e && e.stack || e)); app.exit(1); });
  }

  seal = Seal.createSeal({ dir: DATA_DIR, cipher: Seal.electronCipher(safeStorage, path.join(DATA_DIR, Seal.KEY_FILE)) });

  session = new SessionEngine({
    getSettings: () => store.data.settings.timer,
    isIronLocked: () => Iron.isLocked(store.data.settings.timer.ironLockedUntil, Date.now()),
    onTick: (st) => broadcast('tick', st),
    onSleepSkipped: (sec) => lifeLog('sleep-skipped', { sec }),   // the PC slept: the timer did not count it
    onState: () => {
      pushSnapshot();
      // An Iron session just started: bring the relaunch helper up at once instead of on the next 2 s tick.
      const on = !!(session && session.isIronSession());
      if (on && !watchdogAsked) { watchdogAsked = true; if (ctx.ensureWatchdog) ctx.ensureWatchdog(true); }
      if (!on) watchdogAsked = false;
      if (!(session && session.isActive())) trayHinted = false;
    },
    onPhaseEnd: (info) => handlePhaseEnd(info),
    /* A long session that ran to its end opens a short window to remove blocked apps and sites. */
    onSessionComplete: ({ focusMin }) => {
      if (focusMin < Iron.UNLOCK_SESSION_MIN) return;
      const until = Date.now() + Iron.UNLOCK_MIN * 60000;
      store.mutate((dd) => { dd.listsUnlockUntil = until; addFeed(dd, { kind: 'good', text: T('main.feed.unlocked') }); });
      lifeLog('lists-unlocked', { focusMin, until });
    },
    persist: (st) => writeSessionCopies(st)
  });

  // After an "End task" kill / crash: resume the persisted session exactly
  // where it left off (dead time doesn't count) instead of acting like it
  // never started. Must run after `session` exists — restore() starts the
  // tick loop and pushes the fresh snapshot to the window once it opens.
  recoverInterruptedSession();

  guardian = new Guardian({
    store,
    session,
    onEvent: (ev) => handleGuardEvent(ev),
    showReminder: (payload) => { showReminderWindow(payload); broadcast('reminder', payload); },
    hideReminder: () => { hideReminderWindow(); broadcast('reminder', null); }
  });
  guardian.start();

  /* Away: no mouse/keyboard input anywhere for settings.idle.afterMin minutes during a running focus → the
     timer pauses by itself (those minutes are handed back; blocking stays on) and the first input resumes it. */
  idleWatch = new IdleWatch({
    session,
    getIdleSec: () => powerMonitor.getSystemIdleTime(),
    getCfg: () => store.data.settings.idle,
    log: (ev, data) => lifeLog(ev, data),
    onPaused: (idleSec, backSec, remainingSec) => {
      store.mutate((dd) => addFeed(dd, { kind: 'info', text: T('main.feed.idlePaused') }));
      /* Say so: handing the away minutes back moves the timer (0:39 left after 2 away minutes shows 2:39),
         which looked like a bug when it happened without a word. */
      const rem = Math.max(0, Math.round(Number(remainingSec) || 0));
      const vars = { min: Math.max(1, Math.round((Number(idleSec) || 0) / 60)), time: Math.floor(rem / 60) + ':' + String(rem % 60).padStart(2, '0') };
      notify(T('main.n.idlePaused.t'), T('main.n.idlePaused.d', vars));
      pushSnapshot();
    },
    onResumed: () => {
      store.mutate((dd) => addFeed(dd, { kind: 'info', text: T('main.feed.idleResumed') }));
      notify(T('main.n.idleResumed.t'), T('main.n.idleResumed.d'));
      pushSnapshot();
    }
  });
  ctx.idle = idleWatch;
  idleWatch.start();

  server = new SyncServer({
    store, session,
    guardianArmed: () => guardian.isArmed(),
    onExtensionKeep: (keep) => restoreFromExtension(keep),
    onExtStatus: (ok) => { ctx.extConnected = ok; pushSnapshot(); }
  });
  server.start();
  Object.assign(ctx, { store, session, guardian, server });
  ctx.snapshots = createSnapshots(ctx);
  const watch = createWatch(ctx);
  ctx.ensureWatchdog = watch.ensureWatchdog;
  watch.ensureWatchdog(true);
  setInterval(watch.pollExtStatus, 10000);

  createMainWindow();
  createTray();
  screen.on('display-metrics-changed', clampMini);
  screen.on('display-removed', clampMini);
  setInterval(() => { if (store.data.settings.miniWindow && session.isActive()) ensureMini(); else hideMini(); watch.ensureWatchdog(); }, 2000);

  registerIpc(ctx);
});

app.on('window-all-closed', () => { lifeLog('window-all-closed'); app.quit(); });
let quitHeld = false;
app.on('before-quit', (e) => {
  lifeLog('before-quit', { sessionActive: !!(session && session.isActive()) });
  // Ended a session and quit within the extension's poll interval: it would keep blocking until the old
  // end time (it cannot tell a clean quit from an End task). Stay alive until it polls once more.
  try {
    const st = session && session.publicState();
    const blockingNow = !!(st && st.active && st.phase === 'focus' && (st.running || st.blockActive));
    if (!quitHeld && server && server.staleBlockingForExt(blockingNow)) {
      quitHeld = true;
      e.preventDefault();
      lifeLog('quit-held-for-extension');
      server.waitForPoll(8000).then(() => { lifeLog('quit-released'); app.quit(); });
      return;
    }
  } catch (err) { /* never block a quit on a bug here */ }
  try { guardian.stop(); server.stop(); store.saveNow(); } catch (err) { /* quitting anyway */ }
});
process.on('uncaughtException', (e) => {
  console.error('[crash]', e);
  lifeLog('uncaughtException', String((e && e.message) || e));
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.appendFileSync(path.join(DATA_DIR, 'crash.log'), new Date().toISOString() + ' ' + (e && e.stack || e) + '\n'); } catch (_) {}
});

/* ------------------------------------------------------------
   Windows
------------------------------------------------------------ */
function baseWindowOpts(extra) {
  return Object.assign({
    icon: APP_ICON,
    show: false,
    webPreferences: Object.assign({
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }, DevtoolsLock.webPreferences(app.isPackaged))
  }, extra);
}

function createMainWindow() {
  win = new BrowserWindow(baseWindowOpts({
    width: 1180, height: 780, minWidth: 960, minHeight: 640,
    frame: false, title: 'StudyNook', backgroundColor: resolvedTheme() === 'dark' ? '#171513' : '#F7F5F2'
  }));
  win.loadFile(UI('index.html'));
  // Started at sign-in → stay in the tray, unless a session was just restored.
  win.on('show', () => pushSnapshot());
  win.on('restore', () => pushSnapshot());
  win.once('ready-to-show', () => { if (!START_HIDDEN || session.isActive()) win.show(); });
  win.on('closed', () => { win = null; });
  // If the UI process crashes mid-session the student is left with a blank,
  // unclosable window and no timer. Reload it (the snapshot is re-pulled).
  win.webContents.on('render-process-gone', (_e, details) => {
    if (details && details.reason === 'clean-exit') return;
    lifeLog('render-process-gone', details && details.reason);
    if (rendererReloads++ >= 5) return;   // not a crash loop
    setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 500);
  });
  // Iron session: Alt+F4 / OS close during focus → open the gate instead.
  // An Iron session (RUNNING OR PAUSED, focus or break) makes the window
  // unclosable — pausing only stops the clock, it must never let you bail
  // out mid-promise. A NORMAL session is free: closing hides StudyNook to
  // the tray, where the timer and blocking keep running.
  win.on('close', (e) => {
    if (!store) return;
    if (session && session.isIronFocus() && !ctx.gateCleared) {
      e.preventDefault();
      broadcast('iron-gate', {});
      return;
    }
    if (session && session.isIronSession()) {
      e.preventDefault();
      broadcast('close-blocked', {});
      return;
    }
    if (session && session.isActive() && !quittingKeepsSession) {   // Quit from the tray: let the window go
      e.preventDefault();
      win.hide();
      trayHint();
    }
  });
  if (global.__slog) {
    win.webContents.on('console-message', (_e, level, message) => global.__slog('renderer[' + level + ']: ' + message));
    win.webContents.on('did-fail-load', (_e, code, desc) => global.__slog('renderer FAIL: ' + code + ' ' + desc));
  }
  /* SECURITY FIX (defense-in-depth): window.open used to hand ANY url string
     straight to shell.openExternal — a renderer bug or hostile link could
     launch non-browser handlers (file:, custom schemes). Same http(s) rule
     the audited open:url handler already enforces; legit links unchanged. */
  const safeExternal = (url) => { if (/^https?:\/\//i.test(String(url || ''))) shell.openExternal(String(url)); };
  win.webContents.setWindowOpenHandler(({ url }) => { safeExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    // The UI is loaded from file:// and never navigates on its own; anything
    // else (http/file pushes from a compromised page) is refused.
    if (!/^file:/.test(String(url || '')) || Offline.isRemoteFile(url)) e.preventDefault();
  });
}

function ensureMini() {
  if (miniWin && !miniWin.isDestroyed()) { if (!miniWin.isVisible()) miniWin.show(); return; }
  miniWin = new BrowserWindow(baseWindowOpts({
    width: 250, height: 74, frame: false, alwaysOnTop: true, resizable: false,
    skipTaskbar: true, transparent: true, hasShadow: false, focusable: false
  }));
  miniWin.loadFile(UI('mini.html'));
  miniWin.once('ready-to-show', () => { clampMini(); miniWin.show(); });
  // The pill can be dragged anywhere but the egg; never let it leave the screen.
  miniWin.on('will-move', (e, next) => {
    const fit = clampToArea(next, screen.getDisplayMatching(next).workArea);
    if (fit.x !== next.x || fit.y !== next.y) { e.preventDefault(); miniWin.setBounds(fit); }
  });
  miniWin.on('moved', clampMini);
  miniWin.on('closed', () => { miniWin = null; });
}
function clampMini() {
  if (!miniWin || miniWin.isDestroyed()) return;
  const b = miniWin.getBounds(), fit = clampToArea(b, screen.getDisplayMatching(b).workArea);
  if (fit.x !== b.x || fit.y !== b.y) miniWin.setBounds(fit);
}
function hideMini() { if (miniWin && !miniWin.isDestroyed() && miniWin.isVisible()) miniWin.hide(); }

function showReminderWindow(payload) {
  if (!remindWin || remindWin.isDestroyed()) {
    remindWin = new BrowserWindow(baseWindowOpts({
      width: 430, height: 250, frame: false, alwaysOnTop: true, resizable: false,
      skipTaskbar: false, center: true, backgroundColor: resolvedTheme() === 'dark' ? '#211E1B' : '#FFFFFF'
    }));
    remindWin.loadFile(UI('reminder.html'));
    remindWin.on('closed', () => { remindWin = null; });
  }
  if (!remindWin.isVisible()) remindWin.show();
  remindWin.focus();
}
function hideReminderWindow() { if (remindWin && !remindWin.isDestroyed() && remindWin.isVisible()) remindWin.hide(); }

function createTray() {
  let img = nativeImage.createFromPath(process.platform === 'win32' ? ASSET('icon.ico') : ASSET('icon-32.png'));
  if (img.isEmpty()) img = nativeImage.createFromPath(ASSET('icon-32.png'));
  if (img.isEmpty()) return; // assets missing → skip tray gracefully
  tray = new Tray(process.platform === 'win32' ? img : img.resize({ width: 16, height: 16 }));
  tray.setToolTip('StudyNook');
  tray.on('click', () => { win && (win.show(), win.focus()); });
  buildTrayMenu();
}
/** Closing the window during a normal session hides it to the tray: say so once per session. */
let trayHinted = false;
function trayHint() {
  if (trayHinted) return;
  trayHinted = true;
  notify(T('main.n.tray.t'), T('main.n.tray.d'));
}
/** (Re)built on start and whenever the language changes. */
function buildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('tray.open'), click: () => { win && (win.show(), win.focus()); } },
    { label: T('tray.start'), click: () => { session.isActive() ? session.resume() : session.start({ mode: 'pomodoro' }); } },
    { label: T('tray.pause'), click: () => session.pause() },
    { label: T('tray.stop'), click: () => {
      // Ending an Iron session early goes through the typed gate on the Focus page, never one tray click.
      if (session.isIronSession()) { if (win) { win.show(); win.focus(); } notify(T('main.n.running.t'), T('main.n.ironStop.d')); return; }
      session.stop({ abandon: false });
    } },
    { type: 'separator' },
    { label: T('tray.breathe'), click: () => { guardian.pauseFor(5); pushSnapshot(); } },
    { type: 'separator' },
    { label: T('tray.quit'), click: () => {
      // An Iron session (even a PAUSED one) must end through the gate before StudyNook can quit.
      // A normal session is KEPT: it is saved as it is and the next launch continues it (restore();
      // time while closed does not count). Quitting used to end it, which looked like a lost session.
      if (session && session.isIronSession()) { notify(T('main.n.running.t'), T('main.n.running.d')); return; }
      quitKeepingSession();
    } }
  ]));
}
/** Quit from the tray: a normal session is saved (session.json and the seal) and continued at the next launch. */
let quittingKeepsSession = false;   // set by Quit in the tray: the window's close must not turn the quit into a hide
function quitKeepingSession() {
  quittingKeepsSession = true;
  if (session && session.isActive()) {
    try { session._persist(); lifeLog('quit-keeping-session', { phase: session.publicState().phase }); } catch (e) { /* quitting anyway */ }
  }
  app.quit();
}
/** "Start with Windows" (installed app only — a dev run would register electron.exe). */
function applyLoginItem() {
  if (!app.isPackaged) return;
  try { app.setLoginItemSettings({ openAtLogin: !!store.data.settings.startWithWindows, args: ['--hidden'] }); }
  catch (e) { lifeLog('login-item-failed', e.message); }
}

/* ------------------------------------------------------------
   Session outcomes → XP, streaks, achievements, feed
------------------------------------------------------------ */
function grantXp(d, amount) {
  const events = [];
  d.xp = (d.xp || 0) + amount;
  const lvl = progress.levelFromXp(d.xp);
  if (lvl > (d.level || 1)) {
    d.level = lvl;
    events.push({ type: 'levelup', level: lvl, title: progress.titleForLevel(lvl) });
  }
  events.push({ type: 'xp', amount });
  return events;
}

function sendRewardEvents(events) {
  for (const ev of events || []) {
    if (ev.type === 'achievement') broadcast('reward', { kind: 'achievement', id: ev.id, emoji: ev.emoji, name: ev.name, desc: ev.desc });
    else if (ev.type === 'levelup') broadcast('reward', { kind: 'levelup', level: ev.level, title: ev.title });
    else if (ev.type === 'stageup') broadcast('reward', { kind: 'stageup', stage: ev.stage });
  }
}

function killCount(kills) { return (kills || []).reduce((a, k) => a + k.count, 0); }

function handlePhaseEnd(info) {
  const d = store.data;
  const now = Date.now();

  if (info.phase === 'focus' && info.completed) {
    const res = store.mutate((dd) => {
      const r = progress.focusRewards(dd, info.minutes, true, { kills: killCount(info.kills), iron: !!(session && session.ironAtStart === true) });
      dd.sessions.unshift({ id: now, start: info.startedAt, end: now, min: info.minutes, completed: true, kills: info.kills, taskId: info.taskId, label: info.label, mode: info.mode });
      if (dd.sessions.length > 500) dd.sessions.length = 500;
      const day = progress.dayStr();
      (dd.daily[day] = dd.daily[day] || { min: 0, sessions: 0, kills: 0, tasks: 0 }).kills += killCount(info.kills);
      TaskProgress.credit(dd.tasks.find(t => t.id === info.taskId), info);
      // which round was credited last: a kill before session.json moves on must not credit it again at boot
      dd.lastCredit = { startedAt: Number(info.startedAt) || 0, round: Number(info.roundsDone) || 0 };
      addFeed(dd, { t: now, kind: 'good', xp: r.xpGained, text: T(info.label ? 'main.feed.focusDoneLabel' : 'main.feed.focusDone', { min: mins(info.minutes), label: info.label }) });
      return r;
    });
    store.saveNow();   // the round's credit is on disk before anything else (session.json already moved on)
    sendRewardEvents(res.events);
    broadcast('session-event', { kind: 'focus-complete', minutes: info.minutes, xp: res.xpGained, kills: info.kills });
    notify(T('main.n.focusDone.t'), T('main.n.focusDone.d', { min: mins(info.minutes), name: d.pet.name }), 'focusEnd');
  }
  else if (info.phase === 'focus' && !info.completed) {
    // ended early (gave up / stopped mid-round)
    /* Strict mode decides XP — and an IRON session is always strict while
       it runs (Iron.effectiveTimer), even if the saved switch says off.
       The UI shows the same view through the same pure helper, so there is
       no "gentle on screen, strict in background" mismatch. */
    const effT = Iron.effectiveTimer(d.settings.timer, session && session.ironAtStart === true);
    const strict = effT.strict && info.abandon;
    const minutes = strict ? 0 : info.minutes;
    const res = store.mutate((dd) => {
      if (info.abandon) dd.counters.abandons = (dd.counters.abandons || 0) + 1;
      const r = progress.focusRewards(dd, minutes, false, { kills: killCount(info.kills), abandoned: true, iron: !!(session && session.ironAtStart === true) });
      TaskProgress.credit(dd.tasks.find(t => t.id === info.taskId), info);
      if (info.minutes > 0) {
        dd.sessions.unshift({ id: now, start: info.startedAt, end: now, min: info.minutes, completed: false, kills: info.kills, taskId: info.taskId, label: info.label, mode: info.mode });
        if (dd.sessions.length > 500) dd.sessions.length = 500;
      }
      addFeed(dd, { t: now, kind: strict ? 'warn' : 'good', xp: strict ? 0 : r.xpGained, text: T(strict ? 'main.feed.endedStrict' : 'main.feed.ended', { min: mins(info.minutes) }) });
      return r;
    });
    store.saveNow();
    sendRewardEvents(res.events);
    broadcast('session-event', { kind: 'abandon', minutes: info.minutes });
  }
  else if (info.phase === 'short' || info.phase === 'long') {
    if (info.completed) {
      broadcast('session-event', { kind: 'break-end', phase: info.phase });
      notify(T('main.n.breakDone.t'), T('main.n.breakDone.d'), 'breakEnd');
      store.mutate((dd) => addFeed(dd, { t: now, kind: 'info', text: T('main.feed.breakDone') }));
    } else {
      broadcast('session-event', { kind: 'break-skipped' });
    }
  }
  else if (info.phase === 'session-stop') {
    handlePhaseEnd(Object.assign({}, info, { phase: 'focus', completed: false }));
    return;
  }
  pushSnapshot();
}

function handleGuardEvent(ev) {
  const now = Date.now();
  if (ev.type === 'kill') {
    store.mutate((d) => {
      const day = progress.dayStr();
      (d.daily[day] = d.daily[day] || { min: 0, sessions: 0, kills: 0, tasks: 0 }).kills += ev.count;
      addFeed(d, { t: now, kind: 'info', text: T('main.feed.closedApp', { app: ev.label, n: ev.count }) });
    });
    broadcast('guard', ev);
    grantAchievements({});
    pushSnapshot();
  } else if (ev.type === 'kill-failed') {
    store.mutate((d) => addFeed(d, { t: now, kind: 'warn', text: T('main.feed.closeFailed', { app: ev.label }) }));
    broadcast('guard', ev);
    pushSnapshot();
  } else if (ev.type === 'warn') {
    broadcast('guard', ev);
  }
}

function grantAchievements(ctx) {
  const res = store.mutate((d) => {
    const ids = progress.evaluateAchievements(d, ctx || {});
    for (const id of ids) d.achievements[id] = new Date().toISOString();
    return ids;
  });
  const byId = progress.achievementsById();
  for (const id of res) {
    const a = byId[id];
    broadcast('reward', { kind: 'achievement', id, emoji: a.emoji, name: a.name, desc: a.desc });
    store.mutate((d) => addFeed(d, { kind: 'good', text: T('main.feed.achievement', { name: T('ach.' + a.id + '.name') }) }));
  }
  return res;
}

/** kind: 'focusEnd' | 'breakEnd' | 'blocker' (Settings → Notifications); no kind = always shown. */
function notify(title, body, kind) {
  const prefs = (store && store.data.settings.notify) || {};
  if (kind && prefs[kind] === false) return;
  try {
    // The window plays its own notification sound for these two (Settings → Sound), so Windows' toast
    // sound would make it ring twice.
    const ownSound = (kind === 'focusEnd' || kind === 'breakEnd') && !!(store && store.data.settings.sound && store.data.settings.sound.chimes);
    if (Notification.isSupported()) new Notification({ title, body, icon: ASSET('icon-256.png'), silent: ownSound }).show();
  } catch (e) {}
}

/* ------------------------------------------------------------
   Pushing state to the windows — each one only gets what it draws
   (see snapshot.js): full for the main window, tiny for the mini
   timer and the warning card. A main window hidden to the tray is
   skipped and repainted when it is shown again.
------------------------------------------------------------ */
const alive = (w) => !!w && !w.isDestroyed();
let pushTimer = null;
function pushSnapshot() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (!ctx.snapshots) return;
    if (alive(win) && win.isVisible() && !win.isMinimized()) win.webContents.send('snapshot', ctx.snapshots.full());
    if (alive(miniWin)) miniWin.webContents.send('snapshot', ctx.snapshots.mini());
    if (alive(remindWin)) remindWin.webContents.send('snapshot', ctx.snapshots.reminder());
  }, 120);
}
function broadcast(channel, payload) {
  // the 1 s timer tick is only drawn by the main window and the mini timer
  const targets = channel === 'tick' ? [win, miniWin] : [win, miniWin, remindWin];
  for (const w of targets) if (alive(w)) w.webContents.send(channel, payload);
}
/** get-snapshot: answer each window with its own, right-sized state. */
function snapshotFor(sender) {
  if (alive(miniWin) && sender === miniWin.webContents) return ctx.snapshots.mini();
  if (alive(remindWin) && sender === remindWin.webContents) return ctx.snapshots.reminder();
  return ctx.snapshots.full();
}
