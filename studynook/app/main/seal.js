/* ============================================================
   StudyNook · seal.js — the protected copy of the running session
   ------------------------------------------------------------
   A session is kept in three places, so deleting or editing one
   of them cannot change the timer:
     1. session.json     plain JSON, readable (the old copy)
     2. session.seal     this file: the same state, encrypted with
                         Windows' own user encryption (Electron
                         safeStorage / DPAPI) and checksummed. It
                         cannot be read or edited by hand; an edit
                         makes it fail to open.
     3. the extension    the browser extension keeps the last state
                         the app sent it (see sync-server.js /keep).
   On boot choose() picks: a seal that opens wins over session.json
   (and is logged when they differ); session.json is used only when
   the seal is missing or broken; the extension's copy only when
   both are gone.
   When a session ends the seal is not deleted: it is rewritten as
   "ended" with that session's start time, so neither an old
   session.json nor the extension's last copy can bring it back.
   The first line of the seal is a small plain header (active, iron,
   save time) so the watchdog, which cannot decrypt, still knows an
   Iron session is running when session.json was deleted.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeFileAtomic } = require('./atomic.js');

const MAGIC = 'NKS1';
const FILE = 'session.seal';
const KEY_FILE = 'seal.key';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Fallback cipher when the OS one is not available (plain Node tests, a Linux box with no keyring):
    AES-256-GCM with a random key kept beside the data. Still tamper-evident, only not secret. */
function keyCipher(keyFile) {
  let key = null;
  const getKey = () => {
    if (key) return key;
    try { key = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex'); } catch (e) { key = null; }
    if (!key || key.length !== 32) {
      key = crypto.randomBytes(32);
      try { fs.mkdirSync(path.dirname(keyFile), { recursive: true }); fs.writeFileSync(keyFile, key.toString('hex')); } catch (e) { /* in-memory key: the seal lasts this run */ }
    }
    return key;
  };
  return {
    kind: 'key',
    encrypt(text) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]);
    },
    decrypt(buf) {
      const d = crypto.createDecipheriv('aes-256-gcm', getKey(), buf.subarray(0, 12));
      d.setAuthTag(buf.subarray(12, 28));
      return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
    }
  };
}

/** Electron's safeStorage (DPAPI on Windows) when it works, otherwise the key-file fallback. */
function electronCipher(safeStorage, keyFile) {
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return { kind: 'os', encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) };
    }
  } catch (e) { /* fall through */ }
  return keyCipher(keyFile);
}

function parseHeader(text) {
  const nl = text.indexOf('\n');
  const head = (nl < 0 ? text : text.slice(0, nl)).split(' ');
  if (head[0] !== MAGIC) return null;
  return { active: head[1] === '1', iron: head[2] === '1', savedAt: Number(head[3]) || 0, body: nl < 0 ? '' : text.slice(nl + 1) };
}

/**
 * @param o.dir     data folder
 * @param o.cipher  {encrypt(text) → Buffer, decrypt(Buffer) → text}
 */
function createSeal(o) {
  const file = path.join(o.dir, FILE);
  const cipher = o.cipher || keyCipher(path.join(o.dir, KEY_FILE));
  return {
    file,
    /** Write the state. `null` = the session ended: the seal keeps an "ended" record of `endedStartedAt`. */
    save(st, endedStartedAt) {
      if (!st) st = { active: false, endedStartedAt: Number(endedStartedAt) || 0, savedAt: Date.now() };
      const json = JSON.stringify(st);
      const blob = cipher.encrypt(JSON.stringify({ st: json, h: sha(json) }));
      fs.mkdirSync(o.dir, { recursive: true });
      writeFileAtomic(file, `${MAGIC} ${st.active ? 1 : 0} ${st.active && st.iron ? 1 : 0} ${Number(st.savedAt) || 0}\n${Buffer.from(blob).toString('base64')}`);
    },
    /** {ok: true, st} | {ok: false, why: 'missing' | 'tampered'} */
    load() {
      let text;
      try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { ok: false, why: 'missing' }; }
      try {
        const h = parseHeader(text);
        if (!h || !h.body) return { ok: false, why: 'tampered' };
        const inner = JSON.parse(cipher.decrypt(Buffer.from(h.body, 'base64')));
        if (typeof inner.st !== 'string' || sha(inner.st) !== inner.h) return { ok: false, why: 'tampered' };
        const st = JSON.parse(inner.st);
        if (!st || typeof st !== 'object') return { ok: false, why: 'tampered' };
        return { ok: true, st };
      } catch (e) { return { ok: false, why: 'tampered' }; }
    }
  };
}

/** What the watchdog (no decryption) can tell: an Iron session by session.json, or by the seal's header
    when session.json is gone or says otherwise. Returns a session.json-shaped object or null. */
function watchView(dir) {
  let file = null;
  try { file = JSON.parse(fs.readFileSync(path.join(dir, 'session.json'), 'utf8')); } catch (e) { file = null; }
  if (file && file.active && file.iron) return file;
  try {
    const h = parseHeader(fs.readFileSync(path.join(dir, FILE), 'utf8'));
    if (h && h.active && h.iron && h.savedAt > 0) return { active: true, iron: true, savedAt: h.savedAt, from: 'seal' };
  } catch (e) { /* no seal */ }
  return file;
}

/** Do two saved states describe the same countdown? (Small timing differences are normal.) */
function sameState(a, b) {
  if (!a || !b) return false;
  const rem = (s) => (s.running ? (Number(s.endsAt) - Number(s.savedAt)) / 1000 : Number(s.pausedRemaining) || 0);
  return a.phase === b.phase && !!a.running === !!b.running && Number(a.roundIdx) === Number(b.roundIdx) &&
    Number(a.startedAt) === Number(b.startedAt) && !!a.iron === !!b.iron &&
    Number(a.phaseSec) === Number(b.phaseSec) &&
    Math.abs(rem(a) - rem(b)) <= 10 && Math.abs((Number(a.accumSec) || 0) - (Number(b.accumSec) || 0)) <= 10;
}

/**
 * Pick the state to restore at boot.
 * @param seal  result of seal.load()
 * @param file  parsed session.json or null
 * @returns {st, source: 'seal'|'file'|null, conflict: boolean, sealWhy}
 *   conflict: session.json exists but says something else than the seal (edited, or left from another session)
 */
function choose(seal, file) {
  if (seal && seal.ok && seal.st && seal.st.active) {
    return { st: seal.st, source: 'seal', conflict: !!file && !sameState(seal.st, file), sealWhy: null };
  }
  // The seal says the session in session.json already ended: an old or copied-back file cannot revive it.
  if (seal && seal.ok && file && file.active && !(Number(file.startedAt) > (Number(seal.st.endedStartedAt) || 0))) {
    return { st: null, source: 'seal', conflict: true, sealWhy: null };
  }
  if (file && file.active) return { st: file, source: 'file', conflict: false, sealWhy: seal ? seal.why : 'missing' };
  return { st: null, source: null, conflict: false, sealWhy: seal ? seal.why : 'missing' };
}

/**
 * The extension's copy, offered when the app came back with no local session. Only taken when the seal
 * is gone or broken (an intact "ended" seal means the session really ended), for a session that is not
 * already in the history and is still recent.
 * @param keep        the state the extension sent back (untrusted: it lives in the browser's storage)
 * @param sealRes     seal.load() at the time
 * @param endedStarts startedAt values of sessions already recorded in the history
 */
function acceptExtensionCopy(keep, sealRes, endedStarts, now, staleMs) {
  if (!keep || typeof keep !== 'object' || !keep.active) return false;
  if (!['focus', 'short', 'long'].includes(keep.phase)) return false;
  const saved = Number(keep.savedAt) || 0;
  if (!(saved > 0) || saved > now + 60000 || now - saved > staleMs) return false;
  const phaseSec = Number(keep.phaseSec) || 0;
  if (!(phaseSec > 0) || phaseSec > 12 * 3600) return false;
  if ((endedStarts || []).includes(Number(keep.startedAt))) return false;
  if (sealRes && sealRes.ok) {
    if (sealRes.st && sealRes.st.active) return false;                     // the app has its own session
    if (!(Number(keep.startedAt) > (Number(sealRes.st && sealRes.st.endedStartedAt) || 0))) return false;
  }
  return true;
}

module.exports = { createSeal, electronCipher, keyCipher, watchView, choose, sameState, acceptExtensionCopy, parseHeader, FILE, KEY_FILE };
