/* ============================================================
   StudyNook · store.js — your data, in ONE readable JSON file
   ------------------------------------------------------------
   Everything is saved to <project>/data/data.json so you can
   open it, back it up, or edit it yourself. No databases,
   no cloud, no mystery.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const TaskDays = require('../shared/taskdays.js');
const Iron = require('../shared/iron.js');
const Prefs = require('../shared/uiprefs.js');

const SourceData = require('./source-data');
const Catalog = require('../shared/catalog.js');
const Links = require('../shared/links.js');
const TaskProgress = require('../shared/task-progress');
const { writeFileAtomic } = require('./atomic.js');
const BackupFile = require('./backup-file.js');

/** Saved data on top of the defaults, for load and import. A file written before version 2 has no
    taskSourceVersion; the default must not hide that, or its tasks would never be converted. */
function withDefaults(raw) {
  const old = !!raw && typeof raw === 'object' && !('taskSourceVersion' in raw);   // checked first: deepMerge fills raw in place
  const merged = deepMerge(defaultData(), raw);
  if (old) merged.taskSourceVersion = 1;
  return merged;
}
function defaultData() {
  return {
    v: 1,
    taskSourceVersion: 3,
    endedStarts: [],           // startedAt of the last 20 sessions that ended (the extension's copy of one is never restored)
    lastCredit: null,          // {startedAt, round} of the last focus round credited (see salvageInterruptedSession)
    profile: { name: '' },
    pet: { name: 'Mochi', totalFocusMin: 0, stage: 0, pets: 0 },
    xp: 0,
    level: 1,
    streak: { current: 0, best: 0, lastFocusDay: null },
    settings: {
      timer: { workMin: 25, shortMin: 5, longMin: 15, rounds: 4, autoStartBreaks: true, autoStartFocus: false, strict: false, iron: false, ironLockDays: 4, ironLockedUntil: 0 },
      sound: { ui: true, chimes: true, volume: 0.6 },
      guardian: { enabled: true, mode: 'block', action: 'gentle', graceSec: 15, scanSec: 3, onlyDuringSessions: true },
      theme: 'system',     // system | light | dark | auto (dark 19:00–07:00)
      language: 'en',      // en | ar | fr | es
      startWithWindows: false,
      confirmTaskDone: true,     // ask "Are you sure?" before completing (and deleting) a task
      confirmIronLoosen: true,   // Iron: ask "Are you sure?" before the 60-second wait to loosen a list
      closeToTray: false,  // false: the X quits when nothing needs to keep running
      dailyGoalMin: 120,   // 0 = no daily goal
      notify: { focusEnd: true, breakEnd: true, blocker: true },
      idle: { enabled: true, afterMin: 15 },   // "Are you still here?" after this many minutes without input
      miniWindow: true,
      bridgeAllowOrigins: false   // SECURITY: cross-origin access to the localhost bridge (off = extension-only)
    },
    apps: { block: [], allow: [], allowOnce: {}, manualCatalog: [] },   // allowOnce: {norm: untilMs} (temporary)
    subjectColors: {},
    subjects: ['Math', 'Science', 'English', 'History', 'Computer science', 'Other'],
    notes: [],              // {id, title, body, dir: auto|ltr|rtl, attachments: [{id, name, size, addedAt}], updatedAt}
    sites: {
      enabled: true,
      mode: 'block',       // block | allow
      when: 'session',     // session | always
      block: ['youtube.com', 'twitter.com', 'x.com', 'reddit.com', 'twitch.tv', 'instagram.com', 'tiktok.com', 'facebook.com'],
      allow: ['wikipedia.org', 'google.com', 'docs.google.com', 'drive.google.com', 'classroom.google.com', 'chatgpt.com', 'github.com', 'stackoverflow.com']
    },
    ext: { token: crypto.randomBytes(16).toString('hex'), code: makeCode(), lastSeen: 0, version: '', browser: '' },
    tasks: [],           // single source of truth — a task with date/at IS the Week Schedule (no second store)
    sessions: [],          // capped at 500
    daily: {},             // "YYYY-MM-DD": {min, sessions, kills, tasks, iron (Iron share of min)}
    counters: { kills: 0, pets: 0, ambientMin: 0, sessionsTotal: 0, abandons: 0, tasksDone: 0 },
    achievements: {},      // id -> ISO date
    onboarded: false,
    listsUnlockUntil: 0,   // removing blocked apps/sites is allowed until this time (after a 2h+ finished session)
    feed: []               // last 40 activity lines for the home view
  };
}
function makeCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes
  let s = '';
  for (let i = 0; i < 6; i++) s += abc[crypto.randomInt(0, abc.length)];
  return s;
}

function deepMerge(base, extra) {
  // Fill missing keys from base into extra (keeps user values, adds new defaults)
  for (const k of Object.keys(base)) {
    if (extra[k] === undefined) extra[k] = JSON.parse(JSON.stringify(base[k]));
    else if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && extra[k] && typeof extra[k] === 'object' && !Array.isArray(extra[k])) {
      deepMerge(base[k], extra[k]);
    }
  }
  return extra;
}

/* ---------- defensive sanitization (load + import) ----------
   Coerces known fields to sane types/ranges. Unknown fields are
   PRESERVED (we never destroy data we don't understand). */
function num(v, def, min, max) { if (v === null || v === undefined || v === '') return def; const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; }
function str(v, def, max) { return typeof v === 'string' ? v.slice(0, max) : def; }
function arr(v) { return Array.isArray(v) ? v : []; }
function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
const TASK_VERSION = 3;   // see the task-plan migrations in sanitizeData
const t2rounds = (d) => Math.max(1, Math.round(Number(d.settings && d.settings.timer && d.settings.timer.rounds) || 4));
function sanitizeData(d) {
  d = obj(d);
  const nowMs = Date.now();   // used for allowOnce expiry pruning below
  d.xp = num(d.xp, 0, 0, 1e9);
  d.level = num(d.level, 1, 1, 999);
  const s = obj(d.settings); d.settings = s;
  const t = obj(s.timer); s.timer = t;
  t.workMin = Math.round(num(t.workMin, 25, 1, TaskProgress.MAX_MIN)); t.shortMin = num(t.shortMin, 5, 1, 120);
  t.longMin = num(t.longMin, 15, 1, 240); t.rounds = num(t.rounds, 4, 1, 24);
  t.autoStartBreaks = !!t.autoStartBreaks; t.autoStartFocus = !!t.autoStartFocus;
  t.strict = !!t.strict;
  /* Iron fields — tamper-proof. A hand-edit of data.json can never switch
     iron off while the self-lock still runs (resolveIron keeps it ON, so the
     countdown and the no-pause rules stay consistent), garbage values are
     clamped, and an expired lock cleans itself up instead of leaving a stale
     "0h 0m" / stuck pill behind. */
  Iron.normalizeFields(t, Date.now());
  const g = obj(s.guardian); s.guardian = g;
  g.enabled = g.enabled !== false;
  g.mode = g.mode === 'allow' ? 'allow' : 'block';
  g.action = ['gentle', 'instant', 'remind'].includes(g.action) ? g.action : 'gentle';
  g.graceSec = num(g.graceSec, 15, 1, 600); g.scanSec = num(g.scanSec, 3, 1, 60);
  g.onlyDuringSessions = g.onlyDuringSessions !== false;
  /* Iron strictness at rest: with iron in effect (switch on OR self-lock
     still running — a hand-edit can't clear the lock), the stored guard
     settings must already BE the hardened ones — otherwise the UI would
     show "gentle warn" or "guard off" while the engine secretly acts
     differently. Strict mode is forced on too, so early ends never earn XP
     during an iron promise. Sites get the same treatment for `enabled`
     (blocking ON while the promise runs); your list MODE (block/allow) and
     "during focus / always" choice stay free will. Same pure helpers the
     renderer uses → zero drift between what you see and what runs. */
  if (Iron.resolveIron(t.iron, t.ironLockedUntil, Date.now())) {
    Object.assign(g, Iron.effectiveGuard(g, true));
    Object.assign(t, Iron.effectiveTimer(t, true));
  }
  const snd = obj(s.sound); s.sound = snd;
  snd.ui = snd.ui !== false; snd.chimes = snd.chimes !== false; snd.volume = num(snd.volume, 0.6, 0, 1);
  s.theme = Prefs.THEMES.includes(s.theme) ? s.theme : 'system';
  s.language = Prefs.normLang(s.language);
  s.startWithWindows = s.startWithWindows === true;
  s.confirmTaskDone = s.confirmTaskDone !== false;
  s.confirmIronLoosen = s.confirmIronLoosen !== false;
  s.closeToTray = s.closeToTray === true;
  s.dailyGoalMin = num(s.dailyGoalMin, 120, 0, 720);
  s.idle = require('./idle.js').normCfg(s.idle);
  const nt = obj(s.notify); s.notify = nt;
  for (const k of ['focusEnd', 'breakEnd', 'blocker']) nt[k] = nt[k] !== false;
  s.miniWindow = s.miniWindow !== false;
  s.bridgeAllowOrigins = s.bridgeAllowOrigins === true;   // SECURITY: explicit opt-in only
  d.profile = obj(d.profile); d.profile.name = str(d.profile.name, '', 40);
  d.pet = obj(d.pet);
  d.pet.name = str(d.pet.name, 'Mochi', 20);
  d.pet.totalFocusMin = num(d.pet.totalFocusMin, 0, 0, 1e8);
  d.pet.stage = num(d.pet.stage, 0, 0, 5);
  d.pet.pets = num(d.pet.pets, 0, 0, 1e9);
  d.streak = obj(d.streak);
  d.streak.current = num(d.streak.current, 0, 0, 36500);
  d.streak.best = num(d.streak.best, 0, 0, 36500);
  d.streak.lastFocusDay = typeof d.streak.lastFocusDay === 'string' ? d.streak.lastFocusDay : null;
  d.subjects = [...new Set(arr(d.subjects).filter((x) => typeof x === 'string').map((x) => x.slice(0, 40)))].slice(0, 40);
  d.subjectColors = Object.fromEntries(Object.entries(obj(d.subjectColors)).map(([name,color]) => [name, Prefs.colorKey(color)]).filter(([name,key]) => d.subjects.includes(name) && key));
  d.notes = arr(d.notes).filter((n) => n && typeof n === 'object').map((n) => ({
    id: str(n.id, 'n' + Math.random().toString(36).slice(2), 40), title: str(n.title, '', 120),
    body: str(n.body, '', 50000), updatedAt: num(n.updatedAt, 0, 0, 8.64e15),
    dir: ['auto', 'ltr', 'rtl'].includes(n.dir) ? n.dir : 'auto',
    attachments: arr(n.attachments).filter((a) => a && typeof a === 'object' && /^[A-Za-z0-9_-]{1,40}$/.test(a.id)).slice(0, 20)
      .map((a) => ({ id: a.id, name: str(a.name, 'file.pdf', 120), size: num(a.size, 0, 0, 2 ** 40), addedAt: num(a.addedAt, 0, 0, 8.64e15) }))
  }));
  d.endedStarts = arr(d.endedStarts).map(Number).filter((x) => Number.isFinite(x) && x > 0).slice(0, 20);
  const lc = d.lastCredit;
  d.lastCredit = lc && typeof lc === 'object' && Number.isFinite(Number(lc.startedAt)) && Number.isFinite(Number(lc.round))
    ? { startedAt: Number(lc.startedAt), round: Math.max(0, Math.round(Number(lc.round))) } : null;
  const historical = TaskProgress.historyMinutes(d.sessions);
  /* Task-plan migrations, in order, each run once (TASK_VERSION is the current step):
     1 → 2  (1.6.2 and older) `est` counted single focus rounds. The exact goal is kept as `goalRounds`, and `est`
            becomes the sets it fills (rounded up, for the card), so "6 Pomodoros" stays 6 rounds, not 8.
     2 → 3  (the Tasks preview) `est` already counted sets, of whatever Settings → Rounds said. That setting is
            now stored on the task (`roundsPerSet`); a later Rounds change updates open tasks (TaskProgress.resizeSets).
     withDefaults() keeps a missing `taskSourceVersion` missing, so data saved by an older build is recognised. */
  const from = Math.max(1, Math.floor(Number(d.taskSourceVersion) || 1));
  const setNow = t2rounds(d);
  d.taskSourceVersion = Math.max(from, TASK_VERSION);
  d.tasks = arr(d.tasks).filter((t) => t && typeof t === 'object').map((t) => {
    const kind = t.kind === 'free' || t.kind === 'pomodoro' ? t.kind : (Number(t.min) > 0 ? 'free' : 'pomodoro');
    if (kind !== 'pomodoro') return t;
    /* Every Pomodoro task saved by this version has `roundsPerSet`. One without it in a version-3 file was made by
       1.6.2 after a downgrade, where `est` counted rounds: convert it like any 1.6.2 task (8 rounds stays 8, not 32). */
    const legacy = from < 2 || (from >= TASK_VERSION && t.roundsPerSet === undefined && t.goalRounds === undefined);
    if (!legacy && from >= TASK_VERSION) return t;
    if (legacy) { const rounds = Math.round(num(t.est, 1, 1, 99)); return Object.assign({}, t, { goalRounds: rounds, roundsPerSet: setNow, est: Math.ceil(rounds / setNow) }); }
    return Object.assign({}, t, { roundsPerSet: setNow });
  }).map((t) => Object.assign({}, t, {
    id: str(t.id, 't' + Math.random().toString(36).slice(2), 40), text: str(t.text, '', 200),
    subject: str(t.subject, '', 40), est: num(t.est, 1, 1, 99), min: Math.round(num(t.min, 0, 0, TaskProgress.MAX_MIN)),
    kind: t.kind === 'free' || t.kind === 'pomodoro' ? t.kind : (Number(t.min) > 0 ? 'free' : 'pomodoro'),
    done: !!t.done, pomosDone: num(t.pomosDone, 0, 0, 1e6),
    // XP for a task is given once: a task already done (or rewarded) never earns it again
    xpGiven: !!t.xpGiven || !!t.done,
    date: TaskDays.normDate(t.date) || null, // optional planned day (kept for legacy data; the schedule UI is gone)
    at: normAt(t.at),                          // optional start time 'HH:MM' — garbage becomes null
    studiedMin: num(t.studiedMin, historical.get(t.id) || 0, 0, 1e9),
    sources: SourceData.unique(arr(t.sources).map(repairLink), SourceData.source).slice(0, 100)
  })).map((t) => {
    // the plan of a Pomodoro task: its own set size and, for tasks from 1.6.2, the exact round goal
    if (t.kind !== 'pomodoro') { delete t.goalRounds; delete t.roundsPerSet; return t; }
    t.roundsPerSet = Math.round(num(t.roundsPerSet, setNow, 1, 24));
    if (t.goalRounds !== undefined) t.goalRounds = Math.round(num(t.goalRounds, t.est * t.roundsPerSet, 1, 99 * 24));
    return t;
  });
  {
    // a repeated id would make edits and credits land on the wrong task; later copies get a new id
    const seen = new Set();
    for (const t of d.tasks) { if (seen.has(t.id)) t.id = 't' + crypto.randomBytes(6).toString('hex'); seen.add(t.id); }
  }
  migrateLegacySchedule(d);
  const sites = obj(d.sites); d.sites = sites;
  sites.enabled = sites.enabled !== false;
  sites.mode = sites.mode === 'allow' ? 'allow' : 'block';
  sites.when = sites.when === 'always' ? 'always' : 'session';
  sites.block = arr(sites.block).filter((x) => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 500);
  sites.allow = arr(sites.allow).filter((x) => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 500);
  /* Iron strictness for the tab guardian too: while the self-lock runs,
     site blocking is always ON — the extension reads this object verbatim,
     so hardening it HERE (before the sites lines above are normalized)
     guarantees "off" can never survive a load, an import, or a hand-edit
     mid-promise. `mode` (blocklist/allowlist) and `when` stay user choices. */
  Object.assign(sites, Iron.effectiveSites(sites, Iron.isLocked(t.ironLockedUntil, Date.now())));
  const apps = obj(d.apps); d.apps = apps;
  /* Rows picked with Browse are only an exe: an imported row must not bring a shortcut (with arguments), a logo
     or a Store id that Open would use instead of the named program. */
  const manualRow = (a) => a && typeof a === 'object' ? SourceData.application({ exe: a.exe, label: a.label, method: 'Manual', available: a.available }) : null;
  apps.manualCatalog = SourceData.unique(apps.manualCatalog, manualRow).slice(0, 500);
  for (const k of ['block', 'allow']) {
    apps[k] = arr(apps[k]).filter((e) => e && typeof e === 'object').map((e) => ({
      id: str(e.id, 'a' + Math.random().toString(36).slice(2), 40), label: str(e.label, '', 60),
      emoji: str(e.emoji, '📦', 8), enabled: e.enabled !== false,
      ...(typeof e.catalogId === 'string' ? { catalogId: e.catalogId.slice(0,80) } : {}),
      ...(Array.isArray(e.paths) && e.paths.some((x) => SourceData.localPath(x)) ? { paths: e.paths.map(SourceData.localPath).filter(Boolean).slice(0, 20) } : {}),
      // a preset saved before its over-broad alias was dropped (Catalog.DROPPED_ALIASES) loses that alias too
      procs: arr(e.procs).filter((p) => typeof p === 'string').map((p) => p.slice(0, 60))
        .filter((p) => !(k === 'block' && typeof e.catalogId === 'string' && (Catalog.DROPPED_ALIASES[e.catalogId] || []).includes(p)))
    }));
  }
  apps.allowOnce = obj(apps.allowOnce);
  /* SECURITY: allowOnce directly gates process kills — validate every value
     (numbers only), drop expired grants, and cap the map size so a hostile
     import can neither bloat memory nor plant forever-valid kill exemptions. */
  {
    const ao = {};
    let kept = 0;
    for (const k of Object.keys(apps.allowOnce)) {
      if (kept >= 200) break;
      const v = Number(apps.allowOnce[k]);
      if (!Number.isFinite(v) || v <= nowMs) continue;   // garbage or already expired → gone
      ao[String(k).slice(0, 60)] = Math.min(v, 8.64e15);
      kept++;
    }
    apps.allowOnce = ao;
  }
  d.sessions = arr(d.sessions).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 500);
  d.daily = obj(d.daily);
  for (const k of Object.keys(d.daily)) {
    const v = d.daily[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) { delete d.daily[k]; continue; }
    // numbers only: {min: 'abc'} plus a round used to save "abc25"
    for (const f of ['min', 'sessions', 'kills', 'tasks']) v[f] = num(v[f], 0, 0, 1e6);
    if (v.iron !== undefined) v.iron = num(v.iron, 0, 0, 1440);
  }
  d.counters = obj(d.counters);
  for (const k of ['kills', 'pets', 'ambientMin', 'sessionsTotal', 'abandons', 'tasksDone']) d.counters[k] = num(d.counters[k], 0, 0, 1e9);
  d.achievements = obj(d.achievements);
  d.feed = arr(d.feed).slice(0, 40).filter((r) => r && typeof r === 'object');
  for (const r of d.feed) {
    r.t = num(r.t, 0, 0, 8.7e15); r.emoji = str(r.emoji, '🌱', 8); r.text = str(r.text, '', 160);
    const k = str(r.kind, '', 8); r.kind = (k === 'good' || k === 'warn') ? k : 'info';
    r.xp = num(r.xp, 0, 0, 9999);
  }
  d.ext = obj(d.ext);
  d.ext.token = str(d.ext.token, '', 64); d.ext.code = str(d.ext.code, '', 6);
  /* A blank or short token (an imported export, which never carries one) would leave the extension unable to
     pair for good: /pair refuses without a token and nothing made a new one. */
  if (d.ext.token.length < 16) d.ext.token = crypto.randomBytes(16).toString('hex');
  if (!/^[A-Z0-9]{6}$/.test(d.ext.code)) d.ext.code = makeCode();
  d.ext.browser = d.ext.browser === 'edge' || d.ext.browser === 'chrome' ? d.ext.browser : '';
  d.onboarded = !!d.onboarded;
  {
    const u = num(d.listsUnlockUntil, 0, 0, 8.64e15);
    // never trust a far-future unlock from a hand-edited file: at most one window from now
    d.listsUnlockUntil = u > Date.now() ? Math.min(u, Date.now() + Iron.UNLOCK_MIN * 60000) : 0;
  }
  return d;
}

/* ---------- one-time migration: legacy recurring blocks → dated tasks ----------
   Older builds stored a SEPARATE Week Schedule system (d.schedule = recurring
   blocks). The unified design says d.tasks[] is the single source of truth, so
   on first load we convert every valid block into a real task planned for the
   CURRENT week (actual calendar dates — never a recurrence engine), remember
   which block ids were converted (so re-runs can never duplicate), then delete
   the old structure entirely. Unmappable garbage is skipped safely.
   Self-contained on purpose: the shared weeksched module was retired together
   with the separate-schedule UI, but this migration must stay forever so no
   existing user data is ever silently discarded. */
const LEGACY_MAX_BLOCKS = 12; // hard cap the old grid enforced

/** Optional start time 'HH:MM' → normalized string or null. A dated task never needs a time. */
function normAt(v) {
  if (typeof v !== 'string') return null;
  const m = /^(\d{2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}

/** Legacy block → safe object, or null when unusable (mirrors the old sanitizer). */
function sanitizeLegacyBlock(b) {
  if (!b || typeof b !== 'object') return null;
  const subject = typeof b.subject === 'string' ? b.subject.slice(0, 40) : '';
  const label = typeof b.label === 'string' ? b.label.slice(0, 60) : '';
  const min = Math.max(0, Math.min(600, Math.round(Number(b.min) || 0)));
  const at = normAt(b.at); // keep as much usable info as maps safely
  const days = Array.isArray(b.days) ? b.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6).slice(0, 8) : [];
  if (!subject && !label) return null;
  if (!days.length) return null;
  return { id: String(b.id || '').slice(0, 40), subject, label, min, at, days };
}

/** Convert every valid legacy block into dated tasks (idempotent via migratedFrom). */
function migrateBlocks(rawSchedule, weekOfStr) {
  const out = [], sourceIds = [];
  let sched = rawSchedule;
  if (typeof sched === 'string') { try { sched = JSON.parse(sched); } catch (_) { sched = null; } }
  if (!sched || typeof sched !== 'object' || Array.isArray(sched)) return { tasks: out, sourceIds };
  const ref = TaskDays.normDate(weekOfStr) || TaskDays.toKey(new Date());
  const dates = TaskDays.weekDates(TaskDays.weekStart(ref)); // Mon..Sun of the reference week
  const ids = Object.keys(sched).slice(0, LEGACY_MAX_BLOCKS * 2);
  for (const id of ids) {
    const b = sanitizeLegacyBlock(sched[id]);
    if (!b) continue; // junk / empty / day-less → skip, never crash
    sourceIds.push(b.id || id);
    for (const di of b.days) {
      const key = dates[di];
      if (!key) continue;
      const text = ((b.subject || '') + ' ' + (b.label || '')).trim() || 'Scheduled study block';
      out.push({
        id: 'tms-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '') + '-' + di,
        text: text.slice(0, 200),
        subject: b.subject.slice(0, 40),
        est: Math.max(1, Math.min(8, Math.ceil((b.min || 25) / 25))), // honest Pomodoro estimate
        min: b.min || 0,
        done: false, pomosDone: 0,
        date: key,
        at: b.at || null, // preserve the legacy start time when it maps safely
        sources: [], createdAt: Date.now(), completedAt: null,
        migratedFrom: String(id).slice(0, 40)
      });
    }
  }
  return { tasks: out, sourceIds };
}

function migrateLegacySchedule(d) {
  const hasBlocks = d.schedule && typeof d.schedule === 'object' && !Array.isArray(d.schedule) && Object.keys(d.schedule).length > 0;
  if (!hasBlocks) { delete d.schedule; return false; } // no legacy data → guarantee it's gone
  const done = obj(d.migratedSchedules);
  const existing = new Set(d.tasks.map((t) => t && t.migratedFrom).filter(Boolean));
  const { tasks, sourceIds } = migrateBlocks(d.schedule, TaskDays.toKey(new Date()));
  let added = 0;
  for (const t of tasks) {
    if (done[t.migratedFrom] || existing.has(t.migratedFrom)) continue; // idempotent guards
    d.tasks.push(t); added++;
  }
  for (const id of sourceIds) done[id] = new Date().toISOString();
  d.migratedSchedules = done;
  delete d.schedule; // only now does the old structure disappear
  return added > 0;
}

function newestBackup(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(BackupFile.isBackupName).sort().reverse(); } catch (e) { return null; }
  for (const name of names) {   // .zip now, .json from older versions; the PDFs in a .zip stay put (they are still in attachments/)
    const b = BackupFile.readBackupFile(path.join(dir, name));
    if (b) { b.close(); return { name, data: b.data }; }
  }
  return null;
}
/** A profile with nothing of the user's in it (what a damaged file falls back to without backups). Its daily
    backup is not written, so 7 days of blank copies can never rotate the last good backups out. */
/** Website sources saved by an older build keep working under today's stricter link rules (links.js repair). */
function repairLink(src) {
  if (typeof src === 'string') return Links.repair(src) || src;
  if (src && typeof src === 'object' && (src.type === 'website' || (!src.type && src.url)) && typeof src.url === 'string') return Object.assign({}, src, { url: Links.repair(src.url) || src.url });
  return src;
}
function isBlank(d) {
  return !d || (!(d.xp > 0) && !(d.tasks || []).length && !(d.notes || []).length && !(d.sessions || []).length &&
    !(d.apps && ((d.apps.block || []).length || (d.apps.allow || []).length)) && !(d.pet && d.pet.totalFocusMin > 0) &&
    !(d.profile && d.profile.name) && !sitesChanged(d.sites));
}
/** Website lists other than the ones a new profile starts with (someone who only blocks sites has data too). */
function sitesChanged(sites) {
  const base = defaultData().sites;
  const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());
  return !!sites && !(same(sites.block, base.block) && same(sites.allow, base.allow));
}
/** Wait without an event loop (boot only, a few hundred ms at most). */
function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { /* no wait */ } }
function pruneCorrupt(file) {
  const dir = path.dirname(file), base = path.basename(file) + '.corrupt-';
  const old = fs.readdirSync(dir).filter((f) => f.startsWith(base)).sort();
  while (old.length > 3) fs.unlinkSync(path.join(dir, old.shift()));
}
class Store {
  constructor(filePath) {
    this.file = filePath;
    this.data = this.load();
    this._saveTimer = null;
  }
  load() {
    let data = null, corrupt = false;
    if (fs.existsSync(this.file)) {
      /* Only bad CONTENT is corruption. A read error (a virus scanner or OneDrive holding the file: EBUSY,
         EPERM) used to count too, so a good data.json was replaced by an old backup and saved over. */
      let text = null, err = null;
      for (let i = 0; i < 4 && text === null; i++) {
        try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) { err = e; if (i < 3) sleepSync(150); }
      }
      if (text === null) {
        this.unreadable = String(err && err.code || err);   // main.js logs it; saveNow() will not write over the file
      } else {
        try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { data = null; }   // a BOM (Notepad) is not damage
        if (!data || typeof data !== 'object' || Array.isArray(data)) { data = null; corrupt = true; }
      }
    }
    /* An empty, truncated or garbled data.json (power loss mid-write) used to start a blank app although
       backups/ held yesterday's data, and after 7 days the blank backups rotated the good ones out.
       Keep a copy (the 3 newest) and take the newest backup that still parses; main.js logs and shows it
       (`restoredFrom`). No copy, no restore: the damaged file is then kept as it is. */
    if (corrupt) {
      let kept = false;
      try { fs.copyFileSync(this.file, this.file + '.corrupt-' + Date.now()); kept = true; pruneCorrupt(this.file); } catch (_) {}
      if (kept) {
        const restored = newestBackup(path.join(path.dirname(this.file), 'backups'));
        if (restored) { data = restored.data; this.restoredFrom = restored.name; }
      } else this.unreadable = 'copy-failed';
    }
    if (!data && this.unreadable) {
      const restored = newestBackup(path.join(path.dirname(this.file), 'backups'));   // something to show, never saved over the file
      if (restored) data = restored.data;
    }
    if (!data) data = defaultData();
    else data = sanitizeData(withDefaults(data));
    return data;
  }
  save() { // debounced, atomic
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 250);
  }
  saveNow() {
    if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
    if (this.unreadable) return false;   // data.json could not be read at boot: never replace what is in it
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileAtomic(this.file, JSON.stringify(this.data, null, 2));
      return true;
    } catch (e) {
      console.error('[store] save failed:', e.message);
      if (this.onSaveError) { try { this.onSaveError(e); } catch (_) { /* logging only */ } }
      return false;
    }
  }
  /** mutate(fn) — change data then save. Returns fn's result. */
  mutate(fn) {
    const r = fn(this.data);
    this.enforceIron();
    this.save();
    return r;
  }
  /** Re-assert the iron promise on every write: while the self-lock runs,
      settings.timer.iron is always true — even if something (a hand-edited
      file that got loaded, an import, a stray code path) tried to clear it.
      After the lock expires nothing is forced, so iron can be turned off.
      Iron strictness rides along: with the lock running the guardian stays
      hardened (guard ON + instant close), site blocking stays ON, and
      strict mode stays on, so stored state and enforced state never
      diverge. The list MODE (blocklist/allowlist) is never touched — free
      will. The pre-iron gentle-guard AND
      pre-iron sites choices are remembered in __ironSaved and handed back
      when the promise ends. */
  enforceIron() {
    try {
      const d = this.data;
      const t = d && d.settings && d.settings.timer;
      if (!t) return;
      if (Iron.isLocked(t.ironLockedUntil, Date.now())) {
        t.iron = true;
        // Remember the gentle-guard AND gentle-sites choices exactly ONCE —
        // only when the snapshot is missing (first hardening of this promise,
        // or an older build that saved guard only). Re-saving every write
        // would capture the already-hardened values and permanently corrupt
        // the user's settings when the lock expires.
        if (!d.__ironSaved || !d.__ironSaved.guard) {
          d.__ironSaved = {
            guard: Object.assign({}, d.settings.guardian),
            sites: { enabled: d.sites.enabled, mode: d.sites.mode }
          };
        } else if (!d.__ironSaved.sites) {
          d.__ironSaved.sites = { enabled: d.sites.enabled, mode: d.sites.mode };
        }
        Object.assign(d.settings.guardian, Iron.effectiveGuard(d.settings.guardian, true));
        Object.assign(t, Iron.effectiveTimer(t, true));
        Object.assign(d.sites, Iron.effectiveSites(d.sites, true));
      } else if (d.__ironSaved) {
        // The self-lock just expired → restore the guard + sites choices the
        // user had before they made the iron promise. (`when` was never
        // changed by iron, so it is deliberately not restored.)
        const saved = d.__ironSaved;
        Object.assign(d.settings.guardian, saved.guard || {});
        if (saved.sites) {
          d.sites.enabled = !!saved.sites.enabled;
          d.sites.mode = saved.sites.mode === 'allow' ? 'allow' : 'block';
        }
        delete d.__ironSaved;
      }
    } catch (e) {}
  }
  addFeed(text, emoji) {
    this.data.feed = this.data.feed || [];
    this.data.feed.unshift({ t: Date.now(), text, emoji: emoji || '✨' });
    if (this.data.feed.length > 40) this.data.feed.length = 40;
  }
}

module.exports = { Store, isBlank, defaultData, deepMerge, withDefaults, sanitizeData, migrateLegacySchedule, normAt, num, str };
