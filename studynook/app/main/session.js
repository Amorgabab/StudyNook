/* ============================================================
   StudyNook · session.js — the focus timer engine
   ------------------------------------------------------------
   Lives in the MAIN process so your timer keeps running even
   if the window is hidden. Emits ticks every second and
   completes phases (focus → break → focus …).
   Modes:
     • pomodoro: work / short-break / long-break rounds
     • free:     one long focus stretch of your chosen length
   ============================================================ */
'use strict';

const TaskProgress = require('../shared/task-progress.js');
const MAX_ROUNDS = 99 * 24;      // largest stored task estimate (99 sets) x largest set (24 rounds)
const TICK_MS = 500;           // how often the engine checks the clock
const SLEEP_GAP_MS = 20000;    // a silence this long between ticks means the PC slept: that time is not focus time

class SessionEngine {
  /**
   * @param {object} hooks
   *   getSettings() → data.settings.timer
   *   onTick(state)                    every second
   *   onPhaseEnd(info)                 a phase finished / session stopped
   *   onState()                        push fresh snapshot to all windows
   *   onSleepSkipped(seconds)          optional: the clock was moved forward after a sleep
   */
  constructor(hooks) {
    this.hooks = hooks;
    this.s = null;                 // active session or null
    this.timer = null;
    this.lastTickSec = -1;
    this.killsThisSession = [];    // [{label, count}]
    /* Iron mode is chosen by the USER at session start (or via the iron
       switch): `isIron()` / `ironActive()` are the single authorities and
       they are scoped to the RUNNING FOCUS PHASE:
         • strictness (guard never disarms — not even while the timer is
           paused, instant close, strict mode on) applies ONLY while an iron
           focus is running — you choose iron or no-iron when you press Start;
         • PAUSE IS NOT BLOCKED: pausing an iron focus only stops the clock —
           the app guard keeps closing distractions the whole time. What iron
           still refuses is ending early without going through the gate;
         • your Sites choices ("during focus" vs "always", blocking on/off)
           are FREE WILL — nothing here rewrites them behind your back;
         • during breaks and after the session ends, your own saved guard
           choices apply again exactly as stored — nothing stays secretly
           hardened in the background;
         • mid-session file edits can neither enable nor disable the promise:
           the flag is frozen at start, and while the multi-day self-lock
           runs a restored/active iron focus keeps it anyway (tamper-proof).
       The stored switch itself is only ever *written* through settings:set's
       guarded path (Iron.applyIron); direct file edits are re-normalized on
       load (store.sanitizeData) and re-asserted on every save
       (store.enforceIron). */
    this.ironAtStart = false;
  }

  /** The engine's live view of "is this focus iron?". True only while a
      focus phase is actually running with iron chosen at start (or
      re-derived from the self-lock after a crash-restart). Idle / breaks →
      false: strictness is a per-session thing, decided when you press
      Start — never a permanent background mode. */
  isIron() {
    return !!(this.s && this.s.phase === 'focus' && this.s.iron);
  }

  /** Iron strictness is IN EFFECT only while a focus phase is actually
      running with iron chosen at start ("when starting the session, iron or
      no iron — you choose"). It is NOT tied to the multi-day switch lock:
      once the session ends, your own guard/site choices (gentle warn,
      only-during-focus, blocking off…) apply again exactly as saved.
      A hand-edited data.json can't fake it either — while the self-lock
      runs, an already-active iron focus keeps its promise.
      In effect means: the app guard never disarms (even if you pause the
      timer), closes instantly, and strict mode is on. Pause itself is
      allowed — it only stops the clock, never the blocking. */
  ironActive() {
    if (!this.s || this.s.phase !== 'focus') return false;
    if (this.hooks.isIronLocked && this.hooks.isIronLocked()) return true;
    return !!this.s.iron;
  }

  isActive() { return !!this.s; }
  isFocusing() { return !!this.s && this.s.phase === 'focus' && this.s.running; }
  /** TRUE for the WHOLE life of a session — running OR paused, focus phase
      or break. This is the authority for every "you can't do that while a
      session exists" gate (close the window, quit from tray, edit the frozen
      lists, reset data, start another session): pausing only stops the
      CLOCK, it must never unlock any of those. The old clock-aware version
      (`!!this.s && this.s.running`) made a paused session invisible to the
      gates — which is exactly why closing / unblocking worked while paused. */
  isRunning() { return !!this.s; }
  /** A focus round exists (running OR paused), Iron or not. Blocking and the block-list freeze key off this:
      pausing stops the clock, never the blocking. */
  isFocusPhase() { return !!(this.s && this.s.phase === 'focus'); }
  /** Clock-true: the timer is actually ticking right now (not paused). Only
      for display-ish checks — never for iron enforcement gates. */
  isTicking() { return !!this.s && this.s.running; }
  /** True whenever a focus phase of the session exists and it was started
      as an iron one — RUNNING OR PAUSED. The app guard uses this so that
      pausing the timer in iron mode stops the CLOCK but never the blocking. */
  isIronFocus() { return !!(this.s && this.s.phase === 'focus' && this.s.iron); }
  /** The whole session (focus OR break, running OR paused) was started as Iron. The session-wide locks
      key off this: the window cannot be closed, the app cannot be quit and the watchdog relaunches it.
      A normal session has none of these. */
  isIronSession() { return !!(this.s && this.s.iron); }

  start({ mode = 'pomodoro', freeMin = 0, plannedRounds = null, roundOffset = 0, taskId = null, label = '' } = {}) {
    /* One session at a time: a second Start (double click, a stale window) must not silently replace a live
       session, and above all not an Iron one, whose only exits are its gate or its natural end. */
    if (this.s) return this.publicState();
    const t = this.hooks.getSettings();
    const clampInt = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo ? Math.min(hi, n) : def; };
    plannedRounds = plannedRounds == null ? null : clampInt(plannedRounds, 1, MAX_ROUNDS, null);
    roundOffset = clampInt(roundOffset, 0, MAX_ROUNDS, 0);
    /* You choose iron or no-iron HERE, when you press Start: the stored
       switch (kept true by the self-lock while your promise runs) is frozen
       into the session. Editing data.json mid-session can't change it. */
    const Iron = require('../shared/iron.js');
    const ironOn = Iron.resolveIron(t.iron, t.ironLockedUntil, Date.now());
    /* Never longer than 9 h 59 min (TaskProgress.MAX_MIN), whatever the caller or an old data.json says. */
    const workSec = TaskProgress.clampMin(mode === 'free' ? freeMin : t.workMin, TaskProgress.clampMin(t.workMin, 25)) * 60;
    this.s = {
      mode,
      running: true,
      phase: 'focus',
      phaseSec: workSec,
      endsAt: Date.now() + workSec * 1000,
      pausedRemaining: null,
      roundIdx: 0,
      rounds: mode === 'free' ? 1 : plannedRounds || t.rounds,
      roundsPerSet: t.rounds, roundOffset,
      startedAt: Date.now(),
      sessionFocusSec: 0,        // focused seconds across the whole session
      phaseAccumStart: 0,        // sessionFocusSec snapshot at phase start
      phaseStartAt: Date.now(),
      taskId, label,
      iron: ironOn               // frozen at start — tamper-proof for this session
    };
    this.ironAtStart = this.s.iron;
    this.killsThisSession = [];
    this._loop();
    this._persist();
    this.hooks.onState && this.hooks.onState();
    return this.publicState();
  }

  /** Pause the focus clock. `by: 'idle'` marks a pause made because nobody was at the PC: IdleWatch resumes
      it by itself when they come back, and `rewindSec` hands back the minutes they were already away (no
      input for that long is not focus time). A pause by hand never resumes by itself. */
  pause({ by = 'user', rewindSec = 0 } = {}) {
    /* Iron focus CAN be paused — pausing only stops the clock. The app
       guard keeps blocking the whole time (guardian.isArmed ignores the
       timer's running state while an iron focus exists), and ending early
       still has to go through the gate. */
    if (!this.s || !this.s.running) return this.publicState();
    /* ...but a BREAK cannot be paused, Iron or not: nothing is blocked during a break, so a paused break
       would be an endless, unblocked break. Resume is never refused. */
    if (this.s.phase !== 'focus') return this.publicState();
    /* The OS idle time keeps counting while the PC sleeps, but sleep was already taken off the clock
       (_skipGap). Catch up on a sleep the tick loop has not seen yet, then hand back only the
       minutes that were awake time: otherwise a nap during focus was handed back twice. */
    this._catchUpGap();
    const seg = this._focusedSecInPhase();
    const want = Math.max(0, Math.round(Number(rewindSec) || 0) - this.sleptSecSince(Date.now() - (Number(rewindSec) || 0) * 1000));
    const back = Math.min(want, seg);
    this.lastRewindSec = back;
    this.s.sessionFocusSec += seg - back;
    this.s.pausedRemaining = Math.min(this.s.phaseSec, this.remainingSec() + back);
    this.s.running = false;
    this.s.pausedBy = by === 'idle' ? 'idle' : 'user';
    this._persist();
    this.hooks.onState && this.hooks.onState();
    return this.publicState();
  }

  resume() {
    if (!this.s || this.s.running) return this.publicState();
    this.s.running = true;
    this.s.endsAt = Date.now() + (this.s.pausedRemaining || this.remainingSec()) * 1000;
    this.s.pausedRemaining = null;
    this.s.pausedBy = null;
    this.s.phaseStartAt = Date.now();
    this._persist();
    this.hooks.onState && this.hooks.onState();
    return this.publicState();
  }

  /** 'idle' while a focus is paused because nobody was at the PC, 'user' for a pause by hand, null otherwise. */
  pausedBy() { return this.s && !this.s.running ? (this.s.pausedBy || 'user') : null; }

  /** Skip current BREAK to the next focus round. (Skipping focus = give up → use stop.) */
  skip() {
    if (!this.s || this.s.phase === 'focus') return this.stop({ abandon: true });
    /* Iron strictness: while an iron session runs, breaks can't be skipped —
       that would let you fast-forward past a blocked period with the guard
       asleep. Checked on the SESSION flag (not ironActive(), which is scoped
       to the focus phase) so it also holds during breaks. */
    if (this.s.iron) return this.publicState();
    return this._endPhase(false);
  }

  stop({ abandon = false } = {}) {
    if (!this.s) return null;
    const s = this.s;
    if (s.running) s.sessionFocusSec += this._focusedSecInPhase();
    /* Only the focus round that is still open: rounds already finished were credited at their own
       _endPhase(true), and main.js treats this as an unfinished focus, so the whole-session total counted
       them twice (daily minutes, XP, pet, task time). Ending in a break adds nothing. */
    const minutes = s.phase === 'focus' ? Math.floor(Math.max(0, s.sessionFocusSec - s.phaseAccumStart) / 60) : 0;
    const info = {
      phase: 'session-stop', minutes, sessionMin: Math.floor(s.sessionFocusSec / 60), completed: false, abandon,
      kills: this.killsThisSession, mode: s.mode, taskId: s.taskId,
      label: s.label, startedAt: s.startedAt, roundsDone: s.roundIdx
    };
    this.s = null;
    this._stopLoop();
    this.killsThisSession = [];
    // null snapshot → the persist hook DELETES session.json, so a later
    // boot can never resurrect an ended session ("started from scratch"
    // bug after repeated open/close cycles).
    this._persist();
    this.hooks.onPhaseEnd && this.hooks.onPhaseEnd(info);
    this.hooks.onState && this.hooks.onState();
    return { minutes, abandon };
  }

  /** Compute how many seconds of the saved accum belong to the CURRENT open
      phase, using the persisted snapshot fields (never the live clock).
      Shared by restore() and recoverable() so both agree on the math. */
  static _phaseBankedSec(st) {
    /* The countdown itself is the truth: a running round had `endsAt - savedAt` left when it was saved, a
       paused one had `pausedRemaining`. The old math counted from `phaseStartAt`, which resume() moves to
       the moment of resuming, so a kill after a pause brought back almost the whole round (4 min left came
       back as 21). */
    if (st.phase !== 'focus') return 0;
    const phaseSec = Math.max(0, Number(st.phaseSec) || 0);
    return Math.max(0, Math.min(phaseSec, phaseSec - SessionEngine._remAtSave(st)));
  }

  /** Seconds the open phase had left when the snapshot was saved. */
  static _remAtSave(st) {
    const phaseSec = Math.max(0, Number(st.phaseSec) || 0);
    if (!st.running) return Math.max(0, Math.min(phaseSec, Math.round(Number(st.pausedRemaining) || 0)));
    const savedTime = Number(st.savedAt) || Date.now();
    const endsAt = Number(st.endsAt);
    if (!Number.isFinite(endsAt) || endsAt <= 0) return phaseSec;
    return Math.max(0, Math.min(phaseSec, Math.round((endsAt - savedTime) / 1000)));
  }

  /** Pure check used at boot BEFORE any mutation: can this persisted
      snapshot be resumed, or must it be salvaged? Returns
      { ok: true } when restore() would produce a live session, otherwise
      { ok: false, why } with a human-readable reason. Keeps main.js from
      half-restoring a broken state (e.g. a focus round whose full length
      elapsed while the app was dead). */
  static recoverable(st) {
    if (!st || !st.active) return { ok: false, why: 'no active session' };
    if (!['focus', 'short', 'long'].includes(st.phase)) return { ok: false, why: 'unknown phase in saved state' };
    /* A running focus saved with 0 s left is NOT dropped: the save happens on the tick that ends the round, so a
       kill in that window always looks like this. restore() brings it back with 0 s left and the first tick ends it
       as a completed round (or main.js calls finishCreditedRound() when data.json already has the credit). Dead
       time never counts, so a round cannot "finish while the app was closed". */
    return { ok: true };
  }

  /** Restore a persisted session after a crash / "End task" kill / restart.
      The engine was built for this (`persist` writes session.json every few
      seconds and `restore` reads it back) — but nobody ever called it, so a
      killed app made the session look like it never started. Now main.js
      actually restores it here.

      Time while the app was DEAD does not count against you: the timer
      resumes exactly where it was left, as if no time passed. For a RUNNING
      focus we keep only the focused seconds accrued up to the last persist
      (`accumSec` minus what the open phase had banked at save time) and
      rebuild `endsAt` from that remainder. The iron promise is FROZEN AT
      START — restore honours the flag persisted in the snapshot instead of
      re-deriving it from live settings, so a self-lock that expired (or got
      cleared) while the app was dead can't silently soften an active iron
      focus back to gentle mode. Tamper-proofing still wins upward: while a
      live self-lock runs, iron stays on even if the file says false. */
  restore(st) {
    if (!st || !st.active) return null;
    // Refuse structurally invalid snapshots outright — never half-restore a
    // corrupt file into a zombie session (main.js salvages these instead).
    if (!['focus', 'short', 'long'].includes(st.phase)) return null;
    const Iron = require('../shared/iron.js');
    const t = this.hooks.getSettings() || {};
    const locked = Iron.isLocked(t.ironLockedUntil, Date.now());
    /* Re-derived LIVE on restore, never trusted from the file: while the
       self-lock runs the promise holds even if session.json was hand-edited
       to smuggle iron off; once the lock expired, a hand-edited FALSE can't
       survive either — resolveIron re-asserts it from the stored switch
       (data.json), which store.sanitizeData/enforceIron keep tamper-proof.
       The snapshot's own `iron` field is only consulted when NEITHER the
       lock nor the stored switch says true (e.g. the switch was genuinely
       flipped off after the lock expired → the restored session follows
       the user's new choice). */
    const iron = locked || Iron.resolveIron(t.iron, t.ironLockedUntil, Date.now()) || !!st.iron;
    const accum = Math.max(0, Number(st.accumSec) || 0);
    const phaseBanked = Math.min(SessionEngine._phaseBankedSec(st), accum);
    const remAtSave = SessionEngine._remAtSave(st);
    const now = Date.now();
    const phase = ['focus', 'short', 'long'].includes(st.phase) ? st.phase : 'focus';
    // A running focus resumes as if its phase had started `phaseBanked` seconds ago: the next
    // save then still shows the true elapsed time, so a second kill restores the same countdown
    // (stamping the phase as starting now made it rewind to the full length). A paused phase's
    // banked seconds already sit inside the session total.
    const liveFocus = phase === 'focus' && !!st.running;
    this.s = {
      mode: st.mode === 'free' ? 'free' : 'pomodoro',
      running: !!st.running,
      phase: ['focus', 'short', 'long'].includes(st.phase) ? st.phase : 'focus',
      phaseSec: Math.max(0, Number(st.phaseSec) || 0),
      endsAt: 0,
      pausedRemaining: Number(st.pausedRemaining) || 0,
      roundIdx: Math.max(0, Number(st.roundIdx) || 0),
      rounds: Math.max(1, Number(st.rounds) || 4),
      roundOffset: Math.max(0, Number(st.roundOffset) || 0),
      roundsPerSet: Math.max(1, Number(st.roundsPerSet) || Number((this.hooks.getSettings() || {}).rounds) || 4),   // older saves: the setting, not the plan length
      startedAt: Number(st.startedAt) || Date.now(),
      sessionFocusSec: liveFocus ? Math.max(0, accum - phaseBanked) : accum,
      phaseAccumStart: Math.max(0, accum - phaseBanked),
      phaseStartAt: liveFocus ? now - phaseBanked * 1000 : now,
      taskId: st.taskId || null, label: String(st.label || ''),
      pausedBy: !st.running && st.pausedBy === 'idle' ? 'idle' : null,
      iron
    };
    // Rebuild the countdown from where it was left off — dead time is free.
    if (this.s.phase === 'focus' && this.s.running) {
      this.s.pausedRemaining = null;
      this.s.endsAt = Date.now() + remAtSave * 1000;
    } else if (this.s.running) {
      // a running break: honour its original end if it hasn't fully elapsed
      this.s.endsAt = Math.max(Date.now(), Number(st.endsAt) || Date.now());
    } else {
      const pr = st.pausedRemaining == null || st.pausedRemaining === '' ? NaN : Number(st.pausedRemaining);
      this.s.pausedRemaining = Math.min(this.s.phaseSec, Number.isFinite(pr) && pr >= 0 ? pr : this.s.phaseSec);
    }
    this.ironAtStart = iron;
    this._lastRem = null;
    this.lastTickSec = -1;
    this.killsThisSession = [];
    this._loop();
    this.hooks.onState && this.hooks.onState();
    return this.publicState();
  }

  recordKill(label) {
    const hit = this.killsThisSession.find((k) => k.label === label);
    if (hit) hit.count += 1;
    else this.killsThisSession.push({ label, count: 1 });
  }

  remainingSec() {
    if (!this.s) return 0;
    if (!this.s.running) return this.s.pausedRemaining || 0;
    return Math.max(0, Math.round((this.s.endsAt - Date.now()) / 1000));
  }

  _focusedSecInPhase() {
    if (!this.s || !this.s.running || this.s.phase !== 'focus') return 0;
    return Math.max(0, Math.round((Date.now() - this.s.phaseStartAt) / 1000));
  }

  _loop() {
    this._stopLoop();
    this._lastTickAt = Date.now();
    this.timer = setInterval(() => this._tick(), TICK_MS);
  }
  _stopLoop() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }

  /* Sleep / suspend / hibernate: the timer is wall-clock based, so without this a PC that slept
     through a focus round would wake up with the round over and credited in full (and an Iron
     session would end without its gate). Ticks fire every TICK_MS; a much longer gap means the
     machine was asleep (or the process was frozen), so the running clock is moved forward by that
     gap: the timer stops while the PC sleeps. Paused sessions have nothing to shift. */
  _skipGap(gapMs) {
    const s = this.s;
    if (!s || !s.running || gapMs <= 0) return 0;
    s.endsAt += gapMs;
    s.phaseStartAt += gapMs;
    this._sleeps = (this._sleeps || []).filter((x) => Date.now() - x.at < 24 * 3600 * 1000).concat({ at: Date.now(), ms: gapMs });
    this._persist();
    this.hooks.onSleepSkipped && this.hooks.onSleepSkipped(Math.round(gapMs / 1000));
    return gapMs;
  }

  /** Seconds of sleep skipped (see _skipGap) that ended after `since` (ms), capped to the time since then. */
  sleptSecSince(since) {
    let ms = 0;
    for (const x of (this._sleeps || [])) if (x.at > since) ms += Math.min(x.ms, x.at - since);
    return Math.round(ms / 1000);
  }

  /** Run the sleep check now instead of waiting for the next tick (pause() needs an up-to-date clock). */
  _catchUpGap() {
    if (!this._lastTickAt) return;
    const now = Date.now();
    const gap = now - this._lastTickAt - TICK_MS;
    if (gap > SLEEP_GAP_MS) { this._lastTickAt = now; this._skipGap(gap); }
  }

  _tick() {
    if (!this.s) return;
    const now = Date.now();
    const gap = this._lastTickAt ? now - this._lastTickAt - TICK_MS : 0;
    this._lastTickAt = now;
    if (gap > SLEEP_GAP_MS) this._skipGap(gap);
    /* The wall clock moved BACK (time zone fix, manual change, NTP): the countdown must not grow. Move the
       running clock back by the same amount; the check below only caught jumps bigger than the whole round. */
    else if (gap < -1000 && this.s.running) { this.s.endsAt += gap; this.s.phaseStartAt += gap; this._lastRem = null; }
    let rem = this.remainingSec();
    // wall-clock jump protection: if remaining exceeds the phase length
    // (clock moved backwards), resync from the last sane remainder
    if (this.s.running && rem > this.s.phaseSec) {
      const sane = this._lastRem != null ? Math.min(this._lastRem, this.s.phaseSec) : this.s.phaseSec;
      this.s.endsAt = Date.now() + sane * 1000;
      rem = sane;
    }
    if (this.s.running) this._lastRem = rem;
    if (rem !== this.lastTickSec) {
      this.lastTickSec = rem;
      this.hooks.onTick && this.hooks.onTick(this.publicState());
      if (rem % 5 === 0) this._persist();   // crash-proof session persistence
    }
    if (rem <= 0 && this.s.running) this._endPhase(true);
  }

  /* ---------- crash/kill-proof persistence ---------- */
  persistState() {
    if (!this.s) return null;
    const s = this.s;
    return {
      active: true, mode: s.mode, running: s.running, phase: s.phase,
      phaseSec: s.phaseSec, endsAt: s.endsAt, pausedRemaining: s.pausedRemaining,
      roundIdx: s.roundIdx, rounds: s.rounds, roundsPerSet: s.roundsPerSet, roundOffset: s.roundOffset, taskId: s.taskId, label: s.label,
      startedAt: s.startedAt,
      phaseStartAt: s.phaseStartAt,
      accumSec: s.sessionFocusSec + this._focusedSecInPhase(),
      pausedBy: s.running ? null : (s.pausedBy || 'user'),
      /* The promise is FROZEN at Start — persist it with the snapshot so a
         crash-restart restores the exact strictness you chose, even if the
         multi-day self-lock expired (or was cleared) while the app was dead.
         A live self-lock ALSO forces the flag true here: while the promise
         runs, a hand-edited session.json can never smuggle iron off during
         a restart — restore() re-derives `locked || st.iron` anyway, but
         writing the truth keeps the file consistent with the lock. */
      iron: !!s.iron || !!(this.hooks.isIronLocked && this.hooks.isIronLocked()),
      savedAt: Date.now()
    };
  }
  /** Live view of "is an iron focus EXISTING right now" for external gates
      (the apps-list freeze in main.js). True whenever a focus phase exists
      that was started as iron — running OR paused — or the self-lock runs
      (checked by the caller's hook; this method only knows the session). */
  isIronFocusExisting() { return this.isIronFocus(); }
  _persist() {
    if (!this.hooks.persist) return;
    try { this.hooks.persist(this.s ? this.persistState() : null); } catch (e) {}
  }

  /** A phase finished naturally (completed=true) or was skipped (false). */
  _endPhase(completed) {
    const s = this.s;
    if (!s) return null;
    const t = this.hooks.getSettings();
    const wasFocus = s.phase === 'focus';
    let minutes = 0;

    if (wasFocus) {
      if (s.running) s.sessionFocusSec += this._focusedSecInPhase();
      const phaseFocusedSec = completed ? s.phaseSec : (s.sessionFocusSec - s.phaseAccumStart);
      minutes = completed ? Math.round(s.phaseSec / 60) : Math.floor(phaseFocusedSec / 60);
    }

    if (!this._quiet) this.hooks.onPhaseEnd && this.hooks.onPhaseEnd({
      phase: s.phase, minutes, completed, abandon: false,
      kills: this.killsThisSession, mode: s.mode, taskId: s.taskId,
      label: s.label, startedAt: s.startedAt, roundsDone: s.roundIdx + (wasFocus ? 1 : 0)
    });

    /* ---- advance to the next phase ---- */
    if (s.mode === 'free') {
      if (completed) this._sessionComplete(s);
      this.s = null;
      this._stopLoop();
      // free mode ends with the first focus → delete session.json (null
      // snapshot) so a later boot can't resurrect a finished session.
      this._persist();
      this.hooks.onState && this.hooks.onState();
      return this.publicState();
    }

    const beginPhase = (phase, sec) => {
      s.phase = phase;
      s.phaseSec = sec;
      s.phaseAccumStart = s.sessionFocusSec;
      s.phaseStartAt = Date.now();
      const auto = phase === 'focus' ? t.autoStartFocus : t.autoStartBreaks;
      if (auto) { s.running = true; s.endsAt = Date.now() + sec * 1000; }
      else { s.running = false; s.pausedRemaining = sec; }
      s.pausedBy = null;
    };

    if (wasFocus) {
      s.roundIdx += 1;
      const isLong = (s.roundIdx + (s.roundOffset || 0)) % Math.max(1, s.roundsPerSet || t.rounds) === 0;
      beginPhase(isLong ? 'long' : 'short', (isLong ? t.longMin : t.shortMin) * 60);
    } else {
      if (s.roundIdx >= s.rounds) {          // whole plan finished 🎉
        this._sessionComplete(s);
        this.s = null;
        this._stopLoop();
        this._persist();                     // delete session.json — done for good
        this.hooks.onState && this.hooks.onState();
        return this.publicState();
      }
      beginPhase('focus', t.workMin * 60);
      /* A NEW focus round = a NEW promise: the close-gate re-arms every
         round, so clearing it once can't let you Alt+F4 through rounds 2+
         of the same iron session. */
      if (this.hooks.onFocusStart) this.hooks.onFocusStart();
    }
    this.lastTickSec = -1;
    this._persist();
    this.hooks.onState && this.hooks.onState();
    return this.publicState();
  }

  /** Boot found the focus round of a restored session already credited in data.json (the app was killed after
      saving the credit and before session.json moved on): advance to the next phase without crediting it again. */
  finishCreditedRound() {
    if (!this.s || this.s.phase !== 'focus') return this.publicState();
    this._quiet = true;
    try { return this._endPhase(true); } finally { this._quiet = false; }
  }

  /** The session ran to its natural end (free round done, or every Pomodoro round done). Main uses this
      for the "remove blocked items after a long session" window. Early ends never reach here. */
  _sessionComplete(s) {
    if (this.hooks.onSessionComplete) {
      try { this.hooks.onSessionComplete({ startedAt: s.startedAt, focusMin: Math.floor((s.sessionFocusSec || 0) / 60) }); } catch (e) { /* reporting only */ }
    }
  }

  publicState() {
    if (!this.s) return { active: false, running: false, blockActive: false, phase: 'idle', remainingSec: 0, totalSec: 0, roundIdx: 0, rounds: 0, roundsPerSet: 0, roundOffset: 0, mode: null, taskId: null, label: '', iron: false };
    const s = this.s;
    return {
      active: true,
      running: s.running,
      pausedBy: s.running ? null : (s.pausedBy || 'user'),
      /* "A focus round exists" — RUNNING OR PAUSED, Iron or not — travels to the extension: pausing only
         stops the clock, it must never unlock the website guard. This is NOT an Iron flag (`iron` below is):
         Iron-only actions, like closing a browser whose extension went quiet, ask ironActive(). */
      blockActive: s.phase === 'focus',
      phase: s.phase,                       // focus | short | long
      remainingSec: this.remainingSec(),
      totalSec: s.phaseSec,
      roundIdx: s.roundIdx,
      rounds: s.rounds,
      roundsPerSet: s.roundsPerSet,      // the round dots under the countdown (TaskProgress.roundDots)
      roundOffset: s.roundOffset || 0,
      mode: s.mode,
      taskId: s.taskId,
      label: s.label,
      /* The frozen-at-Start promise travels to the renderer here, so the UI
         (End early gate, hardened toggles) agrees with the engine instead of
         re-guessing from live settings — they can diverge when the self-lock
         expires or iron is edited mid-session. */
      iron: !!s.iron
    };
  }
}

module.exports = { SessionEngine };
