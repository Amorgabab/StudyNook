'use strict';
/* Mochi: the drawn companion, and the hearts that replace the touch sound. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ctx = { window: {}, document: {}, Number, Math, setTimeout };
vm.runInNewContext(read('app/ui/js/mochi.js'), ctx);
const Mochi = ctx.window.Mochi;

suite('mochi · drawing and hearts', () => {
  test('every stage and mood draws Mochi in a .mochi-svg box', () => {
    for (let stage = 0; stage < 6; stage++) {
      for (const mood of ['idle', 'focus', 'break', 'celebrate', 'sad']) expect(/^<(svg|span) class="mochi-svg/.test(Mochi.build(stage, mood))).toBe(true);
    }
  });
  test('every painted frame that build() names exists, for every stage and mood', () => {
    const missing = [];
    for (let stage = 0; stage < 6; stage++) {
      for (const mood of ['idle', 'focus', 'break', 'celebrate', 'sad']) {
        const html = Mochi.build(stage, mood);
        const files = [...html.matchAll(/src="(img\/mochi\/[^"]+)"/g)].map((m) => m[1]);
        for (const set of html.matchAll(/srcset="([^"]+)"/g)) files.push(...set[1].split(', ').map((x) => x.split(' ')[0]));
        for (const f of files) if (!fs.existsSync(path.join(ROOT, 'app/ui', f))) missing.push(f);
      }
    }
    expect(missing.join(', ')).toBe('');
  });
  test('painted Mochi is sharp: whole-pixel size and place, 1:1 copies for each display scale, no hover wave', () => {
    const html = Mochi.build(3, 'idle');
    expect(/m-blink/.test(html)).toBe(true);
    expect(/m-blink/.test(Mochi.build(3, 'sad'))).toBe(false);
    expect(/m-blink/.test(Mochi.build(0, 'idle'))).toBe(false);
    for (let stage = 0; stage < 6; stage++) {
      for (const m of Mochi.build(stage, 'idle').matchAll(/width="([^"]+)" height="([^"]+)" style="left:([^p]+)px;top:([^p]+)px"/g)) {
        expect(m.slice(1).every((v) => Number.isInteger(Number(v)))).toBe(true);
      }
    }
    expect(/ 1\.25x, .* 1\.5x, .* 2x/.test(html)).toBe(true);
    expect(/wave/.test(read('app/ui/js/mochi.js') + read('app/ui/styles.css'))).toBe(false);
    expect(fs.readdirSync(path.join(ROOT, 'app/ui/img/mochi')).some((f) => /wave/.test(f))).toBe(false);
  });
  test('the spin is a class added once, not a CSS rule tied to the celebrate mood', () => {
    expect(typeof Mochi.spin).toBe('function');
    const css = read('app/ui/styles.css');
    expect(/\.m-body\.m-spin\s*\{[^}]*mochi-spin/.test(css)).toBe(true);
    expect(/data-mood="celebrate"\]\s*\.m-body\s*\{[^}]*animation/.test(css)).toBe(false);
    expect(/Mochi\.spin\(\)/.test(read('app/ui/js/app.js'))).toBe(true);
  });
  test('Mochi exposes hearts() and the CSS animates them with the --heart token', () => {
    expect(typeof Mochi.hearts).toBe('function');
    const css = read('app/ui/styles.css');
    expect(/\.heart-pop\s*\{[^}]*color:\s*var\(--heart\)/.test(css)).toBe(true);
    expect((css.match(/--heart:/g) || []).length).toBe(2);   // light and dark
  });
  test('touching Mochi shows hearts and makes no sound', () => {
    const home = read('app/ui/js/views-home.js');
    expect(/Mochi\.hearts\(/.test(home)).toBe(true);
    expect(/purr/.test(home + read('app/ui/js/audio.js'))).toBe(false);
    expect(/Audio2\.click/.test(read('app/ui/js/app.js'))).toBe(false);   // no button clicks at all
  });
});
