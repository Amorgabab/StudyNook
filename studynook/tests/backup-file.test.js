'use strict';
/* Backups are one .zip with the data and the notes' PDFs: they round-trip through Export / Import, older
   .json backups still import, damaged-data recovery reads both kinds, and a crafted zip cannot write outside
   the attachments folder or slip in something that is not a PDF. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Zip = require('../app/main/zip.js');
const BackupFile = require('../app/main/backup-file.js');
const NoteFiles = require('../app/main/note-files.js');
const { Store } = require('../app/main/store.js');
const { rig } = require('./ipc-fixture');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nook-backup-'));
const PDF = (tag) => Buffer.from('%PDF-1.7\n% ' + tag + '\n' + 'x'.repeat(3000) + '\n%%EOF\n', 'latin1');

suite('backup zip · format', () => {
  test('crc32 matches the standard check value', () => {
    expect(Zip.crc32(Buffer.from('123456789'))).toBe(0xCBF43926);
    if (zlib.crc32) expect(Zip.crc32(PDF('a'))).toBe(zlib.crc32(PDF('a')));
  });
  test('stored and deflated entries read back byte for byte; a corrupted entry is refused', () => {
    const f = path.join(tmp(), 'a.zip');
    Zip.writeZip(f, [{ name: 'a.json', data: Buffer.from('{"x":1}'.repeat(500)), deflate: true }, { name: 'b/c.pdf', data: () => PDF('b') }]);
    expect(Zip.looksLikeZip(f)).toBe(true);
    const z = Zip.openZip(f);
    expect(z.names).toEqual(['a.json', 'b/c.pdf']);
    expect(z.read('a.json', 1e6).toString()).toBe('{"x":1}'.repeat(500));
    expect(z.read('b/c.pdf', 1e6).equals(PDF('b'))).toBe(true);
    expect(z.read('b/c.pdf', 10)).toBe(null);          // over the caller's limit
    expect(z.read('missing', 1e6)).toBe(null);
    z.close();
    const buf = fs.readFileSync(f);
    const at = buf.indexOf('% b');
    buf[at + 2] = 0x41;                                 // flip a byte inside the stored PDF
    fs.writeFileSync(f, buf);
    const z2 = Zip.openZip(f);
    expect(z2.read('b/c.pdf', 1e6)).toBe(null);
    z2.close();
  });
  test('a JSON file is not a zip', () => {
    const f = path.join(tmp(), 'b.json');
    fs.writeFileSync(f, '{}');
    expect(Zip.looksLikeZip(f)).toBe(false);
    expect(Zip.openZip(f)).toBe(null);
  });
});

suite('backup zip · backup files', () => {
  const setup = () => {
    const dir = tmp(), root = path.join(dir, 'attachments');
    const put = (n, a, tag) => { fs.mkdirSync(path.join(root, n), { recursive: true }); fs.writeFileSync(NoteFiles.attachmentPath(root, n, a), PDF(tag)); };
    put('n1', 'a1', 'one'); put('n1', 'a2', 'two'); put('n2', 'a3', 'three');
    const data = { notes: [
      { id: 'n1', title: 'Bio', attachments: [{ id: 'a1', name: 'cells.pdf' }, { id: 'a2', name: 'dna.pdf' }, { id: 'gone', name: 'lost.pdf' }] },
      { id: 'n2', title: 'Chem', attachments: [{ id: 'a3', name: 'atoms.pdf' }] }
    ] };
    return { dir, root, data };
  };
  test('a backup holds the data and every PDF on disk; restore puts them back unchanged', () => {
    const { dir, root, data } = setup();
    const f = path.join(dir, 'backup.zip');
    expect(BackupFile.writeBackupFile(f, data, root)).toBe(3);   // the missing one is skipped
    expect(fs.existsSync(f + '.tmp')).toBe(false);
    const b = BackupFile.readBackupFile(f);
    expect(b.data).toEqual(data);
    const root2 = path.join(dir, 'other-pc');
    expect(BackupFile.restorePdfs(b.zip, data.notes, root2)).toEqual({ restored: 3, missing: 1 });
    b.close();
    expect(fs.readFileSync(NoteFiles.attachmentPath(root2, 'n2', 'a3')).equals(PDF('three'))).toBe(true);
  });
  test('an older plain .json backup still reads (with a BOM too), with no PDFs to restore', () => {
    const f = path.join(tmp(), 'old.json');
    fs.writeFileSync(f, '\uFEFF' + JSON.stringify({ xp: 5 }));
    const b = BackupFile.readBackupFile(f);
    expect(b.data).toEqual({ xp: 5 });
    expect(b.zip).toBe(null);
    expect(BackupFile.restorePdfs(b.zip, [{ id: 'n1', attachments: [{ id: 'a1' }] }], tmp())).toEqual({ restored: 0, missing: 0 });
    expect(BackupFile.readBackupFile(path.join(tmp(), 'nope.zip'))).toBe(null);
  });
  test('a crafted zip cannot write outside attachments or plant a non-PDF', () => {
    const dir = tmp(), f = path.join(dir, 'evil.zip');
    Zip.writeZip(f, [
      { name: BackupFile.DATA_NAME, data: Buffer.from(JSON.stringify({ notes: [{ id: '..', attachments: [{ id: 'x' }] }, { id: 'n1', attachments: [{ id: 'exe' }, { id: '../../evil' }] }] })) },
      { name: 'attachments/../x.pdf', data: PDF('x') },
      { name: 'attachments/n1/exe.pdf', data: Buffer.from('MZ not a pdf') }
    ]);
    const b = BackupFile.readBackupFile(f);
    const root = path.join(dir, 'attachments');
    expect(BackupFile.restorePdfs(b.zip, b.data.notes, root).restored).toBe(0);
    b.close();
    expect(fs.existsSync(path.join(dir, 'x.pdf'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'n1', 'exe.pdf'))).toBe(false);
  });
  test('a zip without the data file is not a backup', () => {
    const f = path.join(tmp(), 'other.zip');
    Zip.writeZip(f, [{ name: 'readme.txt', data: Buffer.from('hi') }]);
    expect(BackupFile.readBackupFile(f)).toBe(null);
  });
});

suite('backup zip · damaged data recovery reads .zip and .json backups', () => {
  test('the newest backup is used, whichever kind it is', () => {
    const dir = tmp(), bdir = path.join(dir, 'backups');
    fs.mkdirSync(bdir);
    fs.writeFileSync(path.join(bdir, 'backup-2026-12-01_0900.json'), JSON.stringify({ xp: 11 }));
    BackupFile.writeBackupFile(path.join(bdir, 'backup-2026-12-02_0900.zip'), { xp: 22 }, path.join(dir, 'attachments'));
    fs.writeFileSync(path.join(dir, 'data.json'), '{ broken');
    const s = new Store(path.join(dir, 'data.json'));
    expect(s.restoredFrom).toBe('backup-2026-12-02_0900.zip');
    expect(s.data.xp).toBe(22);
  });
});

suite('backup zip · Export and Import data', () => {
  const withDialogs = (saveTo, openFrom) => (ctx) => {
    ctx.dialog = { showSaveDialog: async () => ({ canceled: !saveTo, filePath: saveTo }), showOpenDialog: async () => ({ canceled: !openFrom, filePaths: [openFrom] }) };
  };
  test('export writes a zip without the pairing secret; import on another PC brings the PDFs back', async () => {
    const out = path.join(tmp(), 'export.zip');
    const a = rig(withDialogs(out, null));
    const n = await a.call('notes:add');
    const src = path.join(tmp(), 'slides.pdf');
    fs.writeFileSync(src, PDF('slides'));
    await a.call('notes:attachPaths', { id: n.id, paths: [src] });
    const att = a.store.data.notes[0].attachments[0];
    expect(!!att).toBe(true);
    const res = await a.call('data:exportFile');
    expect(res.ok).toBe(true);
    expect(res.pdfs).toBe(1);
    const b = BackupFile.readBackupFile(out);
    expect(b.data.ext.token).toBe('');
    b.close();

    const c = rig(withDialogs(null, out));
    const token = c.store.data.ext.token;
    const r = await c.call('data:importFile');
    expect(r.ok).toBe(true);
    expect(r.restored).toBe(1);
    expect(c.store.data.ext.token).toBe(token);
    const f = NoteFiles.attachmentPath(path.join(c.ctx.DATA_DIR, 'attachments'), n.id, att.id);
    expect(fs.readFileSync(f).equals(PDF('slides'))).toBe(true);
  });
  test('an older .json export still imports through the file picker', async () => {
    const f = path.join(tmp(), 'studynook-backup.json');
    fs.writeFileSync(f, JSON.stringify({ tasks: [{ id: 'old', text: 'Old task', kind: 'pomodoro', est: 2 }] }));
    const c = rig(withDialogs(null, f));
    expect((await c.call('data:importFile')).ok).toBe(true);
    expect(c.store.data.tasks[0].text).toBe('Old task');
  });
  test('a file that is not a backup is refused and changes nothing; cancel does nothing', async () => {
    const f = path.join(tmp(), 'junk.zip');
    fs.writeFileSync(f, 'PK\u0003\u0004 junk');
    const c = rig(withDialogs(null, f));
    c.store.mutate((d) => { d.xp = 7; });
    expect((await c.call('data:importFile')).ok).toBe(false);
    expect(c.store.data.xp).toBe(7);
    const d = rig(withDialogs(null, null));
    expect((await d.call('data:importFile')).canceled).toBe(true);
    expect((await d.call('data:exportFile')).canceled).toBe(true);
  });
  test('import from a file is refused during a session, before any dialog opens', async () => {
    let opened = false;
    const c = rig((ctx) => { ctx.dialog = { showOpenDialog: async () => { opened = true; return { canceled: true }; } }; });
    c.session.start({ mode: 'pomodoro' });
    const r = await c.call('data:importFile');
    expect(r.blocked).toBe(true);
    expect(opened).toBe(false);
    c.session.stop();
  });
});
