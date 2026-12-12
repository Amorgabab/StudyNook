/* StudyNook · motion.js — small animations the page rebuild would otherwise skip.
   1 list motion across rebuilds: renderView() calls Motion.before(view) and Motion.after(view); keyed rows
     (data-id, else their title text) that disappear collapse out, new rows fade in, rows that moved slide (FLIP),
     and a task that turns done gets a small sparkle
   2 modal close fade (a ghost copy of the closing modal fades out; the real one is already gone)
   3 sparkle burst (Motion.burst / Motion.burstAt): a focus round finished, a task checked off
   Everything is skipped under prefers-reduced-motion. */
(function () {
  'use strict';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Motion = {};

  /* ---------- 1 · list motion ---------- */
  const ROWS = '.task-card, .note-item, .item, .cat-item, .source-row, .chip, .badge-row > *';
  function keyOf(el) {
    if (el.dataset.id) return 'id:' + el.dataset.id;
    const label = el.querySelector('.item-title, .cat-name, .chip > span') || el;
    return (el.className.split(' ')[0] || el.tagName) + ':' + (label.textContent || '').trim().slice(0, 80);
  }
  function collect(root) {
    const map = new Map(), seen = {};
    root.querySelectorAll(ROWS).forEach((el) => {
      let k = keyOf(el); seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) k += '#' + seen[k];
      map.set(k, el);
    });
    return map;
  }
  let prev = null, prevView = null;
  Motion.before = function (root) {
    if (reduced() || !window.App) { prev = null; return; }
    const map = collect(root), info = new Map();
    const keys = [...map.keys()];
    keys.forEach((k, i) => {
      const el = map.get(k);
      info.set(k, { el, rect: el.getBoundingClientRect(), prevKey: keys[i - 1], nextKey: keys[i + 1], parent: el.parentElement,
        done: el.classList.contains('done') });
    });
    prev = { info, view: App.view };
  };
  Motion.after = function (root) {
    const p = prev; prev = null;
    const same = p && p.view === App.view && prevView === App.view;
    prevView = window.App ? App.view : null;
    if (!same || reduced() || document.querySelector('#view .page-enter')) return;
    const now = collect(root);
    // moved or new rows
    now.forEach((el, k) => {
      const old = p.info.get(k);
      if (!old) {
        if (p.info.size === 0 && now.size > 3) return;   // first fill of an empty page, not one new row
        el.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.97)' }, { opacity: 1, transform: 'none' }],
          { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
        return;
      }
      const r = el.getBoundingClientRect();
      const dx = old.rect.left - r.left, dy = old.rect.top - r.top;
      if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && Math.abs(dy) < 1500) {
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
          { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
      }
      if (!old.done && el.classList.contains('done')) {
        const c = el.querySelector('.check') || el;
        const cr = c.getBoundingClientRect();
        Motion.burst(cr.left + cr.width / 2, cr.top + cr.height / 2, 12);
      }
    });
    // rows that went away: put the old node back where it was and collapse it
    p.info.forEach((old, k) => {
      if (now.has(k)) return;
      const anchorPrev = old.prevKey && now.get(old.prevKey), anchorNext = old.nextKey && now.get(old.nextKey);
      const anchor = anchorPrev || anchorNext;
      if (!anchor) return;
      const ghost = old.el;
      ghost.setAttribute('inert', ''); ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('motion-leaving'); ghost.removeAttribute('data-id');
      ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      ghost.querySelectorAll('[data-draft]').forEach((n) => n.removeAttribute('data-draft'));
      if (anchorPrev) anchorPrev.after(ghost); else anchorNext.before(ghost);
      const cs = getComputedStyle(anchor.parentElement);
      const row = cs.display.includes('flex') && !cs.flexDirection.startsWith('column');
      const w = old.rect.width, h = old.rect.height;
      const from = row ? { width: w + 'px', opacity: 1, transform: 'scale(1)' } : { height: h + 'px', opacity: 1, transform: 'scale(1)' };
      const to = row
        ? { width: '0px', paddingInline: '0px', marginInline: '0px', borderWidth: '0px', opacity: 0, transform: 'scale(.8)' }
        : { height: '0px', paddingBlock: '0px', marginBlock: '0px', borderWidth: '0px', opacity: 0, transform: 'scale(.97)' };
      ghost.style.overflow = 'hidden'; ghost.style.boxSizing = 'border-box';
      if (row) ghost.style.flexShrink = '0';
      const a = ghost.animate([from, { ...from, opacity: 0, offset: .45 }, to], { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      a.onfinish = () => ghost.remove();
    });
  };

  /* ---------- 2 · modal close fade ---------- */
  Motion.modalOut = function (root) {
    if (reduced() || !root.classList.contains('open')) return;
    const g = root.cloneNode(true);
    g.removeAttribute('id'); g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    g.className = 'motion-modal-ghost'; g.setAttribute('inert', ''); g.setAttribute('aria-hidden', 'true');
    document.body.appendChild(g);
    const m = g.firstElementChild;
    if (m) m.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97) translateY(4px)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).onfinish = () => g.remove();
  };

  /* ---------- 3 · sparkle burst ---------- */
  Motion.burst = function (x, y, n = 22) {
    if (reduced()) return;
    const layer = document.createElement('div');
    layer.className = 'motion-burst'; layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    const colors = ['var(--accent)', 'var(--streak)', 'var(--heart)', 'var(--success)'];
    let left = n;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      const big = n > 14;
      const size = (big ? 5 : 4) + Math.random() * (big ? 5 : 3);
      s.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;background:${colors[i % colors.length]};` + (i % 3 === 0 ? 'border-radius:2px;' : '');
      layer.appendChild(s);
      const ang = (Math.PI * 2 * i) / n + Math.random() * .5;
      const dist = (big ? 70 : 34) + Math.random() * (big ? 70 : 26);
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
      s.animate([
        { transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(${Math.random() * 180}deg)`, opacity: 1, offset: .6 },
        { transform: `translate(calc(-50% + ${dx * 1.1}px), calc(-50% + ${dy * 1.1 + 24}px)) scale(.6)`, opacity: 0 }
      ], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }).onfinish = () => { if (--left === 0) layer.remove(); };
    }
  };
  Motion.burstAt = function (el, n) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    Motion.burst(r.left + r.width / 2, r.top + r.height / 2, n);
  };

  window.Motion = Motion;
})();
