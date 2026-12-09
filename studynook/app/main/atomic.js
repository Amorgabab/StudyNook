'use strict';
const fs = require('fs');

/* Write a file so a kill or a power cut at any instant leaves either the old or the new content, never half of
   it (a half-written session.json reads as "no session" and loses the focus round). The temp file is flushed to
   disk (fsync) and renamed over the target. A refused rename (a virus scanner holding the file) is retried a
   few times, then falls back to a plain write rather than losing the save. */
function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { /* no wait */ } }
function writeFileAtomic(file, text) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (i < 2) { sleepSync(50); continue; }
      fs.writeFileSync(file, text);
      try { fs.unlinkSync(tmp); } catch (e2) { /* left behind; the next save reuses it */ }
      return;
    }
  }
}
module.exports = { writeFileAtomic };
