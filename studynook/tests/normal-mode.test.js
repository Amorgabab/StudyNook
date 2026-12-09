'use strict';
/* Normal mode is gentle; the hard locks belong to Iron only. A normal session can be closed and quit, gets
   no watchdog and leaves every list, switch and mode free. Iron keeps those locks, but the blocklist /
   allowlist choice stays free in every mode and Iron's locked controls are drawn locked, not as switches
   that move and spring back. */
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const { SessionEngine } = require('../app/main/session.js');

function engine(iron) {
  return new SessionEngine({ getSettings: () => ({ workMin: 25, shortMin: 5, longMin: 15, rounds: 4, iron, ironLockedUntil: 0 }), onState: () => {}, onPhaseEnd: () => {} });
}

suite('normal mode · session-wide locks are Iron only', () => {
  test('isIronSession covers the whole Iron session and nothing else', () => {
    const n = engine(false); n.start({ mode: 'free', freeMin: 5 });
    expect(n.isIronSession()).toBe(false); n.stop({});
    const i = engine(true); i.start({ mode: 'free', freeMin: 5 });
    expect(i.isIronSession()).toBe(true);
    i.pause();
    expect(i.isIronSession()).toBe(true);
    i.stop({});
    expect(i.isIronSession()).toBe(false);
  });
  test('the watchdog starts only for an Iron session', () => {
    expect(/function ensureWatchdog\(force\) \{\s*if \(process\.env\.NOOK_SMOKE \|\| !session \|\| !session\.isIronSession\(\)\) return;/.test(read('app/main/watch.js'))).toBe(true);
    const main = read('app/main/main.js');
    expect(/s\.active && s\.iron && Number\(s\.savedAt\)/.test(main)).toBe(true);
    expect(/const on = !!\(session && session\.isIronSession\(\)\);/.test(main)).toBe(true);
  });
  test('the window close and the tray only refuse during an Iron session', () => {
    const main = read('app/main/main.js');
    expect(/if \(session && session\.isIronSession\(\)\) \{\s*e\.preventDefault\(\);\s*broadcast\('close-blocked'/.test(main)).toBe(true);
    expect(/if \(session && session\.isActive\(\) && !quittingKeepsSession\) \{[^\n]*\n\s*e\.preventDefault\(\);\s*win\.hide\(\);/.test(main)).toBe(true);
    /* without the flag the window's close turned Quit into a hide and the app never quit */
    expect(/function quitKeepingSession\(\) \{\s*quittingKeepsSession = true;/.test(main)).toBe(true);
    /* Quit from the tray keeps a normal session (saved, continued at the next launch); Iron still refuses. */
    expect(/if \(session && session\.isIronSession\(\)\) \{ notify[\s\S]{0,80}return; \}\s*quitKeepingSession\(\);/.test(main)).toBe(true);
    const keep = main.slice(main.indexOf('function quitKeepingSession'), main.indexOf('function applyLoginItem'));
    expect(/session\._persist\(\)/.test(keep)).toBe(true);
    expect(/session\.stop\(/.test(keep)).toBe(false);
    expect(/tray\.stop'\), click: \(\) => \{[\s\S]{0,200}session\.isIronSession\(\)/.test(main)).toBe(true);
  });
});

suite('iron mode · controls that Iron holds are drawn locked', () => {
  const misc = read('app/ui/js/views-misc.js');
  const manage = read('app/ui/js/views-manage.js');
  test('the "When a blocked app opens" choice is disabled while Iron is on', () => {
    expect(/ironOn \? 'instant' : g\.action, \(v\) => setG\(\{ action: v \}\), \{ label: t\('set\.b\.action'\), disabled: ironOn/.test(misc)).toBe(true);
    expect(/disabled: !!opts\.disabled/.test(read('app/ui/js/util.js'))).toBe(true);
  });
  test('the allowlist preview opens only when allowlist mode was really chosen, and closes on blocklist', () => {
    expect(/if \(v !== 'allow'\) Views\.closeAllowPreview\(\);/.test(misc)).toBe(true);
    expect(/App\.guardModeWanted === 'allow'\) Views\.showAllowPreview\(\)/.test(misc)).toBe(true);
    expect(/Views\.closeAllowPreview = function/.test(manage)).toBe(true);
    expect(/\(App\.guardModeWanted \|\| App\.state\.data\.settings\.guardian\.mode\) !== 'allow'\) return;/.test(manage)).toBe(true);
  });
  test('the list mode is never frozen by the backend', () => {
    expect(/guardian\.mode = guardBefore\.mode/.test(read('app/main/ipc.js'))).toBe(false);
    expect(/out\.mode = cur\.mode/.test(read('app/shared/iron.js'))).toBe(false);
  });
});
