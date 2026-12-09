/* ============================================================
   StudyNook · links.js — study-source URL helpers (pure, UMD)
   ============================================================ */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.NookLinks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** "" / junk → ''; "www.x.com/y" → "https://www.x.com/y"; keeps http(s) only */
  function normalize(u) {
    if (typeof u !== 'string') return '';
    let s = u.trim();
    if (!s || s.length > 8192 || /[\s\\]/.test(s) || [...s].some(c => c.charCodeAt(0) < 32)) return '';
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+\.\w+:\d+(?:[/?#]|$)/i.test(s)) return '';
      if (/^[/?#]/.test(s)) return '';
      s = 'https://' + s;
    }
    if (!s.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].includes('.')) return '';
    try {
      const x = new URL(s);
      if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
      if (x.username || x.password || !x.hostname.includes('.') || !x.hostname.split('.').every(part => /^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/i.test(part))) return '';
      return x.href;
    } catch (e) { return ''; }
  }
  /** A saved link from an older build (looser rules): drop a user name and a trailing dot instead of the link. */
  function repair(u) {
    const n = normalize(u);
    if (n || typeof u !== 'string') return n;
    try {
      const x = new URL(/^https?:\/\//i.test(u.trim()) ? u.trim() : 'https://' + u.trim());
      x.username = ''; x.password = '';
      if (x.hostname.endsWith('.')) x.hostname = x.hostname.slice(0, -1);
      return normalize(x.href);
    } catch (e) { return ''; }
  }
  function isHttpUrl(u) { return normalize(u) !== ''; }
  function short(u, n) {
    n = n || 34;
    const s = String(u || '').replace(/^https?:\/\//, '').replace(/^www\./, '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function needsGrant(d, url, rules) {
    const sites = { ...d.sites, enabled: true, when: 'always', study: rules.studyEntries(d.tasks) };
    const entry = rules.studyEntry(url);
    if (sites.study.includes(entry)) return false;
    const extended = { ...sites, study: sites.study.concat(entry) };
    const candidates = [url, 'https://' + entry, ...(sites.block || []).map(v => 'https://' + rules.normalizeEntry(v))];
    return candidates.some(u => rules.wouldBlock(sites,true,u) && !rules.wouldBlock(extended,true,u));
  }
  return { normalize, repair, isHttpUrl, short, needsGrant };
});
