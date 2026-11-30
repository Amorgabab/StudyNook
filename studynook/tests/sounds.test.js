'use strict';
/* The ambience recordings that ship with the installer, and where the app looks for them. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const IDS = ['rain', 'waves', 'fire', 'cafe'];

suite('sounds · bundled ambience', () => {
  test('each ambience has a real mp3 in assets/sounds', () => {
    for (const id of IDS) {
      const f = path.join(ROOT, 'assets', 'sounds', id + '.mp3');
      expect(fs.existsSync(f)).toBe(true);
      const b = fs.readFileSync(f);
      expect(b.length > 100000).toBe(true);
      // an MPEG audio file starts with an ID3 tag or an MPEG frame sync
      expect(b.slice(0, 3).toString() === 'ID3' || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)).toBe(true);
    }
  });
  test('together they stay small enough not to bloat the installer', () => {
    const total = IDS.map((id) => fs.statSync(path.join(ROOT, 'assets', 'sounds', id + '.mp3')).size).reduce((a, b) => a + b, 0);
    expect(total < 16 * 1024 * 1024).toBe(true);
  });
  test('electron-builder copies assets/sounds into the install folder', () => {
    const extra = JSON.parse(read('package.json')).build.extraResources;
    expect(extra.some((e) => e.from === 'assets/sounds' && e.to === 'sounds')).toBe(true);
  });
  test('the app reads the user’s files first, then the bundled ones', () => {
    const ipc = read('app/main/ipc.js');
    expect(/for \(const dir of \[SOUNDS_DIR, BUNDLED_SOUNDS_DIR\]\)/.test(ipc)).toBe(true);
    const main = read('app/main/main.js');
    expect(/BUNDLED_SOUNDS_DIR = app\.isPackaged \? path\.join\(process\.resourcesPath, 'sounds'\) : null/.test(main)).toBe(true);
  });
});

suite('sounds · UI one-shots', () => {
  const audio = read('app/ui/js/audio.js');
  const files = [...audio.matchAll(/file: '([a-z-]+)'/g)].map((m) => m[1]);
  test('every one-shot has a small WAV in app/ui/sfx', () => {
    expect(files.length >= 9).toBe(true);
    let total = 0;
    for (const f of files) {
      const p = path.join(ROOT, 'app', 'ui', 'sfx', f + '.wav');
      expect(fs.existsSync(p)).toBe(true);
      const b = fs.readFileSync(p);
      expect(b.slice(0, 4).toString() + b.slice(8, 12).toString()).toBe('RIFFWAVE');
      total += b.length;
    }
    expect(total < 1024 * 1024).toBe(true);
  });
  test('no file in app/ui/sfx is left unused', () => {
    for (const f of fs.readdirSync(path.join(ROOT, 'app', 'ui', 'sfx'))) expect(files.includes(f.replace(/\.wav$/, ''))).toBe(true);
  });
  test('the old synthesized purr, pop and bells are gone', () => {
    expect(/function (purr|pop|bell|tone)\b/.test(audio)).toBe(false);
  });
  test('the sound pack is credited', () => {
    expect(/Modern UI Vol\. 1/.test(fs.readFileSync(path.join(ROOT, '..', 'THIRD-PARTY-NOTICES.md'), 'utf8'))).toBe(true);
  });
});
