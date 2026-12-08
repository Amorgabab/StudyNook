'use strict';
/* ============================================================
   StudyNook · offline.js — no outbound network from the app's windows
   ------------------------------------------------------------
   StudyNook is local only. Its windows load file:// pages; every
   request to the network (http, https, ws, wss, ftp) is cancelled.
   Opening a study link the user clicked hands the URL to the
   default browser (shell.openExternal); StudyNook itself never
   connects anywhere.
   ============================================================ */
const NET = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'];

/** true when the URL would leave this computer through Chromium's network stack. */
function isNetwork(url) { return /^(?:https?|wss?|ftp):/i.test(String(url || '')); }

/** Chromium's own background traffic (component updates, field trials, dictionary downloads) never starts. */
const SWITCHES = ['disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'no-pings', 'disable-breakpad'];
function switches(app) {
  for (const s of SWITCHES) app.commandLine.appendSwitch(s);
  return SWITCHES;
}

function install(session, log) {
  if (!session || !session.webRequest) return false;
  // spellcheck would download Hunspell dictionaries from Google; StudyNook's windows never spellcheck
  if (typeof session.setSpellCheckerEnabled === 'function') session.setSpellCheckerEnabled(false);
  session.webRequest.onBeforeRequest({ urls: NET }, (details, done) => {
    if (log) { try { log('network-blocked', { url: String(details.url).slice(0, 200) }); } catch (e) { /* logging only */ } }
    done({ cancel: true });
  });
  return true;
}

module.exports = { install, switches, isNetwork, NET, SWITCHES };
