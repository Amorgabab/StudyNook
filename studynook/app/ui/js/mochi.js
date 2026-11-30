/* ============================================================
   StudyNook · mochi.js — draws Mochi, your study pet, from the
   sprite sheet img/mochi-sheet.png (6 rows x 5 columns, each cell
   200x180 px on a transparent background).
   Rows (stage):   egg · hatchling · kitten · scarf cat · scholar · legend
   Columns (mood): idle · focus (reading) · break (sleeping) ·
                   celebrate (happy) · sad
   Touching Mochi sends up a few floating hearts (hearts()).
   ============================================================ */
'use strict';
window.Mochi = (function () {

  const ROWS = 6;
  const MOODS = ['idle', 'focus', 'break', 'celebrate', 'sad'];

  /** Sheet cell for a stage and mood: {row, col}. Unknown values fall back to the egg / idle. */
  function frame(stage, mood) {
    const s = Number(stage);
    const row = Number.isFinite(s) ? Math.max(0, Math.min(ROWS - 1, Math.floor(s))) : 0;
    const col = Math.max(0, MOODS.indexOf(mood));
    return { row, col };
  }

  /**
   * build(stage, mood) → markup string for one sprite frame.
   * background-size is 500% x 600%, so each step is 100/(n-1) percent.
   */
  function build(stage, mood) {
    const f = frame(stage, mood);
    const x = f.col * 25, y = f.row * 20;
    return `<span class="mochi-sprite m-body" aria-hidden="true" data-row="${f.row}" data-col="${f.col}" style="background-position:${x}% ${y}%"></span>`;
  }

  // A drawn heart (no emoji); it takes its colour from the --heart token.
  const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21s-8.5-5.3-10.6-10.4C-.3 6.4 2.4 2 6.6 2c2.4 0 4 1.3 5.4 3.2C13.4 3.3 15 2 17.4 2c4.2 0 6.9 4.4 5.2 8.6C20.5 15.7 12 21 12 21z"/></svg>';

  /**
   * hearts(x, y): a few hearts float up from a point on screen.
   * They live in an overlay on <body>, so the page redraw that follows a pet does not cut them short.
   */
  function hearts(x, y) {
    let layer = document.getElementById('heart-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'heart-layer';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }
    const count = 5;
    for (let i = 0; i < count; i++) {
      const h = document.createElement('span');
      h.className = 'heart-pop';
      h.innerHTML = HEART;
      const size = 14 + Math.round(Math.random() * 10);
      h.style.left = (x + (Math.random() - 0.5) * 56) + 'px';
      h.style.top = (y - 18 + (Math.random() - 0.5) * 20) + 'px';   // start a little above the touch so the face stays visible
      h.style.width = h.style.height = size + 'px';
      h.style.setProperty('--drift', Math.round((Math.random() - 0.5) * 40) + 'px');
      h.style.setProperty('--tilt', Math.round((Math.random() - 0.5) * 40) + 'deg');
      h.style.animationDelay = (i * 70) + 'ms';
      layer.appendChild(h);
      // a timer, not animationend: with reduced motion there is no animation to end
      setTimeout(() => h.remove(), 1400 + i * 70);
    }
  }

  return { build, frame, hearts, MOODS };
})();
