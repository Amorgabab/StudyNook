'use strict';
/* Mochi's sprite sheet: every stage and mood maps to its own cell, and the sheet ships with the UI. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ctx = { window: {}, document: {}, Number, Math, setTimeout };
vm.runInNewContext(read('app/ui/js/mochi.js'), ctx);
const Mochi = ctx.window.Mochi;

suite('mochi · sprite sheet', () => {
  test('stages are rows and moods are columns', () => {
    expect(Mochi.MOODS.join()).toBe('idle,focus,break,celebrate,sad');
    for (let stage = 0; stage < 6; stage++) {
      Mochi.MOODS.forEach((mood, col) => {
        const f = Mochi.frame(stage, mood);
        expect(f.row).toBe(stage);
        expect(f.col).toBe(col);
      });
    }
  });
  test('out-of-range values fall back to a real cell', () => {
    expect(Mochi.frame(9, 'idle').row).toBe(5);
    expect(Mochi.frame(-2, 'idle').row).toBe(0);
    expect(Mochi.frame(undefined, 'nope').col).toBe(0);
  });
  test('build() points the background at the right cell', () => {
    expect(/background-position:75% 80%/.test(Mochi.build(4, 'celebrate'))).toBe(true);
    expect(/background-position:0% 0%/.test(Mochi.build(0, 'idle'))).toBe(true);
  });
  test('the sheet is a 1000x1080 PNG (5 x 200 by 6 x 180) and the CSS uses it', () => {
    const b = fs.readFileSync(path.join(ROOT, 'app/ui/img/mochi-sheet.png'));
    expect(b.slice(1, 4).toString()).toBe('PNG');
    expect(b.readUInt32BE(16)).toBe(1000);
    expect(b.readUInt32BE(20)).toBe(1080);
    const css = read('app/ui/styles.css');
    expect(/\.mochi-sprite\s*\{[^}]*url\("img\/mochi-sheet\.png"\)[^}]*background-size:\s*500% 600%/.test(css)).toBe(true);
  });
  test('touching Mochi shows hearts and makes no sound', () => {
    const home = read('app/ui/js/views-home.js');
    expect(/Mochi\.hearts\(/.test(home)).toBe(true);
    expect(/purr/.test(home + read('app/ui/js/audio.js'))).toBe(false);
    expect(/!b\.classList\.contains\('mochi-box'\)/.test(read('app/ui/js/app.js'))).toBe(true);
  });
});
