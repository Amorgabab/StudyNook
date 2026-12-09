/* ============================================================
   StudyNook · uiprefs.js  (PURE LOGIC — shared by every window)
   ------------------------------------------------------------
   One answer to "which theme is on right now?", so the main
   window, the mini timer and the warning card can never disagree.
     system → follows Windows (systemDark from Electron nativeTheme)
     light / dark → fixed
     auto → dark from 19:00 to 07:00, light otherwise
   ============================================================ */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.NookPrefs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const THEMES = ['system', 'light', 'dark', 'auto'];
  const AUTO_DARK_FROM = 19;   // 19:00
  const AUTO_LIGHT_FROM = 7;   // 07:00
  const LANGS = ['en', 'ar', 'fr', 'es'];
  const RTL = ['ar'];

  function resolveTheme(setting, systemDark, hour) {
    if (setting === 'light' || setting === 'dark') return setting;
    if (setting === 'auto') {
      const h = Number(hour);
      return h >= AUTO_DARK_FROM || h < AUTO_LIGHT_FROM ? 'dark' : 'light';
    }
    return systemDark ? 'dark' : 'light';            // 'system' and anything unknown
  }

  function normLang(v) { return LANGS.includes(v) ? v : 'en'; }
  function dirFor(lang) { return RTL.includes(lang) ? 'rtl' : 'ltr'; }

  /** Apply theme + language to a document (browser windows only). */
  function applyToDocument(doc, settings, systemDark) {
    const s = settings || {};
    const el = doc.documentElement;
    el.dataset.theme = resolveTheme(s.theme, systemDark, new Date().getHours());
    const lang = normLang(s.language);
    el.lang = lang;
    el.dir = dirFor(lang);
  }

  const SUBJECT_COLORS = ['#4578bc','#528653','#ac6651','#9663ae','#45858b','#b18132','#af6080','#777582'];
  const standardSubjects = { math:0, mathematics:0, biology:1, science:1, history:2, chemistry:3, english:4, physics:5, art:6, other:7, 'computer science':4 };
  /* A chosen colour is saved by NAME (blue, green...), not by its hex value, so a later palette tweak keeps every
     choice. Older data holding the hex is read the same way (colorKey maps both). */
  const SUBJECT_COLOR_KEYS = ['blue','green','red','purple','teal','amber','pink','gray'];
  function colorKey(v) {
    if (SUBJECT_COLOR_KEYS.includes(v)) return v;
    const i = SUBJECT_COLORS.indexOf(typeof v === 'string' ? v.toLowerCase() : '');
    return i < 0 ? null : SUBJECT_COLOR_KEYS[i];
  }
  function subjectColor(name, colors) {
    const k = colors && Object.hasOwn(colors,name) ? colorKey(colors[name]) : null;
    if (k) return SUBJECT_COLORS[SUBJECT_COLOR_KEYS.indexOf(k)];
    const key = String(name).trim().toLowerCase();
    let hash = 0;
    for (const letter of key) hash = (hash * 31 + letter.codePointAt(0)) >>> 0;
    return SUBJECT_COLORS[Object.hasOwn(standardSubjects,key) ? standardSubjects[key] : hash % SUBJECT_COLORS.length];
  }
  return { SUBJECT_COLORS, SUBJECT_COLOR_KEYS, colorKey, subjectColor, THEMES, LANGS, AUTO_DARK_FROM, AUTO_LIGHT_FROM, resolveTheme, normLang, dirFor, applyToDocument };
});
