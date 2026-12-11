/* ============================================================
   StudyNook · ipc.js — every button in the UI lands here
   ------------------------------------------------------------
   registerIpc(ctx) wires every ipcMain handler. The window never
   reaches main.js directly: channel names are whitelisted in
   preload.js, and this file is the other half of that contract
   (tests/ipc.test.js keeps the two lists identical).
   ctx supplies the live objects (store, session, guardian…) and the
   few helpers that still live in main.js (notify, rewards, windows).
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Iron = require('../shared/iron.js');
const Prefs = require('../shared/uiprefs.js');
const progress = require('../shared/progress.js');
const catalog = require('../shared/catalog.js');
const NookRules = require('../../extension/rules.js');
const NookLinks = require('../shared/links.js');
const ExtFinder = require('./extfinder.js');
const processes = require('./processes.js');
const TaskProgress = require('../shared/task-progress');
const { registerSources } = require('./task-sources');
const SourceData = require('./source-data');
const NoteFiles = require('./note-files.js');
const BackupFile = require('./backup-file.js');

const dedupe = (arr) => arr.filter((x, i) => arr.indexOf(x) === i);
const SOUND_IDS = new Set(['rain', 'waves', 'fire', 'cafe']);

/* settings:set sections that carry a raw value instead of an object */
const RELEASES_URL = 'https://github.com/Amorgabab/StudyNook/releases/latest';
const RAW_SECTIONS = ['theme', 'miniWindow', 'bridgeAllowOrigins', 'language', 'startWithWindows', 'dailyGoalMin', 'confirmTaskDone', 'confirmIronLoosen'];

function registerIpc(ctx) {
  const { ipcMain, shell, store, session, guardian, T, broadcast, pushSnapshot, addFeed, grantXp, sendRewardEvents, grantAchievements, writeBackup, applyLoginItem, buildTrayMenu, DATA_DIR, SOUNDS_DIR, BUNDLED_SOUNDS_DIR, EXT_DIR } = ctx;
  let lastAmbientAward = 0;
  const ATTACH_DIR = path.join(DATA_DIR, 'attachments');
  const H = (ch, fn) => ipcMain.handle(ch, async (e, payload) => {
    const r = await fn(payload || {}, e);
    return r === undefined ? null : r;
  });

  H('get-snapshot', (_p, e) => ctx.snapshotFor(e && e.sender));

  /* ---- sessions ---- */
  H('session:start', (p) => {
    const task = p.taskId ? store.data.tasks.find((t) => t.id === p.taskId) : null;
    let plan = p.useTaskTime && task && !task.done ? TaskProgress.measure(task, null, store.data.settings.timer.rounds) : null;
    if (session.isActive()) return session.publicState();   // a double click must not replace the live session (nor re-arm the close gate)
    ctx.gateCleared = false;
    /* Task time = what is LEFT of the plan, for both kinds: rounds still to do, or minutes still to study.
       A plan that is used up starts a normal session for the task instead of doing nothing. */
    if (plan && plan.goal - plan.actual <= 0) plan = null;
    const left = plan ? plan.goal - plan.actual : null;
    const plannedRounds = plan && !plan.free ? left : null;
    const mode = plan ? (plan.free ? 'free' : 'pomodoro') : (p.mode === 'free' ? 'free' : 'pomodoro');
    const st = session.start({ mode, plannedRounds, roundOffset: plannedRounds ? plan.actual % store.data.settings.timer.rounds : 0, freeMin: TaskProgress.clampMin(plan?.free ? left : p.freeMin, 0), taskId: p.taskId || null, label: String(task ? task.text : (p.label || '')).slice(0, 200) });
    store.mutate((d) => addFeed(d, { kind: 'info', text: T(task ? 'main.feed.startedTask' : 'main.feed.started', { mode: T(st.mode === 'free' ? 'home.mode.free' : 'home.mode.pomodoro'), task: task && task.text }) }));
    pushSnapshot();
    return st;
  });
  H('session:pause', () => session.pause());
  H('session:resume', () => session.resume());
  H('session:skip', () => session.skip());
  H('session:stop', (p) => session.stop({ abandon: !!p.abandon }));

  /* ---- settings & profile ---- */
  H('settings:set', (p) => {
    const Iron = require('../shared/iron.js');
    const roundsBefore = store.data.settings.timer.rounds;
    store.mutate((d) => {
      // Iron lock: enabling starts a self-lock; disabling is refused while
      // the lock runs (Settings UI hides the switch anyway). The WRITE goes
      // through Iron.applyIron — the single authority — so rapid toggling
      // can never slip past the lock check, and the pre-iron gentle guard +
      // sites choices are snapshotted exactly once (inside applyIron) before
      // anything gets hardened. Sites are deliberately left alone here:
      // store.enforceIron() hardens them on every write while the promise
      // runs and hands your old choices back when it ends.
      if (p.section === 'timer' && p.values && p.values.iron !== undefined) {
        Iron.applyIron(d, !!p.values.iron, Date.now());
        if (!p.values.iron && Iron.isLocked(d.settings.timer.ironLockedUntil, Date.now())) return;   // nope.
      }
      const sec = d.settings[p.section];
      const guardBefore = p.section === 'guardian' ? { enabled: (d.settings.guardian || {}).enabled, mode: (d.settings.guardian || {}).mode } : null;
      /* SECURITY FIX: settings:set used to Object.assign renderer values with
         no type/range checks, so a buggy or hostile renderer could persist
         e.g. guardian.scanSec = 0.000001 (verified: it survived save() and
         ran until restart). Clamp known fields through the SAME num()/str()
         helpers sanitizeData uses at load/import — legitimate UI values pass
         through untouched; only out-of-range/garbage gets corrected. */
      {
        const { num } = require('./store.js');
        let vals;
        if (RAW_SECTIONS.includes(p.section)) {
          // these sections send a RAW VALUE, not an object (UI contract)
          vals = { [p.section]: p.values };
        } else {
          vals = p.values && typeof p.values === 'object' && !Array.isArray(p.values) ? p.values : {};
        }
        const clean = {};
        for (const k of Object.keys(vals)) {
          if (!Object.prototype.hasOwnProperty.call(vals, k)) continue;   // never copy inherited props
          let v = vals[k];
          if (p.section === 'timer') {
            if (k === 'workMin') v = Math.round(num(v, 25, 1, TaskProgress.MAX_MIN));
            else if (k === 'shortMin') v = num(v, 5, 1, 120);
            else if (k === 'longMin') v = num(v, 15, 1, 240);
            else if (k === 'rounds') v = num(v, 4, 1, 24);
            else if (k === 'ironLockDays') v = num(v, 1, 1, 365);
            else if (k === 'mode') v = (v === 'free' || v === 'pomodoro') ? v : 'pomodoro';
            else if (k === 'iron' || k === 'strict' || k === 'autoStartBreaks' || k === 'autoStartFocus') v = !!v;
            else continue;   // ironLockedUntil only changes through Iron.applyIron; unknown keys are not stored
          } else if (p.section === 'guardian') {
            if (k === 'enabled' || k === 'onlyDuringSessions') v = !!v;
            else if (k === 'mode') v = (v === 'allow') ? 'allow' : 'block';
            else if (k === 'action') v = ['gentle', 'instant', 'remind'].includes(v) ? v : 'gentle';
            else if (k === 'graceSec') v = num(v, 15, 1, 600);
            else if (k === 'scanSec') v = num(v, 3, 1, 60);
            else continue;
          } else if (p.section === 'sound') {
            if (k === 'ui' || k === 'chimes') v = !!v;
            else if (k === 'volume') v = num(v, 0.6, 0, 1);
            else continue;
          } else if (p.section === 'idle') {
            if (k === 'enabled') v = !!v;
            else if (k === 'afterMin') v = num(v, 15, 2, 60);
            else continue;
          } else if (p.section === 'notify') {
            if (!['focusEnd', 'breakEnd', 'blocker'].includes(k)) continue;
            v = !!v;
          } else if (k === 'theme') v = Prefs.THEMES.includes(v) ? v : 'system';
          else if (k === 'language') v = Prefs.normLang(v);
          else if (k === 'dailyGoalMin') v = num(v, 120, 0, 720);
          else if (k === 'miniWindow' || k === 'bridgeAllowOrigins' || k === 'startWithWindows' || k === 'closeToTray' || k === 'confirmTaskDone' || k === 'confirmIronLoosen') v = !!v;
          else continue;
          clean[k] = v;
        }
        if (RAW_SECTIONS.includes(p.section)) {
          d.settings[p.section] = clean[p.section];
        } else if (sec && typeof sec === 'object' && !Array.isArray(sec)) {
          Object.assign(sec, clean);
        }
      }
      /* Iron strictness: timer/guardian edits are filtered through the same
         pure helpers the engine and the UI use — you cannot soften them
         mid-promise, and what gets stored is exactly what will run.
         Sites too: while the promise runs the master switch stays ON
         (store.enforceIron re-asserts this on every write anyway; filtering
         here keeps the returned/stored value honest). The list MODE
         (blocklist/allowlist) and `when` (during focus / always) stay free will. */
      /* An Iron focus round: the app guard cannot be switched off (effectiveGuard below holds it on while
         the Iron switch is on as well). A normal session leaves the guard free, and the list MODE
         (blocklist/allowlist) is free in every mode. */
      if (guardBefore && guardBefore.enabled && session.isIronFocus()) d.settings.guardian.enabled = true;
      if (Iron.resolveIron(d.settings.timer.iron, d.settings.timer.ironLockedUntil, Date.now())) {
        if (p.section === 'guardian') Object.assign(d.settings.guardian, Iron.effectiveGuard(d.settings.guardian, true));
        if (p.section === 'timer') Object.assign(d.settings.timer, Iron.effectiveTimer(d.settings.timer, true));
      }
      if (p.section === 'sites' || Iron.isLocked(d.settings.timer.ironLockedUntil, Date.now())) {
        Object.assign(d.sites, Iron.effectiveSites(d.sites, true));
      }
      /* A new set size moves the open Pomodoro tasks with it (TaskProgress.resizeSets). A running session keeps
         the set it started with; the next Start uses the new one. */
      if (p.section === 'timer' && d.settings.timer.rounds !== roundsBefore) TaskProgress.resizeSets(d.tasks, d.settings.timer.rounds);
    });
    if (p.section === 'guardian' || p.section === 'timer') guardian._loop();   // apply new scan interval / strictness
    if (p.section === 'language') buildTrayMenu();
    if (p.section === 'startWithWindows') applyLoginItem();
    pushSnapshot();
    return true;
  });
  H('profile:set', (p) => { store.mutate((d) => { d.profile.name = String(p.name || '').slice(0, 40); }); pushSnapshot(); return true; });
  H('pet:rename', (p) => { store.mutate((d) => { d.pet.name = String(p.name || 'Mochi').slice(0, 20); }); pushSnapshot(); return true; });
  H('pet:pet', () => {
    const res = store.mutate((d) => { d.pet.pets = (d.pet.pets || 0) + 1; d.counters.pets = (d.counters.pets || 0) + 1; return progress.evaluateAchievements(d, {}); });
    const byId = progress.achievementsById();
    for (const id of res) { store.mutate((d) => { d.achievements[id] = new Date().toISOString(); }); broadcast('reward', { kind: 'achievement', id, emoji: byId[id].emoji, name: byId[id].name, desc: byId[id].desc }); }
    pushSnapshot();
    return { pets: store.data.counters.pets };
  });

  /* ---- tasks ---- */
  H('tasks:add', (p) => {
    const payload = (p && typeof p === 'object') ? p : {};
    /* One kind of time per task: free time (minutes) or Pomodoros (a count); the other field is unused. */
    const kind = payload.kind === 'free' ? 'free' : 'pomodoro';
    const t = {
      id: 't' + Date.now() + Math.floor(Math.random() * 999), text: String(payload.text || '').trim().slice(0, 200), subject: String(payload.subject || '').trim().slice(0, 40),
      kind,
      est: kind === 'pomodoro' ? Math.max(1, Math.min(8, parseInt(payload.est, 10) || 1)) : 1,
      ...(kind === 'pomodoro' ? { roundsPerSet: store.data.settings.timer.rounds } : {}),   // today's set size; a later Rounds change updates it (resizeSets)
      min: kind === 'free' ? TaskProgress.clampMin(payload.min, 25, 5) : 0,
      done: false, pomosDone: 0, studiedMin: 0, sources: [], date: null, createdAt: Date.now(), completedAt: null, xpGiven: false
    };
    if (!t.text) return null;
    store.mutate((d) => { d.tasks.unshift(t); });
    pushSnapshot();
    return t;
  });
  H('tasks:toggle', (p) => {
    const before = store.data.tasks.find(t => t.id === p.id);
    if (before?.done && before.sources?.some(s => s.url && studySourceLoosens(store.data,s.url)) && !mayLoosen(p)) { refused(); return false; }
    const done = store.mutate((d) => {
      const t = d.tasks.find((t) => t.id === p.id);
      if (!t) return null;
      t.done = !t.done;
      t.completedAt = t.done ? Date.now() : null;
      /* XP and the counters are given ONCE per task: un-doing and re-doing a task used to farm +5 XP. */
      if (t.done && !t.xpGiven) {
        t.xpGiven = true;
        countTaskDone(d);
        return Object.assign({ rewarded: true }, t);
      }
      return t;
    });
    if (done && done.rewarded) {
      const evs = store.mutate((d) => grantXp(d, 5));
      sendRewardEvents(evs);
      grantAchievements({});
      store.mutate((d) => addFeed(d, { kind: 'good', xp: 5, text: T('main.feed.taskDone', { task: done.text }) }));
    }
    pushSnapshot();
    return true;
  });
  /* Completing a task (after the "Are you sure?" prompt) rewards it once and deletes it. */
  H('tasks:complete', (p) => {
    const res = store.mutate((d) => {
      const t = d.tasks.find((x) => x.id === p.id);
      if (!t) return null;
      const reward = !t.xpGiven;
      if (reward) countTaskDone(d);
      d.tasks = d.tasks.filter((x) => x.id !== t.id);
      return { text: t.text, reward };
    });
    if (!res) return { ok: false };
    if (res.reward) {
      sendRewardEvents(store.mutate((d) => grantXp(d, 5)));
      grantAchievements({});
      store.mutate((d) => addFeed(d, { kind: 'good', xp: 5, text: T('main.feed.taskDone', { task: res.text }) }));
    }
    pushSnapshot();
    return { ok: true, xp: res.reward ? 5 : 0 };
  });
  /** Would this link be blocked during a focus right now (so attaching it unblocks something)? */
  function studySourceLoosens(d, u) {
    return NookLinks.needsGrant(d,u,NookRules);
  }
  function countTaskDone(d) {
    d.counters.tasksDone = (d.counters.tasksDone || 0) + 1;
    const day = progress.dayStr();
    (d.daily[day] = d.daily[day] || { min: 0, sessions: 0, kills: 0, tasks: 0 }).tasks += 1;
  }
  H('tasks:remove', (p) => { store.mutate((d) => { d.tasks = d.tasks.filter((t) => t.id !== p.id); }); pushSnapshot(); return true; });
  H('tasks:addSource', (p) => {
    const u = NookLinks.normalize(p.url);
    const task = store.data.tasks.find(t => t.id === p.id);
    if (!u || !task) return false;
    if (task.sources?.some(s => s.url === u)) return true;
    /* A task's study source is never blocked (the extension allows it above every block rule), so
       attaching a link to a blocked site loosens the guard: during Iron it needs the same 60-second
       wait as allowing that site. */
    if (studySourceLoosens(store.data, u) && !mayLoosen(p)) { refused(); return false; }
    store.mutate(() => SourceData.addSources(task,[{ type: 'website', url: u, addedAt: Date.now() }]));
    pushSnapshot();
    return true;
  });
  H('tasks:removeSource', (p) => {
    store.mutate((d) => {
      const t = d.tasks.find((t) => t.id === p.id);
      if (!t?.sources) return;
      const index = p.sourceId ? t.sources.findIndex(s => s.id === p.sourceId) : p.idx;
      if (Number.isInteger(index) && index >= 0 && index < t.sources.length) t.sources.splice(index,1);
    });
    pushSnapshot();
    return true;
  });
  // The About page's "latest release" link. A fixed address, opened only when the user clicks:
  // StudyNook itself never contacts GitHub (no update check).
  H('app:openReleases', () => { shell.openExternal(RELEASES_URL); return true; });
  H('open:url', (p) => {
    const u = String(p.url || '');
    if (/^https?:\/\//i.test(u)) shell.openExternal(u);
    return true;
  });

  /* ---- apps (blocklists / allowlists) ---- */
  /* Iron list guard: while an Iron focus EXISTS (running OR paused) or the multi-day self-lock runs
     (outside its removal window), tightening a list is free and instant (block more, allow less), but
     LOOSENING it (removing or turning off a blocked app or site, adding or turning on an allowed one)
     needs a grant: the UI asks "Are you sure?", calls lists:loosenStart, waits Iron.LOOSEN_SEC seconds
     and sends the grant with the write. A write without a ready grant is refused. A normal session
     never guards the lists. Both the UI and these handlers check the same authority (shared/iron.js
     listsFrozenState), so the UI asks for the wait exactly when the backend needs it. */
  const listsFrozenNow = () => Iron.listsFrozenState(session.isIronFocus(), Iron.isLocked(store.data.settings.timer.ironLockedUntil, Date.now()), store.data.listsUnlockUntil, Date.now());
  let loosen = null;   // { token, at }: the one pending wait; a new start replaces it
  H('lists:loosenStart', () => {
    loosen = { token: crypto.randomBytes(12).toString('hex'), at: Date.now() };
    return { token: loosen.token, sec: Iron.LOOSEN_SEC };
  });
  /** May this loosening write go through? Always outside Iron; inside, only with a ready grant, which
      is used up. */
  const mayLoosen = (p) => {
    if (!listsFrozenNow()) return true;
    if (!loosen || !p || typeof p.grant !== 'string' || p.grant !== loosen.token || !Iron.grantReady(loosen.at, Date.now())) return false;
    loosen = null;
    return true;
  };
  const refused = () => { broadcast('list-frozen', {}); pushSnapshot(); return null; };
  registerSources(H,ctx,{ mayLoosen, refused });
  H('apps:add', (p) => {
    /* Only the blocklist takes a preset for a typed name: on the allowlist it would allow more
       programs than were typed (typing "steamwebhelper" would allow all of Steam). */
    const plat = process.platform === 'darwin' ? 'mac' : process.platform === 'linux' ? 'linux' : 'win';
    const preset = p.list !== 'allow' && catalog.presetForProcesses(Array.isArray(p.procs) ? p.procs : [], plat);
    if (preset) return addPreset(p, preset);
    if (p.list === 'allow' && !mayLoosen(p)) return refused();   // a new allowed app loosens the guard
    const list = p.list === 'allow' ? 'allow' : 'block';
    const entry = { id: 'a' + Date.now() + Math.floor(Math.random() * 999), label: String(p.label || '').slice(0, 60), emoji: typeof p.emoji === 'string' && p.emoji ? p.emoji.slice(0, 8) : '📦', procs: (p.procs || []).map((x) => catalog.normalizeProcName(x)).filter(Boolean), enabled: true };
    if (!entry.label || !entry.procs.length) return null;
    store.mutate((d) => { d.apps[list].push(entry); });
    pushSnapshot();
    return entry;
  });
  H('apps:addCatalog', (p) => addPreset(p, catalog.DISTRACTION_CATALOG.find(c => c.id === p.id)));
  function addPreset(p, c) {
    if (!c) return null;
    if (p.list === 'allow' && !mayLoosen(p)) return refused();
    const plat = process.platform === 'darwin' ? 'mac' : process.platform === 'linux' ? 'linux' : 'win';
    const procs = (c.procs[plat] && c.procs[plat].length ? c.procs[plat] : c.procs.win).slice();
    const list = p.list === 'allow' ? 'allow' : 'block';
    const entry = { id: 'a' + Date.now(), label: c.label, emoji: c.emoji || '📦', procs, enabled: true, catalogId: c.id };
    const existing = store.data.apps[list].find(e => e.catalogId === c.id);
    if (existing && existing.enabled !== false) return existing;
    /* Re-adding a switched-off preset switches it back on: free for the blocklist (tightening), and for the
       allowlist only after mayLoosen above. */
    if (existing) { store.mutate(d => { const e = d.apps[list].find(x => x.id === existing.id); if (e) e.enabled = true; }); pushSnapshot(); return existing; }
    store.mutate(d => { d.apps[list].push(entry); });
    pushSnapshot();
    return entry;
  }
  H('apps:remove', (p) => {
    // Removing a blocked app loosens the guard; removing an allowed one only tightens it.
    if (p.list !== 'allow' && !mayLoosen(p)) { refused(); return false; }
    store.mutate((d) => { const l = p.list === 'allow' ? 'allow' : 'block'; d.apps[l] = d.apps[l].filter((e) => e.id !== p.id); });
    pushSnapshot();
    return true;
  });
  H('apps:toggle', (p) => {
    const l = p.list === 'allow' ? 'allow' : 'block';
    const e = store.data.apps[l].find((x) => x.id === p.id);
    // Turning a blocked app off, or an allowed app on, loosens the guard; the other way round is free.
    const loosens = !!e && (l === 'block' ? e.enabled !== false : e.enabled === false);
    if (loosens && !mayLoosen(p)) { refused(); return false; }
    store.mutate((d) => { const x = d.apps[l].find((x) => x.id === p.id); if (x) x.enabled = !x.enabled; });
    pushSnapshot();
    return true;
  });
  H('apps:scan', async () => {
    const procs = await processes.listProcesses();
    const d = store.data;
    const listed = new Set();
    for (const l of ['block', 'allow']) for (const e of d.apps[l]) for (const p of e.procs) listed.add(p);
    const seen = new Set();
    const rows = [];
    for (const p of procs) {
      if (seen.has(p.norm)) continue;
      seen.add(p.norm);
      rows.push({ pid: p.pid, name: p.name, norm: p.norm });
    }
    rows.sort((a, b) => a.norm.localeCompare(b.norm));
    return rows.map((r) => ({ pid: r.pid, name: r.name, norm: r.norm, listed: listed.has(r.norm) }));
  });
  H('apps:previewAllow', async () => guardian.previewAllowlist());
  H('apps:killNow', async (p) => guardian.killNow(String(p.norm || '')));

  /* ---- sites ---- */
  H('sites:set', (p) => {
    let refusedSites = false;
    store.mutate((d) => {
      const before = { block: d.sites.block.slice(), allow: d.sites.allow.slice(), enabled: d.sites.enabled, mode: d.sites.mode };
      const patch = (p && p.patch && typeof p.patch === 'object' && !Array.isArray(p.patch)) ? p.patch : {};
      /* SECURITY FIX: enums/booleans were assigned unvalidated — a buggy or
         hostile renderer could persist mode:'banana', which makes rule
         matching fail open (nothing blocks) until the next restart. Same
         value sets the bridge's /sites endpoint and sanitizeData enforce. */
      if (typeof patch.enabled === 'boolean') d.sites.enabled = patch.enabled;
      if (patch.mode === 'block' || patch.mode === 'allow') d.sites.mode = patch.mode;
      if (patch.when === 'session' || patch.when === 'always') d.sites.when = patch.when;
      // normalizeEntry KEEPS paths (youtube.com/shorts stays youtube.com/shorts)
      for (const k of ['block', 'allow']) if (Array.isArray(patch[k])) d.sites[k] = dedupe(patch[k].map((x) => NookRules.normalizeEntry(x)).filter(Boolean)).slice(0, 500);
      /* Iron promise: while the self-lock runs you can NOT switch site
         blocking off — the write is filtered through Iron.effectiveSites
         (the same pure helper the UI renders from), so what you see is
         exactly what the extension gets. The list MODE (blocklist/allowlist)
         and `when` (during focus / always) stay YOUR choice.
         store.enforceIron() re-asserts this on every other write too, so no
         path softens it. */
      Object.assign(d.sites, Iron.effectiveSites(d.sites, Iron.isLocked(d.settings.timer.ironLockedUntil, Date.now())));
      /* Iron list guard (same rule as the app lists): while an Iron focus exists or the self-lock runs,
         blocking more sites and allowing fewer is free; removing a blocked site or allowing a new one
         needs a ready grant (the 60-second wait). Without one the loosening part is dropped. Blocking
         itself stays on during an Iron focus either way. A normal session leaves the lists free. */
      if (listsFrozenNow()) {
        const loosens = before.block.some((x) => !d.sites.block.includes(x)) || d.sites.allow.some((x) => !before.allow.includes(x));
        if (loosens && mayLoosen(p)) { if (session.isIronFocus() && before.enabled !== false) d.sites.enabled = true; }
        else { Object.assign(d.sites, Iron.freezeSites(before, d.sites, session.isIronFocus())); if (loosens) refusedSites = true; }
      }
    });
    if (refusedSites) broadcast('list-frozen', {});
    pushSnapshot();
    return true;
  });

  /* ---- extension finder (read-only: is the extension installed / enabled?) ---- */
  H('ext:detect', () => {
    const r = ExtFinder.detect({ extDir: EXT_DIR, live: { connected: !!ctx.extConnected, version: store.data.ext.version } });
    const vars = { path: EXT_DIR, other: r.otherPath || '', old: r.liveVersion || '', new: (r.folder && r.folder.version) || '' };
    return { status: r.status, title: T('ext.status.' + r.status + '.t', vars), detail: T('ext.status.' + r.status + '.d', vars) };
  });

  /* ---- subjects & notes ---- */
  H('subjects:set', (p) => {
    store.mutate(d => {
      const name = String(p.name || '').trim().slice(0,40);
      if (Array.isArray(p.list)) d.subjects = [...new Set(p.list.map(x => String(x || '').trim().slice(0,40)).filter(Boolean))].slice(0,40);
      else if (name && p.action === 'add' && !d.subjects.includes(name) && d.subjects.length < 40) d.subjects.push(name);
      else if (name && p.action === 'remove') d.subjects = d.subjects.filter(s => s !== name);
      if (name && d.subjects.includes(name) && Prefs.colorKey(p.color)) d.subjectColors = { ...d.subjectColors, [name]: Prefs.colorKey(p.color) };
      // a removed subject forgets its colour, so adding the name again starts from its default colour
      d.subjectColors = Object.fromEntries(Object.entries(d.subjectColors || {}).filter(([n]) => d.subjects.includes(n)));
    });
    pushSnapshot();
    return true;
  });
  H('notes:add', () => {
    const n = { id: 'n' + Date.now() + Math.floor(Math.random() * 999), title: '', body: '', dir: 'auto', attachments: [], updatedAt: Date.now() };
    store.mutate((d) => { d.notes = d.notes || []; d.notes.unshift(n); });
    pushSnapshot();
    return n;
  });
  function saveNote(p) {
    store.mutate((d) => {
      const n = (d.notes || []).find((x) => x.id === p.id);
      if (!n) return;
      if (p.title !== undefined) n.title = String(p.title).slice(0, 120);
      if (p.body !== undefined) n.body = String(p.body).slice(0, 50000);
      if (p.dir !== undefined) n.dir = ['auto', 'ltr', 'rtl'].includes(p.dir) ? p.dir : 'auto';
      n.updatedAt = Date.now();
    });
    return true;   // no snapshot push: called on every keystroke
  }
  H('notes:save', saveNote);
  // The window is closing with typing not yet saved: save it and write data.json right now (the
  // usual save is debounced and the quit may already be past its own final save).
  ipcMain.on('notes:saveNow', (e, p) => {
    try { saveNote(p || {}); store.saveNow(); e.returnValue = true; } catch (err) { e.returnValue = false; }
  });
  H('notes:remove', (p) => {
    store.mutate((d) => { d.notes = (d.notes || []).filter((x) => x.id !== p.id); });
    NoteFiles.removeNoteFiles(ATTACH_DIR, String(p.id || ''));
    pushSnapshot();
    return true;
  });

  /* ---- PDF attachments on notes (copied into <data>/attachments; the UI never sends a path to open) ---- */
  const noteById = (id) => (store.data.notes || []).find((x) => x.id === id);
  function attachFiles(noteId, paths) {
    const note = noteById(noteId);
    if (!note) return { added: 0, rejected: [], ok: false };
    const room = Math.max(0, NoteFiles.MAX_PER_NOTE - (note.attachments || []).length);
    const r = NoteFiles.addPdfs(ATTACH_DIR, noteId, paths, room);
    if (r.added.length) {
      store.mutate((d) => { const n = (d.notes || []).find((x) => x.id === noteId); if (n) { n.attachments = (n.attachments || []).concat(r.added); n.updatedAt = Date.now(); } });
      pushSnapshot();
    }
    return { ok: true, added: r.added.length, rejected: r.rejected };
  }
  H('notes:attach', async (p) => {
    if (!noteById(p.id)) return { ok: false, added: 0, rejected: [] };
    const res = await ctx.dialog.showOpenDialog(ctx.win(), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (res.canceled || !res.filePaths.length) return { ok: true, added: 0, rejected: [] };
    return attachFiles(p.id, res.filePaths);
  });
  H('notes:attachPaths', (p) => attachFiles(p.id, Array.isArray(p.paths) ? p.paths.filter((x) => typeof x === 'string' && x && SourceData.localPath(x)) : []));   // no network paths
  H('notes:openAttachment', async (p) => {
    const n = noteById(p.id);
    const a = n && (n.attachments || []).find((x) => x.id === p.att);
    const f = a && NoteFiles.attachmentPath(ATTACH_DIR, n.id, a.id);
    if (!f || !fs.existsSync(f)) return { ok: false, error: 'missing' };
    const err = await shell.openPath(f);
    return err ? { ok: false, error: err } : { ok: true };
  });
  H('notes:removeAttachment', (p) => {
    const n = noteById(p.id);
    if (!n || !(n.attachments || []).some((x) => x.id === p.att)) return false;
    NoteFiles.removeAttachmentFile(ATTACH_DIR, n.id, p.att);
    store.mutate((d) => { const m = (d.notes || []).find((x) => x.id === p.id); if (m) { m.attachments = (m.attachments || []).filter((x) => x.id !== p.att); m.updatedAt = Date.now(); } });
    pushSnapshot();
    return true;
  });

  /* ---- backups & sounds ---- */
  H('data:backupNow', () => ({ name: writeBackup() }));
  H('data:openBackups', () => { shell.openPath(path.join(DATA_DIR, 'backups')); return true; });
  H('data:openSounds', () => { fs.mkdirSync(SOUNDS_DIR, { recursive: true }); shell.openPath(SOUNDS_DIR); return true; });
  H('sound:get', (p) => {
    const id = String(p.id || '');
    if (!SOUND_IDS.has(id)) return { ok: false };
    // The user's own files first, then the recordings that ship with the app.
    for (const dir of [SOUNDS_DIR, BUNDLED_SOUNDS_DIR]) {
      if (!dir) continue;
      for (const ext of ['mp3', 'ogg', 'wav', 'm4a']) {
        const f = path.join(dir, id + '.' + ext);
        if (fs.existsSync(f)) {
          try { return { ok: true, base64: fs.readFileSync(f).toString('base64') }; } catch (e) { return { ok: false }; }
        }
      }
    }
    return { ok: false };
  });

  /* ---- guardian ---- */
  H('guardian:pause', (p) => {
    const m = parseInt(p.min, 10);
    if (!guardian.pauseFor(isNaN(m) ? 5 : Math.max(0, m))) {
      // Engine-level refusal: in Iron mode the pause never stops blocking.
      broadcast('toast', { title: T('main.toast.ironPause.t'), msg: T('main.toast.ironPause.d') });
    }
    pushSnapshot();
    return true;
  });

  /* ---- data ---- */
  /* SECURITY FIX: exports used to embed the LIVE bridge secret (ext.token)
     and pairing code — verified present in export output. Users email/save
     these files; anyone holding one could rewrite site blocklists or read
     session data over the localhost bridge until a manual reset. The
     running store keeps its token (extension stays paired); only the
     exported copy is redacted, exactly like the diagnostics blob already
     strips the pairing code. */
  const exportCopy = () => {
    const clone = JSON.parse(JSON.stringify(store.data));
    if (clone.ext) { clone.ext.token = ''; clone.ext.code = ''; }
    return clone;
  };
  H('data:export', () => JSON.stringify(exportCopy(), null, 2));
  /* Export data: one .zip with the data and every note's PDFs (backup-file.js), saved where the student picks. */
  H('data:exportFile', async () => {
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const res = await ctx.dialog.showSaveDialog(ctx.win(), {
      defaultPath: `studynook-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.zip`,
      filters: [{ name: 'StudyNook backup', extensions: ['zip'] }]
    });
    if (!res || res.canceled || !res.filePath) return { ok: false, canceled: true };
    try {
      const pdfs = BackupFile.writeBackupFile(res.filePath, exportCopy(), ATTACH_DIR);
      return { ok: true, name: path.basename(res.filePath), pdfs };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  /* Import and Reset would replace the Iron self-lock and the guarded lists, skipping the 60-second wait. */
  const ironHoldsData = () => Iron.isLocked(store.data.settings.timer.ironLockedUntil, Date.now()) || listsFrozenNow();
  const importRefused = () => {
    if (session && session.isRunning()) { broadcast('data-blocked', {}); return true; }
    if (ironHoldsData()) { broadcast('data-blocked', { iron: true }); return true; }
    return false;
  };
  /** Replace the data with an imported object; `zip` (an open .zip backup, or null) brings the notes' PDFs back. */
  function applyImport(obj2, zip) {
    if (!obj2 || typeof obj2 !== 'object' || Array.isArray(obj2)) throw new Error('bad');
    const { withDefaults, sanitizeData } = require('./store.js');
    const next = sanitizeData(withDefaults(obj2));
    /* The pairing and the bridge stay this app's own: an export carries no token (so taking the file's would
       unpair the extension for good), and a crafted file must not set a known token or open the bridge to web pages. */
    next.ext = Object.assign({}, next.ext, { token: store.data.ext.token, code: store.data.ext.code });
    next.settings.bridgeAllowOrigins = !!store.data.settings.bridgeAllowOrigins;
    const pdfs = BackupFile.restorePdfs(zip, next.notes, ATTACH_DIR);   // before pruning, so restored files are kept
    store.data = next;
    store.saveNow();
    NoteFiles.pruneAttachments(ATTACH_DIR, store.data.notes);   // PDFs of notes the import replaced
    pushSnapshot();
    return pdfs;
  }
  H('data:import', (p) => {
    if (importRefused()) return false;
    try { applyImport(JSON.parse(String(p.json || '')), null); return true; } catch (e) { return false; }
  });
  /* Import data from a file: a .zip backup (with PDFs) or a .json file from an older version. */
  H('data:importFile', async () => {
    if (importRefused()) return { ok: false, blocked: true };
    const res = await ctx.dialog.showOpenDialog(ctx.win(), { properties: ['openFile'], filters: [{ name: 'StudyNook backup', extensions: ['zip', 'json'] }] });
    if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, canceled: true };
    if (importRefused()) return { ok: false, blocked: true };   // a session may have started while the dialog was open
    const b = BackupFile.readBackupFile(res.filePaths[0]);
    if (!b) return { ok: false };
    try { return Object.assign({ ok: true }, applyImport(b.data, b.zip)); } catch (e) { return { ok: false }; } finally { b.close(); }
  });
  H('data:reset', () => {
    if (session && session.isRunning()) { broadcast('data-blocked', {}); return false; }
    if (ironHoldsData()) { broadcast('data-blocked', { iron: true }); return false; }
    const { defaultData } = require('./store.js');
    store.data = defaultData();
    store.saveNow();
    NoteFiles.pruneAttachments(ATTACH_DIR, []);   // "reset all data" includes attached PDFs
    pushSnapshot();
    return true;
  });
  H('data:openFolder', () => { shell.openPath(DATA_DIR); return true; });

  /* ---- misc ---- */
  H('ambient:minute', () => {
    if (Date.now() - lastAmbientAward < 55000) return true;
    lastAmbientAward = Date.now();
    store.mutate((d) => { d.counters.ambientMin = (d.counters.ambientMin || 0) + 1; });
    grantAchievements({});
    return true;
  });
  H('onboarding:done', () => { store.mutate((d) => { d.onboarded = true; }); return true; });
  H('iron:passed', () => { ctx.gateCleared = true; return true; });

  /* ---- windows ---- */
  H('win:min', () => { const w = ctx.win(); if (w) w.minimize(); return true; });
  H('win:close', () => {
    // Only an IRON session (running or paused, focus or break) keeps the
    // window open. A normal session is free: the X hides StudyNook to the
    // tray, where the timer and blocking keep running.
    if (session && session.isIronSession()) { broadcast('close-blocked', {}); return false; }
    if (session && session.isActive()) { const w = ctx.win(); if (w) w.hide(); if (ctx.trayHint) ctx.trayHint(); return true; }
    // Nothing left to protect → really quit, so no process lingers in Task Manager.
    // The guard or website blocking set to "always", or the student's own choice, keep the tray.
    const st = store.data, g = st.settings.guardian || {};
    const keepRunning = st.settings.closeToTray || (g.enabled && g.onlyDuringSessions === false) || (st.sites.enabled && st.sites.when === 'always');
    if (!keepRunning && ctx.quitApp) { ctx.quitApp(); return true; }
    const w = ctx.win();
    if (w) w.hide();   // hiding keeps timer+guard alive in tray
    return true;
  });
  H('win:show-main', () => { const w = ctx.win(); if (w) { w.show(); w.focus(); } return true; });

  /* ---- reminder window buttons ---- */
  H('reminder:allowOnce', (p) => { guardian.allowOnce(String(p.norm || ''), 5); pushSnapshot(); return true; });
  H('reminder:killNow', (p) => guardian.killNow(String(p.norm || '')));
  H('reminder:dismiss', () => { ctx.hideReminderWindow(); broadcast('reminder', null); return true; });
}

module.exports = { registerIpc, RAW_SECTIONS };
