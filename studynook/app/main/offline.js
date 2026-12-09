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
function isNetwork(url) { return /^(?:https?|wss?|ftp):/i.test(String(url || '')) || isRemoteFile(url); }

/** file://server/share/x: Chromium on Windows opens it over SMB, which is another computer too. */
function isRemoteFile(url) {
  if (!/^file:/i.test(String(url || ''))) return false;
  try { const h = new URL(String(url)).hostname; return !!h && h.toLowerCase() !== 'localhost'; } catch (e) { return true; }
}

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
  /* The browser process fetches Hunspell dictionaries itself (webRequest never sees it, and turning spellcheck
     off does not stop it on Linux): no languages, and a download address that goes nowhere off this PC. */
  try { if (typeof session.setSpellCheckerLanguages === 'function') session.setSpellCheckerLanguages([]); } catch (e) { /* macOS: OS checker */ }
  try { if (typeof session.setSpellCheckerDictionaryDownloadURL === 'function') session.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/'); } catch (e) { /* macOS */ }
  session.webRequest.onBeforeRequest({ urls: NET.concat(['file://*/*']) }, (details, done) => {
    if (/^file:/i.test(details.url) && !isRemoteFile(details.url)) return done({});   // the app's own pages
    if (log) { try { log('network-blocked', { url: String(details.url).slice(0, 200) }); } catch (e) { /* logging only */ } }
    done({ cancel: true });
  });
  return true;
}

module.exports = { install, switches, isNetwork, isRemoteFile, NET, SWITCHES };
