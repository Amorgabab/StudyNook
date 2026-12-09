/* ============================================================
   StudyNook · planner.js  (PURE LOGIC — no dependencies)
   ------------------------------------------------------------
   Decides WHICH running processes count as "targets" under the
   two guard modes:
     • block mode → close apps on your blocklist
     • allow mode → close everything EXCEPT allowlist + OS-safety list
   The actual killing happens in guardian.js (main process).
   This file only reasons, so it can be unit-tested safely.
   ============================================================ */
'use strict';

const catalog = require('../shared/catalog.js');
const { pathKey } = require('./source-data');
/* Installers that keep one folder per version (Squirrel "app-1.0.9200", Store packages
   "Name_2.2440.9.0_x64__hash", "1.2.3" folders) move the exe on every update. Paths are
   compared without those version parts, so an update neither frees a blocked app nor
   closes an allowed one. */
const installKey = (k) => k.replace(/\\app-\d+(?:\.\d+)+(?=\\)/gi, '\\app-*').replace(/_\d+(?:\.\d+){1,3}_/g, '_*_').replace(/\\\d+(?:\.\d+){1,3}(?=\\)/g, '\\*');

/**
 * @param {Array<{pid:number, name:string, norm:string}>} procs  running processes
 * @param {object} opts
 *   mode:      'block' | 'allow'
 *   block:     [{label, procs:[norm...], enabled}]   (block mode lists)
 *   allow:     [{label, procs:[norm...], enabled}]   (allow mode lists)
 *   allowOnce: { [norm]: untilTimestampMs }           (temporary "leave it alone")
 *   platform:  'win32' | 'darwin' | 'linux'
 *   selfPid:   number  (our own PID — never touch)
 *   requireWindow: boolean  (allow mode: only close processes with hasWindow === true)
 *   alsoBlock: boolean  (allow mode during an Iron focus: enabled blocklist entries still close)
 * @returns {Array<{pid, name, norm, label, reason}>}
 */
function chooseTargets(procs, opts) {
  const platform = opts.platform === 'darwin' || opts.platform === 'linux' ? opts.platform : 'win32';
  const never = catalog.NEVER_KILL[platform] || catalog.NEVER_KILL.win;
  const now = Date.now();
  const allowedOnce = (norm) => {
    const until = opts.allowOnce && opts.allowOnce[norm];
    return !!until && until > now;
  };
  const isNeverKill = (norm) => never.some((n) => norm === n || norm.startsWith(n + ' ') || norm.startsWith(n + '.'));

  // Build lookup of enabled entries → normalized proc names
  const blockPaths = new Map(), blockByNameWhenUnknown = new Map(), allowPaths = new Set(), unknownAllowedNames = new Set();
  const blockNames = new Map(); // norm -> label
  for (const e of (opts.block || [])) {
    if (e.enabled === false) continue;
    if (Array.isArray(e.paths) && e.paths.some((p) => pathKey(p))) {
      for (const p of e.paths) if (pathKey(p)) {
        blockPaths.set(installKey(pathKey(p)), e.label);
        /* When a program's path cannot be read (it runs as administrator, or the list fell back
           to one without paths) the name decides: unknown must never mean "not blocked". */
        blockByNameWhenUnknown.set(catalog.normalizeProcName(p), e.label);
      }
      continue;
    }
    for (const p of (e.procs || [])) {
      const n = catalog.normalizeProcName(p);
      if (n) blockNames.set(n, e.label || n);
    }
  }
  const allowNames = new Set();
  for (const e of (opts.allow || [])) {
    if (e.enabled === false) continue;
    if (Array.isArray(e.paths) && e.paths.some((p) => pathKey(p))) {
      for (const p of e.paths) if (pathKey(p)) { allowPaths.add(installKey(pathKey(p))); unknownAllowedNames.add(catalog.normalizeProcName(p)); }
      continue;
    }
    for (const p of (e.procs || [])) {
      const n = catalog.normalizeProcName(p);
      if (n) allowNames.add(n);
    }
  }

  /* Allow mode with nothing allowed would close EVERY program (editor, notes,
     PDF reader…) and throw away unsaved work. That is never what an empty
     list means — treat it as "nothing to enforce yet". */
  const allowEmpty = allowNames.size === 0 && allowPaths.size === 0;
  /* alsoBlock (an Iron focus in allow mode): the blocklist still closes its apps, so switching the mode, which
     stays free, cannot be used to stop all blocking with an empty allowlist. */
  const alsoBlock = opts.mode !== 'block' && !!opts.alsoBlock;
  if (opts.mode !== 'block' && allowEmpty && !alsoBlock) return [];

  const targets = [];
  const seen = new Set();

  for (const p of procs) {
    if (p.pid === opts.selfPid) continue;                 // us
    if (isNeverKill(p.norm)) continue;                   // OS safety
    if (allowedOnce(p.norm)) continue;                   // "leave it for 5 min"
    /* Allow mode on Windows only closes programs you can see (a visible window). Background and
       tray programs are not "distractions you opened", and the names we never kill are only a
       short list. If we could not tell (hasWindow missing), leave the program alone. */
    if (seen.has(p.pid)) continue;
    const exe = pathKey(p.exe);
    const exeLong = p.exeLong ? pathKey(p.exeLong) : '';   // the long form of an 8.3 path (guardian.js), matched too
    const inPaths = (set) => !!exe && (set.has(installKey(exe)) || (!!exeLong && set.has(installKey(exeLong))));
    const blockPathLabel = () => blockPaths.get(installKey(exe)) || (exeLong && blockPaths.get(installKey(exeLong)));
    let hit = null;
    if (opts.mode === 'block' || alsoBlock) {
      if (inPaths(blockPaths)) hit = { label: blockPathLabel(), reason: 'blocklist' };
      else if (!exe && blockByNameWhenUnknown.has(p.norm)) hit = { label: blockByNameWhenUnknown.get(p.norm), reason: 'blocklist' };
      else if (blockNames.has(p.norm)) hit = { label: blockNames.get(p.norm), reason: 'blocklist' };
    }
    if (!hit && opts.mode !== 'block' && !allowEmpty) {
      if (opts.requireWindow && p.hasWindow !== true) continue;
      if (!exe && unknownAllowedNames.has(p.norm)) continue;
      if (!allowNames.has(p.norm) && !inPaths(allowPaths)) hit = { label: p.name, reason: 'not-on-allowlist' };
    }
    if (hit) {
      seen.add(p.pid);
      targets.push({ pid: p.pid, name: p.name, norm: p.norm, label: hit.label, reason: hit.reason });
    }
  }
  return targets;
}

/** Group targets by label → [{label, pids:[...], norms:[...], count}] (for logs & warnings) */
function groupTargets(targets) {
  const m = new Map();
  for (const t of targets) {
    if (!m.has(t.label)) m.set(t.label, { pids: [], norms: new Set() });
    const g = m.get(t.label);
    g.pids.push(t.pid);
    g.norms.add(t.norm);
  }
  return [...m.entries()].map(([label, g]) => ({ label, pids: g.pids, norms: [...g.norms], count: g.pids.length }));
}

module.exports = { chooseTargets, groupTargets };
