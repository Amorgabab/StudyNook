/* ============================================================
   StudyNook · audio.js — ambience + UI sounds
   Ambience prefers REAL recordings: if the app folder contains
   assets/sounds/<name>.mp3 (rain / waves / fire / cafe) it loops
   them gaplessly through WebAudio. Otherwise it falls back to
   synthesized noise beds. One-shots (clicks, chimes) are short
   recordings in app/ui/sfx/.
   ============================================================ */
'use strict';
window.Audio2 = (function () {
  let ctx = null, master = null, ambBus = null, amb = null, volume = 0.6;
  let crackleTimer = null, ambToken = 0;

  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();   // ambience output
      master.gain.value = 0.6;
      master.connect(ctx.destination);
      ambBus = ctx.createGain();   // ambience only: the volume slider drives this
      ambBus.gain.value = volume;
      ambBus.connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  /** The ambience volume (Focus page slider). Chimes and clicks keep their own level. */
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (ambBus) ambBus.gain.setTargetAtTime(volume, ac().currentTime, 0.1);
  }

  function noiseBuffer(kind) {
    const c = ac();
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * white) / 1.02; d[i] = last * 3.5; }
      else if (kind === 'pink') { last = 0.95 * last + 0.05 * white; d[i] = last * 2.2 + white * 0.35; }
      else d[i] = white;
    }
    return buf;
  }
  function src(buf, loop = true) { const s = ac().createBufferSource(); s.buffer = buf; s.loop = loop; return s; }
  function filter(type, freq, q) { const f = ac().createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; return f; }
  function gain(v) { const g = ac().createGain(); g.gain.value = v; return g; }
  function lfo(freq, depth, target) {
    const o = ac().createOscillator(); o.frequency.value = freq;
    const g = gain(depth);
    o.connect(g); g.connect(target); o.start();
    return o;
  }

  function stopAmbience() {
    ambToken++;
    if (crackleTimer) { clearInterval(crackleTimer); crackleTimer = null; }
    if (amb) {
      try { amb.out.gain.setTargetAtTime(0, ac().currentTime, 0.4); } catch (e) {}
      const old = amb;
      setTimeout(() => { try { old.nodes.forEach((n) => n.stop && n.stop()); old.osc && old.osc.forEach((o) => o.stop()); } catch (e) {} }, 1200);
      amb = null;
    }
  }

  /* ---------- synthesized fallback beds ---------- */
  function synth(name, out, nodes, osc) {
    if (name === 'rain') {
      const s = src(noiseBuffer('white'));
      const hp = filter('highpass', 500), lp = filter('lowpass', 6500);
      const g = gain(0.32);
      s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(out);
      osc.push(lfo(0.13, 0.07, g.gain));
      s.start(); nodes.push(s);
      return true;
    }
    if (name === 'fire') {
      const s = src(noiseBuffer('brown'));
      const lp = filter('lowpass', 750);
      const g = gain(0.5);
      s.connect(lp); lp.connect(g); g.connect(out);
      s.start(); nodes.push(s);
      crackleTimer = setInterval(() => {
        if (!amb) return;
        const t = ac().currentTime;
        const burst = src(noiseBuffer('white'), false);
        const bp = filter('bandpass', 1500 + Math.random() * 1800, 2.5);
        const gg = gain(0.0); gg.gain.setValueAtTime(0.12 + Math.random() * 0.1, t); gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08 + Math.random() * 0.08);
        burst.connect(bp); bp.connect(gg); gg.connect(out);
        burst.start(t); burst.stop(t + 0.25);
      }, 260);
      return true;
    }
    if (name === 'waves') {
      const s = src(noiseBuffer('brown'));
      const lp = filter('lowpass', 900);
      const g = gain(0.18);
      s.connect(lp); lp.connect(g); g.connect(out);
      osc.push(lfo(0.07, 0.16, g.gain));
      osc.push(lfo(0.031, 0.1, g.gain));
      s.start(); nodes.push(s);
      return true;
    }
    if (name === 'cafe') {
      const s = src(noiseBuffer('pink'));
      const lp = filter('lowpass', 1100);
      const g = gain(0.3);
      s.connect(lp); lp.connect(g); g.connect(out);
      osc.push(lfo(0.21, 0.05, g.gain));
      s.start(); nodes.push(s);
      return true;
    }
    return false;
  }

  /* ---------- start: real file first, synth fallback ---------- */
  async function startAmbience(name) {
    stopAmbience();
    if (!name || name === 'off') return false;
    const my = ++ambToken;
    const nodes = [], osc = [];
    const out = gain(0);
    out.connect(ambBus);

    let started = false;
    try {
      const r = await nook.invoke('sound:get', { id: name });
      if (my !== ambToken) return false;
      if (r && r.ok && r.base64) {
        const bin = atob(r.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const audioBuf = await ac().decodeAudioData(bytes.buffer);
        if (my !== ambToken) return false;
        const s = ac().createBufferSource();
        s.buffer = audioBuf; s.loop = true;      // gapless loop
        const g = gain(0.9);
        s.connect(g); g.connect(out);
        s.start(); nodes.push(s);
        started = true;
      }
    } catch (e) { /* no file or decode error → synth */ }
    if (my !== ambToken) return false;
    if (!started) started = synth(name, out, nodes, osc);
    if (!started) return false;
    out.gain.setTargetAtTime(0.9, ac().currentTime, 1.2);
    amb = { name, out, nodes, osc };
    return true;
  }

  /* ---------- one-shot sounds ----------
     Short recordings from Modern UI Vol. 1 by Romain Raynal, trimmed and
     level-matched into app/ui/sfx/ (see THIRD-PARTY-NOTICES.md). Each one
     is preloaded once and cloned per play, so quick repeats can overlap. */
  const SFX = {
    click: { file: 'click', vol: 0.25, kind: 'ui' },          // any button
    add: { file: 'add', vol: 0.35, kind: 'ui' },              // a task is added
    done: { file: 'done', vol: 0.5, kind: 'ui' },             // a task is ticked off
    achievement: { file: 'achievement', vol: 0.55, kind: 'ui' },
    begin: { file: 'begin', vol: 0.55, kind: 'chimes' },      // a focus session starts
    focusDone: { file: 'focus-done', vol: 0.6, kind: 'chimes' },
    breakDone: { file: 'break-done', vol: 0.6, kind: 'chimes' },
    levelUp: { file: 'levelup', vol: 0.55, kind: 'chimes' },
    stageUp: { file: 'stageup', vol: 0.6, kind: 'chimes' },   // Mochi grows
  };
  const cache = {};
  function play(id) {
    const s = SFX[id];
    if (!s || !enabled[s.kind]) return;
    try {
      let base = cache[id];
      if (!base) { base = cache[id] = new window.Audio('sfx/' + s.file + '.wav'); base.preload = 'auto'; }
      const a = base.cloneNode();
      a.volume = s.vol;
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* no audio device: stay silent */ }
  }
  const click = () => play('click');
  const added = () => play('add');
  const done = () => play('done');
  const achievement = () => play('achievement');
  const begin = () => play('begin');
  const chime = () => play('focusDone');
  const chimeSoft = () => play('breakDone');
  const levelUp = () => play('levelUp');
  const stageUp = () => play('stageUp');

  const enabled = { ui: true, chimes: true };
  function setEnabled(u) { enabled.ui = !!u.ui; enabled.chimes = !!u.chimes; }

  return { startAmbience, stopAmbience, setVolume, click, added, done, achievement, begin, chime, chimeSoft, levelUp, stageUp, SFX, setEnabled, resume: ac };
})();
