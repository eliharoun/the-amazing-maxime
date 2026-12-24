/* Maxime — synthesized sound effects and music (Web Audio, no files needed). */
(function () {
  'use strict';

  const STORE_KEY = 'maxime.muted';
  let ctx = null;
  let master, sfxBus, musicBus, noiseBuf;
  let muted = false;
  try { muted = localStorage.getItem(STORE_KEY) === '1'; } catch (e) { /* storage blocked */ }

  // ---- music state ----
  let musicPlaying = false;
  let schedTimer = null;
  let nextTime = 0;
  let step = 0;
  const BPM = 132;
  const STEP = 60 / BPM / 4; // 16th note

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  // Output levels. Tuned by measuring the real output so it is clearly audible on laptop and
  // phone speakers (which can't play deep bass) without clipping.
  const SFX_LEVEL = 1.5;
  const MUSIC_LEVEL = 0.65;

  function init() {
    if (ctx) {
      if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPhone/iPad: play even when the ring/silent switch is on silent (Safari 17+)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* unsupported */ }
    ctx = new AC();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // buses -> glue compressor -> limiter -> mute switch -> speakers
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.knee.value = 8;
    glue.ratio.value = 4;
    glue.attack.value = 0.004;
    glue.release.value = 0.2;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    glue.connect(limiter);
    limiter.connect(master);
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_LEVEL;
    sfxBus.connect(glue);
    musicBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL;
    musicBus.connect(glue);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function tone(o) {
    const t = o.t != null ? o.t : ctx.currentTime;
    const dur = o.dur || 0.15;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + (o.glide || dur));
    const vol = o.vol != null ? o.vol : 0.25;
    const atk = o.attack || 0.006;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(o.dest || sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return osc;
  }

  function noise(o) {
    const t = o.t != null ? o.t : ctx.currentTime;
    const dur = o.dur || 0.2;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.setValueAtTime(o.freq || 1000, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    const vol = o.vol != null ? o.vol : 0.2;
    const atk = o.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    if (o.hold) g.gain.setValueAtTime(vol, t + atk + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  function whistle(t, dur, vol) {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 2650;
    lfo.type = 'square';
    lfo.frequency.value = 38;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
    noise({ t, dur, freq: 2600, q: 6, vol: vol * 0.25 });
  }

  const SFX = {
    jump() {
      tone({ type: 'square', f0: 360, f1: 820, dur: 0.15, vol: 0.16 });
      tone({ type: 'triangle', f0: 260, f1: 560, dur: 0.13, vol: 0.3 });
    },
    flip() {
      const t = ctx.currentTime;
      tone({ type: 'square', f0: 520, f1: 1200, dur: 0.16, vol: 0.16, t });
      tone({ type: 'triangle', f0: 1046, dur: 0.14, vol: 0.3, t: t + 0.06 });
      noise({ t, dur: 0.2, freq: 3000, freqEnd: 6000, q: 0.8, vol: 0.12 });
    },
    land() {
      noise({ dur: 0.08, freq: 900, q: 0.8, vol: 0.14 });
    },
    star() {
      const t = ctx.currentTime;
      tone({ type: 'square', f0: midi(88), dur: 0.08, vol: 0.12, t });
      tone({ type: 'triangle', f0: midi(88), dur: 0.09, vol: 0.3, t });
      tone({ type: 'square', f0: midi(95), dur: 0.15, vol: 0.12, t: t + 0.06 });
      tone({ type: 'triangle', f0: midi(95), dur: 0.18, vol: 0.3, t: t + 0.06 });
    },
    hit() {
      const t = ctx.currentTime;
      tone({ type: 'sawtooth', f0: 380, f1: 140, dur: 0.3, vol: 0.34, t });
      tone({ type: 'square', f0: 200, f1: 100, dur: 0.2, vol: 0.14, t });
      noise({ t, dur: 0.25, freq: 1200, q: 0.6, vol: 0.55 });
    },
    punt() {
      const t = ctx.currentTime;
      tone({ type: 'square', f0: 300, f1: 120, dur: 0.14, vol: 0.18, t });
      noise({ t, dur: 0.12, freq: 1800, q: 1, vol: 0.35 });
      tone({ type: 'square', f0: 660, f1: 1320, dur: 0.15, vol: 0.14, t: t + 0.05 });
    },
    kick() {
      const t = ctx.currentTime;
      tone({ type: 'square', f0: 240, f1: 110, dur: 0.12, vol: 0.16, t });
      noise({ t, dur: 0.08, freq: 2500, q: 0.8, vol: 0.4 });
    },
    goal() {
      const t = ctx.currentTime;
      // crowd roar
      noise({ t, dur: 2.4, freq: 900, freqEnd: 1400, q: 0.5, vol: 0.3, attack: 0.25, hold: 1.0 });
      noise({ t, dur: 2.2, freq: 2400, q: 0.7, vol: 0.14, attack: 0.3, hold: 0.9 });
      // fanfare
      const notes = [72, 76, 79, 84, 79, 84];
      const lens = [0.12, 0.12, 0.12, 0.3, 0.12, 0.6];
      let tt = t + 0.05;
      notes.forEach((n, i) => {
        tone({ type: 'square', f0: midi(n), dur: lens[i] + 0.05, vol: 0.16, t: tt });
        tone({ type: 'triangle', f0: midi(n), dur: lens[i] + 0.05, vol: 0.28, t: tt });
        tt += lens[i];
      });
    },
    powerup() {
      const t = ctx.currentTime;
      [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => {
        tone({ type: 'square', f0: midi(n + 12), dur: 0.1, vol: 0.14, t: t + i * 0.055 });
        tone({ type: 'triangle', f0: midi(n + 12), dur: 0.12, vol: 0.26, t: t + i * 0.055 });
      });
    },
    heart() {
      const t = ctx.currentTime;
      [76, 80, 83, 88].forEach((n, i) => {
        tone({ type: 'triangle', f0: midi(n), dur: 0.16, vol: 0.3, t: t + i * 0.07 });
        tone({ type: 'square', f0: midi(n), dur: 0.12, vol: 0.1, t: t + i * 0.07 });
      });
    },
    kickoff() {
      whistle(ctx.currentTime + 0.02, 0.45, 0.12);
    },
    fulltime() {
      const t = ctx.currentTime;
      whistle(t, 0.22, 0.12);
      whistle(t + 0.32, 0.22, 0.12);
      whistle(t + 0.64, 0.8, 0.12);
    },
    milestone() {
      const t = ctx.currentTime;
      tone({ type: 'triangle', f0: midi(79), dur: 0.12, vol: 0.28, t });
      tone({ type: 'triangle', f0: midi(84), dur: 0.25, vol: 0.28, t: t + 0.1 });
    },
  };

  // ---- music: cheerful 4-bar loop (C – G – Am – F) ----
  const ROOTS = [48, 43, 45, 41];
  const CHORDS = [[60, 64, 67], [59, 62, 67], [57, 60, 64], [57, 60, 65]];
  const MELODY = [
    // bar 1 (C)
    72, null, 76, null, 79, null, null, 76, 79, null, 81, null, 79, null, 76, null,
    // bar 2 (G)
    74, null, 79, null, 83, null, null, 79, 81, null, 79, null, 74, null, 71, null,
    // bar 3 (Am)
    72, null, 76, null, 81, null, null, 76, 79, null, 76, null, 72, null, 69, null,
    // bar 4 (F)
    69, null, 72, null, 77, null, 76, null, 74, null, 72, null, 74, 76, 79, null,
  ];

  function scheduleStep(s, t) {
    const bar = Math.floor(s / 16) % 4;
    const i = s % 16;
    const root = ROOTS[bar];
    // drums
    if (i % 4 === 0) {
      tone({ type: 'sine', f0: 150, f1: 50, glide: 0.1, dur: 0.14, vol: 0.4, t, dest: musicBus });
      tone({ type: 'square', f0: 180, f1: 90, glide: 0.04, dur: 0.05, vol: 0.12, t, dest: musicBus });
      noise({ t, dur: 0.025, freq: 3500, q: 1, vol: 0.25, dest: musicBus });
    }
    if (i === 4 || i === 12) noise({ t, dur: 0.15, freq: 1800, q: 0.7, vol: 0.5, dest: musicBus });
    if (i % 2 === 1) noise({ t, dur: 0.04, freq: 8000, q: 1.2, vol: 0.16, filter: 'highpass', dest: musicBus });
    // bass
    const bassPattern = { 0: 0, 3: 12, 6: 0, 8: 0, 10: 7, 12: 12, 14: 7 };
    if (bassPattern[i] != null) {
      tone({ type: 'square', f0: midi(root + 12 + bassPattern[i]), dur: STEP * 1.5, vol: 0.13, t, dest: musicBus });
      tone({ type: 'triangle', f0: midi(root + bassPattern[i]), dur: STEP * 1.6, vol: 0.3, t, dest: musicBus });
    }
    // off-beat chord stabs
    if (i === 2 || i === 6 || i === 10 || i === 14) {
      CHORDS[bar].forEach((n) => tone({ type: 'square', f0: midi(n), dur: STEP * 0.9, vol: 0.06, t, dest: musicBus }));
    }
    // melody (after a one-loop intro)
    const loop = Math.floor(s / 64);
    const m = MELODY[s % 64];
    if (m != null && loop >= 1) {
      tone({ type: 'square', f0: midi(m), dur: STEP * 1.8, vol: 0.09, t, dest: musicBus });
      tone({ type: 'triangle', f0: midi(m), dur: STEP * 1.8, vol: 0.16, t, dest: musicBus });
    }
  }

  function scheduler() {
    if (!ctx) return;
    while (nextTime < ctx.currentTime + 0.12) {
      scheduleStep(step, nextTime);
      nextTime += STEP;
      step++;
    }
  }

  function startMusic() {
    if (!ctx || musicPlaying) return;
    musicPlaying = true;
    nextTime = ctx.currentTime + 0.08;
    schedTimer = setInterval(scheduler, 25);
  }

  function stopMusic(reset) {
    musicPlaying = false;
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = null;
    if (reset) step = 0;
  }

  function play(name) {
    if (!ctx || muted || !SFX[name]) return;
    try { SFX[name](); } catch (e) { /* ignore audio glitches */ }
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
  }

  window.Sound = {
    init,
    play,
    startMusic,
    stopMusic,
    setMuted,
    toggleMute() { setMuted(!muted); return muted; },
    get muted() { return muted; },
    get state() { return ctx ? ctx.state : 'none'; },
  };
})();
