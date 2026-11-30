/* ============================================================
   StudyNook · iron.js — the Iron Session gate (pure helpers)
   Ending an iron focus early = 60s cool-down + type the exact
   sentence (GitHub delete-account style friction).
   ============================================================ */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.NookIron = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SENTENCE = 'i choose to end my focus early';
  const COOLDOWN_SEC = 60;
  const LOCK_DAYS_DEFAULT = 4;
  /* Case, spacing, accents (é = e), curly vs straight apostrophes and Arabic
     diacritics/tatweel are ignored, so the translated sentence is typeable on
     any keyboard — the friction is the cool-down and the typing, not spelling. */
  function normalize(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ًͯ-ٕـ]/g, '')
      .replace(/[‘’]/g, "'").replace(/[آأإ]/g, 'ا').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function matches(typed, target) { return normalize(typed) === normalize(target || SENTENCE); }
  function lockDays(v) { const n = Number(v); return Number.isFinite(n) ? Math.max(1, Math.min(30, Math.round(n))) : LOCK_DAYS_DEFAULT; }
  function makeLock(now, days) { return (now || Date.now()) + lockDays(days) * 24 * 60 * 60 * 1000; }
  function isLocked(until, now) { return !!until && until > (now || Date.now()); }
  /** Human lock countdown. Never prints a leading "0d" — under 24h it shows h/m only. */
  function remainingHms(until, now) {
    let ms = Math.max(0, (until || 0) - (now || Date.now()));
    const d = Math.floor(ms / 86400000); ms -= d * 86400000;
    const h = Math.floor(ms / 3600000); ms -= h * 3600000;
    const m = Math.floor(ms / 60000);
    return (d > 0 ? d + 'd ' : '') + h + 'h ' + m + 'm';
  }

  /* ---------- the Iron switch itself: one-way, tamper-proof ----------
     resolveIron() is THE authority on whether iron mode is on. Anything
     that reads or writes settings.timer.iron goes through it, so editing
     data.json by hand can never silently turn the promise off:
       • while the self-lock runs → iron stays ON even if the file says
         false (the countdown keeps its meaning instead of going stale);
       • once the lock has expired → the stored value wins again, so the
         user can genuinely switch iron off in Settings.
     applyIron() is the matching write guard: the flag may only change
     when the lock is not running. Pure helpers — no fs, no electron. */
  function resolveIron(stored, until, now) {
    if (isLocked(until, now)) return true;
    return !!stored;
  }
  function applyIron(d, wanted, now) {
    const t = objTimer(d);
    if (isLocked(t.ironLockedUntil, now)) return false;   // refuse the flip
    const v = !!wanted;
    if (v && !t.iron) {
      /* Snapshot the gentle choices BEFORE hardening — exactly once per
         promise. store.enforceIron() re-asserts strictness on every write;
         it only fills this snapshot when missing, so rapid toggling can
         never overwrite it with already-hardened values. */
      const sites = (d && d.sites) || {};
      d.__ironSaved = {
        guard: Object.assign({}, (d.settings || {}).guardian),
        sites: { enabled: sites.enabled !== false, mode: sites.mode === 'allow' ? 'allow' : 'block' }
      };
      t.ironLockedUntil = makeLock(now, t.ironLockDays);
    }
    t.iron = v;
    return true;
  }
  /** Normalize the three iron fields to safe values (used by store sanitize). */
  function normalizeFields(t, now) {
    t.iron = !!t.iron;
    t.ironLockDays = lockDays(t.ironLockDays);
    const u = Number(t.ironLockedUntil);
    t.ironLockedUntil = Number.isFinite(u) && u > 0 ? Math.min(u, 8.64e15) : 0;
    if (t.ironLockedUntil && t.ironLockedUntil <= now) { t.ironLockedUntil = 0; t.iron = false; }
    return t;
  }

  /* ---------- Iron strictness: one source of truth for every surface ----------
     Choosing Iron when you press Start doesn't just mean "no early stop":
     while that iron focus runs, the guards harden so what the UI shows and
     what actually runs can never disagree. effectiveGuard() / effectiveTimer()
     are PURE — both the main process (before acting/writing) and the renderer
     (before drawing toggles/segments) call them, so the displayed state IS
     the enforced state:
       • guardian: guard stays ON, style becomes instant close (gentle/remind
         would let you sit on a warning card instead of losing the app), and
         "only during focus" is ignored — the guard never disarms mid-promise.
         The list MODE (blocklist vs allowlist) stays YOUR choice in iron too;
       • timer: strict mode is forced on (ending early earns zero XP);
       • pause: the timer may still be paused — pausing only STOPS THE CLOCK.
     SITES: the master switch is not free will during an iron promise —
     effectiveSites() forces site blocking ON whenever the self-lock runs
     (the whole point of the promise is that distractions get blocked, and
     the switch used to be flip-able mid-session). The list MODE and your
     "during focus / always" timing choice stay YOURS — `mode` and `when`
     are never rewritten. Outside iron, sites settings pass through
     untouched.
     When Iron is off these are identity functions — user choices untouched. */
  function effectiveGuard(guard, ironOn) {
    const g = Object.assign({}, guard || {});
    if (!ironOn) return g;
    g.enabled = true;
    g.action = 'instant';
    /* MODE stays YOURS in iron too — pick blocklist or allowlist freely.
       (It used to be forced to 'allow', which made the choice disappear.) */
    return g;
  }
  /** Iron lock → site blocking is always ON. The list MODE (block vs allow)
      is deliberately left alone — free will, like `when`. */
  function effectiveSites(sites, locked) {
    const s = Object.assign({}, sites || {});
    if (locked) s.enabled = true;
    return s;
  }
  function effectiveTimer(timer, ironOn) {
    const t = Object.assign({}, timer || {});
    if (!ironOn) return t;
    t.strict = true;
    return t;
  }
  /** The single authority on whether Iron guards the block LISTS right now ("frozen"). Only Iron does;
      a normal session leaves every list, switch and mode free. Guarded = an Iron focus exists (running
      or paused), or the multi-day self-lock runs. Guarded lists can always be tightened, and loosened
      only after the confirm and the 60-second wait (grantReady below). The self-lock opens for UNLOCK_MIN minutes after a
      finished session of UNLOCK_SESSION_MIN+ focused minutes (pass that end time as unlockUntil), but
      an Iron focus round always stays frozen. main.js (IPC guard), the bridge and the renderer all
      derive it the same way, so the UI asks for the wait exactly when the backend needs it. */
  function listsFrozenState(ironFocus, locked, unlockUntil, now) {
    if (ironFocus) return true;
    return !!locked && !(Number(unlockUntil) > (now || Date.now()));
  }
  /** Iron guard for the WEBSITE lists, used when a write comes WITHOUT a finished 60-second wait (a
      plain write from the app window, or any write from the extension's popup). Tightening passes:
      blocked sites can be added and allowed sites removed. Loosening is dropped: a blocked site is
      never removed and no allowed site is added. Pure: takes what is stored and what someone wants
      stored, returns what may be stored. */
  function freezeSites(current, wanted, focusRound) {
    const arr = (a) => (Array.isArray(a) ? a : []);
    const cur = current || {}, want = wanted || {};
    const block = arr(cur.block).slice();
    for (const x of arr(want.block)) if (!block.includes(x)) block.push(x);
    const wantAllow = Array.isArray(want.allow) ? want.allow : arr(cur.allow);
    const allow = arr(cur.allow).filter((x) => wantAllow.includes(x));
    const out = Object.assign({}, want, { block, allow });
    /* During an Iron focus round blocking cannot be turned off either. The list mode (block vs allow)
       stays the user's choice in every mode. */
    if (focusRound && cur.enabled !== false) out.enabled = true;
    return out;
  }
  /* ---------- loosening a guarded list (Iron) ----------
     While Iron guards the lists, LOOSENING one (removing or turning off a blocked app or site, adding
     or turning on an allowed one) is allowed, but only after the person confirms and waits
     LOOSEN_SEC seconds, the same countdown as ending an Iron session. The main process starts the
     wait (lists:loosenStart) and hands out a one-time grant; a write carrying that grant is accepted
     once the wait is over and for GRANT_TTL_SEC after it. Tightening is always free and instant. */
  const LOOSEN_SEC = COOLDOWN_SEC;
  const GRANT_TTL_SEC = 120;
  function grantReady(startedAt, now) {
    const el = (now || Date.now()) - Number(startedAt);
    return Number(startedAt) > 0 && el >= (LOOSEN_SEC - 1) * 1000 && el <= (LOOSEN_SEC + GRANT_TTL_SEC) * 1000;
  }
  /* ---------- the Iron removal window ----------
     While the Iron self-lock runs, blocked apps and sites can be ADDED any time, and removing (or
     disabling) one needs the confirm and the 60-second wait, except during the UNLOCK_MIN minutes
     after a session of at least UNLOCK_SESSION_MIN focused minutes ran to its end (never during an
     Iron focus round), when it is instant.
     Outside Iron the lists are always free. canRemove() is true only while that window is open. */
  const UNLOCK_SESSION_MIN = 120;
  const UNLOCK_MIN = 30;
  function canRemove(unlockUntil, now, frozen) {
    return !frozen && Number(unlockUntil) > (now || Date.now());
  }

  function objTimer(d) {
    const s = (d && d.settings) || {};
    if (!s.timer || typeof s.timer !== 'object' || Array.isArray(s.timer)) s.timer = {};
    return s.timer;
  }
  return { SENTENCE, COOLDOWN_SEC, LOCK_DAYS_DEFAULT, normalize, matches, lockDays, makeLock, isLocked, remainingHms, resolveIron, applyIron, normalizeFields, effectiveGuard, effectiveSites, effectiveTimer, listsFrozenState, freezeSites, LOOSEN_SEC, GRANT_TTL_SEC, grantReady,
    UNLOCK_SESSION_MIN, UNLOCK_MIN, canRemove };
});
