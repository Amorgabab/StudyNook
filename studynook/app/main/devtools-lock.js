'use strict';
/* No DevTools in the installed app. Electron's default menu carries Ctrl+Shift+I / F12 (Toggle Developer
   Tools) and Ctrl+R (Reload) even on a frameless window; DevTools can rewrite the page, call any IPC channel
   and get around Iron. The installed app therefore:
     - replaces the default menu with one that keeps only editing and zoom shortcuts,
     - opens every window with `devTools: false`, so no shortcut or call can open them,
     - refuses to start with a debugging switch (remote debugging, Node inspector).
   A dev run (`npm start`, not packaged) keeps Electron's default menu and DevTools. */

/* Switches that let another program drive or inspect StudyNook. */
const DEBUG_SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'inspect-port', 'inspect-publish-uid'];

/** The menu the installed app uses: no View → Toggle Developer Tools, no Reload. Never shown (the windows are
    frameless); it exists for its keyboard shortcuts. */
function menuTemplate() {
  return [
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] }
  ];
}

/** The debugging switch StudyNook was started with, or '' when there is none. */
function debugSwitch(commandLine, argv) {
  for (const s of DEBUG_SWITCHES) if (commandLine && commandLine.hasSwitch(s)) return s;
  for (const a of argv || []) {
    const m = /^--([a-z-]+)/.exec(String(a));
    if (m && DEBUG_SWITCHES.includes(m[1])) return m[1];
  }
  return '';
}

/** Extra webPreferences for every window. */
function webPreferences(packaged) {
  return packaged ? { devTools: false } : {};
}

module.exports = { DEBUG_SWITCHES, menuTemplate, debugSwitch, webPreferences };
