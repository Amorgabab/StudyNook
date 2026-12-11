'use strict';
/* Backup files. A backup (the daily one, "Back up now" and Export data) is one .zip holding the data as
   studynook-backup.json (the same JSON older versions wrote on its own) plus each note's PDFs, unchanged, at
   attachments/<noteId>/<attId>.pdf. Restoring reads the JSON, then copies back the PDFs the restored notes list.
   Older backups that are a plain .json file still restore (their notes keep whatever PDFs are on this PC).
   Entry names are never used as paths: PDFs are looked up by names rebuilt from ids that pass NoteFiles.isSafeId. */
const fs = require('fs');
const path = require('path');
const Zip = require('./zip.js');
const NoteFiles = require('./note-files.js');

const DATA_NAME = 'studynook-backup.json';
const MAX_JSON = 200 * 1024 * 1024;
const pdfEntry = (noteId, attId) => 'attachments/' + noteId + '/' + attId + '.pdf';

/** Write `data` (an object) and the PDFs its notes list to `file`, through a temp file so a failed write never
    leaves half a backup under the real name. PDFs missing from disk are skipped. Returns the number of PDFs. */
function writeBackupFile(file, data, attachRoot) {
  const entries = [{ name: DATA_NAME, data: Buffer.from(JSON.stringify(data, null, 2), 'utf8'), deflate: true }];
  for (const n of (data && data.notes) || []) {
    for (const a of (n && n.attachments) || []) {
      const src = a && NoteFiles.attachmentPath(attachRoot, n.id, a.id);
      if (!src) continue;
      try { if (!fs.statSync(src).isFile()) continue; } catch (e) { continue; }
      entries.push({ name: pdfEntry(n.id, a.id), data: () => fs.readFileSync(src) });   // read one at a time while writing
    }
  }
  const tmp = file + '.tmp';
  try {
    Zip.writeZip(tmp, entries);
    fs.renameSync(tmp, file);
  } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* nothing to clean */ } throw e; }
  return entries.length - 1;
}

/** Open a backup (.zip, or a plain .json from an older version). Returns { data, zip } (zip is null for JSON;
    call close() when done) or null when the file is not a readable StudyNook backup. */
function readBackupFile(file) {
  try {
    if (Zip.looksLikeZip(file)) {
      const zip = Zip.openZip(file);
      if (!zip) return null;
      const raw = zip.read(DATA_NAME, MAX_JSON);
      const data = raw ? parseObject(raw.toString('utf8')) : null;
      if (!data) { zip.close(); return null; }
      return { data, zip, close: () => zip.close() };
    }
    if (fs.statSync(file).size > MAX_JSON) return null;
    const data = parseObject(fs.readFileSync(file, 'utf8'));
    return data ? { data, zip: null, close: () => {} } : null;
  } catch (e) { return null; }
}
function parseObject(text) {
  try { const o = JSON.parse(String(text).replace(/^\uFEFF/, '')); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; }
}

/** Copy the PDFs of `notes` out of an open backup into the attachments folder. Only real PDFs (header
    %PDF-) under the size limit are written. Returns { restored, missing }. */
function restorePdfs(zip, notes, attachRoot) {
  let restored = 0, missing = 0;
  if (!zip) return { restored, missing };
  for (const n of notes || []) {
    for (const a of (n && n.attachments) || []) {
      const dest = a && NoteFiles.attachmentPath(attachRoot, n.id, a.id);
      if (!dest) continue;
      const buf = zip.read(pdfEntry(n.id, a.id), NoteFiles.MAX_BYTES);
      if (!buf || buf.length < 5 || buf.toString('latin1', 0, 5) !== '%PDF-') { missing++; continue; }
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        restored++;
      } catch (e) { missing++; }
    }
  }
  return { restored, missing };
}

const isBackupName = (f) => /^backup-.*\.(json|zip)$/.test(f);

module.exports = { writeBackupFile, readBackupFile, restorePdfs, isBackupName, DATA_NAME, pdfEntry };
