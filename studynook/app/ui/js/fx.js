/* StudyNook · fx.js — EXPERIMENTAL visual effects (test build).
   1 cursor glow on cards (sets --mx/--my on the card under the pointer)
   2 list motion across rebuilds: renderView() calls Fx.before(view) and Fx.after(view); keyed rows that
     disappear collapse out, new rows grow in, rows that moved slide (FLIP)
   3 modal close fade (ghost copy of the closing modal)
   4 sparkle burst (focus round finished, task checked off)
   Everything is skipped under prefers-reduced-motion. */
(function () {
  'use strict';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Fx = {};

  /* ---------- 1 · cursor glow ---------- */
  let glowCard = null, glowEvt = null, glowRaf = 0;
  document.addEventListener('pointermove', (e) => {
    glowEvt = e;
    if (glowRaf) return;
    glowRaf = requestAnimationFrame(() => {
      glowRaf = 0;
      const el = glowEvt.target instanceof Element ? glowEvt.target.closest('.card, .task-card, .btn-primary') : null;
      if (glowCard && glowCard !== el) glowCard.classList.remove('fx-lit');
      glowCard = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (glowEvt.clientX - r.left) + 'px');
      el.style.setProperty('--my', (glowEvt.clientY - r.top) + 'px');
      el.classList.add('fx-lit');
    });
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (glowCard) glowCard.classList.remove('fx-lit'); glowCard = null; });

  /* ---------- 2 · list motion ---------- */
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
  Fx.before = function (root) {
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
  Fx.after = function (root) {
    ringGradient(root);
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
        Fx.burst(cr.left + cr.width / 2, cr.top + cr.height / 2, 12);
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
      ghost.classList.add('fx-leaving'); ghost.removeAttribute('data-id');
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

  // the timer ring's stroke gradient for the Glass and Clay styles (colours come from CSS --grad-a/b/c)
  function ringGradient(root) {
    const svg = root.querySelector('.ring-wrap svg');
    if (!svg || svg.querySelector('#fx-ring-grad')) return;
    const NS = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(NS, 'defs'), g = document.createElementNS(NS, 'linearGradient');
    g.id = 'fx-ring-grad'; g.setAttribute('x1', '0'); g.setAttribute('y1', '0'); g.setAttribute('x2', '1'); g.setAttribute('y2', '1');
    [['0', '--grad-a'], ['.55', '--grad-b'], ['1', '--grad-c']].forEach(([o, v]) => {
      const st = document.createElementNS(NS, 'stop'); st.setAttribute('offset', o); st.setAttribute('style', 'stop-color: var(' + v + ', var(--accent))'); g.appendChild(st);
    });
    defs.appendChild(g); svg.insertBefore(defs, svg.firstChild);
  }

  /* ---------- 3 · modal close fade ---------- */
  Fx.modalOut = function (root) {
    if (reduced() || !root.classList.contains('open')) return;
    const g = root.cloneNode(true);
    g.removeAttribute('id'); g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    g.className = 'fx-modal-ghost'; g.setAttribute('inert', ''); g.setAttribute('aria-hidden', 'true');
    document.body.appendChild(g);
    const m = g.firstElementChild;
    if (m) m.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97) translateY(4px)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).onfinish = () => g.remove();
  };

  /* ---------- 4 · sparkle burst ---------- */
  Fx.burst = function (x, y, n = 22) {
    if (reduced()) return;
    const layer = document.createElement('div');
    layer.className = 'fx-burst'; layer.setAttribute('aria-hidden', 'true');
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
  Fx.burstAt = function (el, n) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    Fx.burst(r.left + r.width / 2, r.top + r.height / 2, n);
  };

  /* ---------- 5 · style (material) — test build keeps it in this window's localStorage ---------- */
  Fx.STYLES = ['default', 'glass', 'clay'];
  Fx.getStyle = () => { const v = localStorage.getItem('nook.fx.style'); return Fx.STYLES.includes(v) ? v : 'default'; };
  Fx.setStyle = (v) => {
    if (!Fx.STYLES.includes(v)) v = 'default';
    localStorage.setItem('nook.fx.style', v);
    if (v === 'default') delete document.documentElement.dataset.style; else document.documentElement.dataset.style = v;
  };
  Fx.setStyle(Fx.getStyle());

  window.Fx = Fx;
})();
