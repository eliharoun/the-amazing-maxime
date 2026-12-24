/* Maxime — Dribble to the Final! Game loop, physics, spawning, input and UI. */
(function () {
  'use strict';

  const { H, GROUND, ZONES } = Art;
  let W = Art.W; // view width in world units: 960 at 16:9, wider on wide phones, 720 in portrait
  let VIEW_TOP = 0; // world y at the top of the screen (negative in portrait: more sky)
  let VIEW_BOTTOM = H; // world y at the bottom of the screen
  let VIEW_SHIFT = 0; // portrait: camera looks further ahead, so Maxime sits further left
  let portrait = false;
  const TAU = Math.PI * 2;

  // ---------- tuning ----------
  const PXM = 40; // pixels per metre
  const PLAYER_X = 200; // Maxime's fixed screen x
  const GRAVITY = 2700;
  const JUMP_V = 940;
  const FLIP_V = 820;
  const JUMP_BUFFER = 0.13;
  const SPIN_TIME = 0.5;
  const KICK_TIME = 0.32;
  // Speed climbs for the whole run (keep in sync with api/_lib/rules.js minSeconds):
  // 340 -> 760 px/s over the first 2100 m, then on to 1150 px/s at 6000 m.
  const BASE_SPEED = 340;
  const SPEED_PER_M = 0.2;
  const SPEED_MID = 760;
  const SPEED_MID_M = 2100;
  const SPEED_PER_M2 = 0.1;
  const MAX_SPEED = 1150;
  const GOAL_EVERY = 250; // metres
  const KICK_DIST = 330; // px ahead of Maxime when he shoots
  const ZONE_LEN = 600; // metres per zone
  const ZONE_FADE = 80;
  const MAX_HEARTS = 3;
  const BOOT_TIME = 6;
  const BALL_R = 11;

  // grow: how much more (or less) common it gets as difficulty rises; vxMax: speed at max difficulty
  const OBSTACLES = {
    cone: { w: 34, minM: 0, weight: 3, grow: -0.55 },
    cones2: { w: 78, minM: 120, weight: 2, grow: 0 },
    hurdle: { w: 46, minM: 50, weight: 2.2, grow: -0.2 },
    bench: { w: 104, minM: 180, weight: 1.4, grow: 0.5 },
    defender: { w: 40, minM: 280, weight: 1.6, grow: 0.8 },
    slider: { w: 92, minM: 420, weight: 1.3, grow: 1.0, vx: 190, vxMax: 330, trigger: 640 },
    wall: { w: 74, minM: 650, weight: 1.1, grow: 1.3 },
    pigeon: { w: 40, minM: 850, weight: 0.9, grow: 0.9, vx: 110, vxMax: 210, trigger: 940, fly: true },
  };

  function speedAt(m) {
    if (m <= SPEED_MID_M) return BASE_SPEED + m * SPEED_PER_M;
    return Math.min(MAX_SPEED, SPEED_MID + (m - SPEED_MID_M) * SPEED_PER_M2);
  }
  // 0 -> 1 over the first 4500 m: gaps tighten, tricky obstacles take over, help gets rarer.
  const difficultyAt = (m) => Math.min(1, Math.max(0, m / 4500));

  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');
  const AUTOPLAY = params.has('autoplay');
  const TIME_SCALE = Math.max(0.1, Math.min(8, parseFloat(params.get('timescale')) || 1));
  const START_M = Math.max(0, parseFloat(params.get('start')) || 0);
  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const stage = $('stage');
  const ui = {
    hud: $('hud'),
    hearts: $('hearts'),
    stars: $('starCount'),
    starChip: document.querySelector('.chip-stars'),
    score: $('score'),
    dist: $('dist'),
    goalFill: $('goalFill'),
    goalBall: $('goalBall'),
    level: $('level'),
    boost: $('boost'),
    boostFill: $('boostFill'),
    banner: $('banner'),
    title: $('screenTitle'),
    pause: $('screenPause'),
    over: $('screenOver'),
    bestTitle: $('bestTitle'),
    oDist: $('oDist'),
    oStars: $('oStars'),
    oGoals: $('oGoals'),
    oScore: $('oScore'),
    oBest: $('oBest'),
    newBest: $('newBest'),
  };

  const rnd = Math.random;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => t * t * (3 - 2 * t);

  let best = 0;
  try { best = parseInt(localStorage.getItem('maxime.best'), 10) || 0; } catch (e) { /* ignore */ }

  // ---------- world ----------
  let state = 'title'; // title | playing | paused | over
  let world = null;
  let overShownAt = 0;

  function zoneAt(m) {
    const zi = Math.floor(m / ZONE_LEN);
    const local = m - zi * ZONE_LEN;
    const fade = local > ZONE_LEN - ZONE_FADE ? (local - (ZONE_LEN - ZONE_FADE)) / ZONE_FADE : 0;
    return { a: zi % 3, b: (zi + 1) % 3, t: smooth(fade), zi };
  }

  function newWorld(attract) {
    const startM = attract ? 0 : START_M;
    const dist = startM * PXM;
    const w = {
      attract,
      autoplay: attract || AUTOPLAY,
      t: 0,
      dist,
      speed: BASE_SPEED,
      speedMul: 1,
      player: {
        y: GROUND, vy: 0, grounded: true, airJumps: 0, buffer: 0,
        phase: 0, air: 0, spin: 0, spinT: 0, kickT: 0, cheerT: 0, hurtT: 0, ko: 0,
        blinkT: 2, blink: false, step: 0,
      },
      ball: { state: 'feet', x: dist + PLAYER_X + 25, y: GROUND - BALL_R, vx: 0, vy: 0, rot: 0, t: 0 },
      obstacles: [],
      items: [],
      particles: [],
      goals: [],
      nextSpawnX: dist + PLAYER_X + 950,
      nextGoalM: (Math.floor(startM / GOAL_EVERY) + 1) * GOAL_EVERY,
      prevGoalM: Math.floor(startM / GOAL_EVERY) * GOAL_EVERY,
      lastType: null,
      stars: 0,
      goalsScored: 0,
      punts: 0,
      hits: 0,
      hearts: MAX_HEARTS,
      invuln: 0,
      boot: 0,
      shake: 0,
      cheer: 0,
      over: false,
      overT: 0,
      lastBootM: startM,
      lastHeartM: startM,
      zoneI: Math.floor(startM / ZONE_LEN),
      lastHundred: Math.floor(startM / 100),
    };
    // a welcome line of stars
    for (let i = 0; i < 5; i++) addItem(w, 'star', dist + PLAYER_X + 380 + i * 46, GROUND - 38);
    return w;
  }

  function addItem(w, kind, x, y) {
    w.items.push({ kind, x, y, t: rnd() * 10, taken: false });
  }

  function addP(w, o) {
    if (w.particles.length > 420) return;
    const p = Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0.5, size: 4, color: '#fff', kind: 'dust', rot: 0, vr: 0, screen: false, drag: 0 }, o);
    p.max = p.life;
    w.particles.push(p);
  }

  function score(w) {
    return Math.floor(w.dist / PXM - (w.attract ? 0 : START_M)) + w.stars * 10 + w.goalsScored * 100 + w.punts * 25;
  }

  // ---------- obstacles ----------
  function boxes(o) {
    const x = o.x;
    switch (o.type) {
      case 'cone': return [{ x: x + 8, y: GROUND - 40, w: 18, h: 40 }];
      case 'cones2': return [{ x: x + 8, y: GROUND - 40, w: 18, h: 40 }, { x: x + 52, y: GROUND - 40, w: 18, h: 40 }];
      case 'hurdle': return [{ x: x + 2, y: GROUND - 62, w: 42, h: 62 }];
      case 'bench': return [{ x: x + 4, y: GROUND - 44, w: 96, h: 44 }];
      case 'defender': return [{ x: x + 8, y: GROUND - 82, w: 24, h: 82 }];
      case 'slider': return o.sliding ? [{ x: x + 4, y: GROUND - 30, w: 84, h: 30 }] : [{ x: x + 30, y: GROUND - 72, w: 28, h: 72 }];
      case 'wall': return [{ x: x + 6, y: GROUND - 86, w: 62, h: 86 }];
      case 'pigeon': return [{ x: x + 3, y: o.y - 12, w: 36, h: 23 }];
      default: return [];
    }
  }

  function playerBox(w) {
    const p = w.player;
    return { x: w.dist + PLAYER_X - 14, y: p.y - 76, w: 28, h: 72 };
  }

  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function goalX(m) {
    return m * PXM + PLAYER_X + KICK_DIST;
  }

  function pickType(m, w) {
    let total = 0;
    const pool = [];
    for (const k in OBSTACLES) {
      const d = OBSTACLES[k];
      if (d.minM > m) continue;
      if (k === 'pigeon' && w.lastType === 'pigeon') continue;
      // early on, keep it gentle: big/tricky obstacles ramp in
      const ramp = clamp((m - d.minM) / 300 + 0.35, 0.35, 1);
      const wt = d.weight * (d.minM === 0 ? 1 : ramp) * Math.max(0.2, 1 + d.grow * difficultyAt(m));
      pool.push([k, wt]);
      total += wt;
    }
    let r = rnd() * total;
    for (const [k, wt] of pool) {
      r -= wt;
      if (r <= 0) return k;
    }
    return 'cone';
  }

  function arcStars(w, cx, v) {
    const span = ((2 * JUMP_V) / GRAVITY) * v;
    for (let k = -2; k <= 2; k++) {
      const h = (JUMP_V * JUMP_V) / (2 * GRAVITY) * (1 - (k / 3) * (k / 3));
      addItem(w, 'star', cx + (k * span) / 6, GROUND - 40 - h * 0.9);
    }
  }

  function starRun(w, x, v, m) {
    const r = rnd();
    if (r < 0.4 || m < 60) {
      for (let i = 0; i < 6; i++) addItem(w, 'star', x + i * 46, GROUND - 38);
      return 6 * 46;
    }
    if (r < 0.75) {
      for (let i = 0; i < 8; i++) addItem(w, 'star', x + i * 44, GROUND - 60 - Math.sin((i / 7) * Math.PI) * 110);
      return 8 * 44;
    }
    // high stars: needs a flip (double jump)
    for (let i = 0; i < 4; i++) addItem(w, 'star', x + v * 0.35 + i * 40, GROUND - 250);
    return v * 0.35 + 4 * 40;
  }

  function spawnNext(w) {
    const x = w.nextSpawnX;
    const m = (x - PLAYER_X) / PXM;
    const v = speedAt(m);
    const dd = difficultyAt(m);

    // keep the run-up to each goal clear and shiny
    const gx = goalX(w.nextGoalM);
    if (x + 120 > gx - 900 && x < gx + 420) {
      for (let i = 0; i < 6; i++) addItem(w, 'star', gx - 840 + i * 52, GROUND - 40 - Math.sin((i / 5) * Math.PI) * 70);
      w.nextSpawnX = gx + 420 + v * 0.3;
      return;
    }

    if (!w.attract && m > 150 && m - w.lastBootM > 380 + 520 * dd && rnd() < 0.3) {
      addItem(w, 'boot', x + 40, GROUND - 120);
      w.lastBootM = m;
      w.nextSpawnX = x + 80 + v * 0.7;
      return;
    }
    if (!w.attract && w.hearts < MAX_HEARTS && m - w.lastHeartM > 220 + 480 * dd && rnd() < 0.3) {
      addItem(w, 'heart', x + 40, GROUND - 110);
      w.lastHeartM = m;
      w.nextSpawnX = x + 80 + v * 0.7;
      return;
    }
    if (m > 40 && rnd() < 0.12 * (1 - 0.6 * dd)) {
      const len = starRun(w, x, v, m);
      w.nextSpawnX = x + len + v * 0.55;
      return;
    }
    // rhythm runs: 3-4 obstacles exactly one jump apart
    if (m > 700 && rnd() < 0.08 + 0.22 * dd) {
      spawnRhythm(w, x, v, dd);
      return;
    }

    const type = pickType(m, w);
    const def = OBSTACLES[type];
    const o = makeObstacle(type, dd);
    let pad = 0;
    let lead = 0;
    if (type === 'pigeon') {
      lead = v * 0.35;
      o.baseY = o.y = GROUND - 132 - rnd() * 14;
    }
    if (def.trigger) {
      // spawn further out so it *meets* Maxime where a still obstacle would be
      pad = (o.vx * def.trigger) / (v + o.vx);
    }
    o.x = x + lead + pad;
    w.obstacles.push(o);
    w.lastType = type;

    if (type === 'pigeon') {
      for (let i = 0; i < 4; i++) addItem(w, 'star', x + lead - 70 + i * 44, GROUND - 36);
    } else if (rnd() < 0.55) {
      arcStars(w, x + def.w / 2, v);
    }

    // Tightest centre-to-centre time to the next obstacle: 1.05 s early on, 0.74 s at max
    // difficulty (one perfectly-timed jump takes 0.70 s). The random slack shrinks too.
    const rel = v + o.vx;
    const minT = lerp(1.05, 0.74, dd);
    const slack = rnd() * lerp(1.2, 0.22, dd);
    const gapT = Math.max(0.12, minT - def.w / (2 * rel)) + slack;
    w.nextSpawnX = x + lead + pad + def.w + gapT * rel;
  }

  function makeObstacle(type, dd) {
    const def = OBSTACLES[type];
    return {
      type, x: 0, y: 0, baseY: 0, seed: rnd() * 10,
      vx: def.vx ? lerp(def.vx, def.vxMax, dd) : 0,
      look: Art.rivalLooks[Math.floor(rnd() * Art.rivalLooks.length)],
      look2: Art.rivalLooks[Math.floor(rnd() * Art.rivalLooks.length)],
      moving: false, sliding: false, punted: false, dead: false,
      wob: 0, py: 0, pvx: 0, pvy: 0, rot: 0, vr: 0,
    };
  }

  function spawnRhythm(w, x, v, dd) {
    const n = 3 + (dd > 0.5 && rnd() < 0.5 ? 1 : 0);
    const T = lerp(1.0, 0.76, dd); // centre-to-centre seconds
    const pool = ['cone', 'hurdle', 'cone', 'cones2'];
    let cx = x + 40;
    for (let i = 0; i < n; i++) {
      const type = pool[Math.floor(rnd() * pool.length)];
      const o = makeObstacle(type, dd);
      o.x = cx - OBSTACLES[type].w / 2;
      w.obstacles.push(o);
      if (rnd() < 0.4) arcStars(w, cx, v);
      cx += T * v;
    }
    w.lastType = 'rhythm';
    w.nextSpawnX = cx - T * v + 40 + lerp(1.05, 0.74, dd) * v + rnd() * v * lerp(1.0, 0.25, dd);
  }

  function spawnAhead(w) {
    const gx = goalX(w.nextGoalM);
    if (gx < w.dist + VIEW_SHIFT + W + 300 && !w.goals.some((g) => g.m === w.nextGoalM)) {
      w.goals.push({ m: w.nextGoalM, x: gx, kicked: false, bulge: 0, bulgeT: 0 });
    }
    let guard = 0;
    while (w.nextSpawnX < w.dist + VIEW_SHIFT + W + 260 && guard++ < 20) spawnNext(w);
  }

  // ---------- player actions ----------
  function doJump(w) {
    const p = w.player;
    p.vy = -JUMP_V;
    p.grounded = false;
    const pw = w.dist + PLAYER_X;
    for (let i = 0; i < 6; i++) {
      addP(w, { x: pw - 6 + rnd() * 12, y: GROUND - 2, vx: -80 - rnd() * 120, vy: -20 - rnd() * 60, life: 0.4, size: 3 + rnd() * 3, color: '#F2F7DF' });
    }
    if (!w.attract) Sound.play('jump');
  }

  function doFlip(w) {
    const p = w.player;
    p.vy = -FLIP_V;
    p.airJumps = 1;
    p.spinT = SPIN_TIME;
    const pw = w.dist + PLAYER_X;
    addP(w, { kind: 'ring', x: pw, y: p.y - 40, vx: w.speed * w.speedMul, vy: p.vy * 0.5, life: 0.35, size: 46, color: '#FFFFFF' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      addP(w, { kind: 'spark', x: pw + Math.cos(a) * 20, y: p.y - 40 + Math.sin(a) * 20, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, life: 0.4, size: 7, color: '#FFE680', drag: 3 });
    }
    if (!w.attract) Sound.play('flip');
  }

  function onHit(w, o) {
    const p = w.player;
    if (w.attract) { o.dead = true; return; }
    if (w.boot > 0) { punt(w, o); return; }
    if (w.invuln > 0) return;
    o.dead = true;
    o.wob = 1;
    w.hits++;
    w.hearts--;
    w.invuln = 1.5;
    w.shake = REDUCED_MOTION ? 0 : 14;
    w.speedMul = 0.45;
    p.hurtT = 0.6;
    Sound.play('hit');
    const pw = w.dist + PLAYER_X;
    for (let i = 0; i < 10; i++) {
      const a = rnd() * TAU;
      addP(w, { kind: 'spark', x: pw + 14, y: p.y - 50, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260 - 80, g: 600, life: 0.6, size: 8, color: i % 2 ? '#FFD23F' : '#FFFFFF', drag: 2 });
    }
    refreshHearts(w);
    if (w.hearts <= 0) gameOver(w);
    else banner('Ouch!', 'ouch');
  }

  function punt(w, o) {
    o.punted = true;
    o.dead = true;
    o.pvx = 520 + rnd() * 200;
    o.pvy = -760 - rnd() * 200;
    o.vr = 8 + rnd() * 6;
    w.punts++;
    w.shake = REDUCED_MOTION ? 0 : 6;
    Sound.play('punt');
    const pw = w.dist + PLAYER_X;
    addP(w, { kind: 'text', text: '+25', x: pw + 30, y: w.player.y - 110, vy: -70, life: 0.9, size: 26, color: '#FFD23F' });
    for (let i = 0; i < 8; i++) {
      const a = rnd() * TAU;
      addP(w, { kind: 'spark', x: pw + 30, y: w.player.y - 30, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 0.5, size: 8, color: '#FFE680', drag: 3 });
    }
  }

  function scoreGoal(w, g) {
    w.goalsScored++;
    w.cheer = 1;
    w.player.cheerT = 1.3;
    g.bulge = 1;
    g.bulgeT = 0;
    for (let i = 0; i < 36; i++) {
      addP(w, {
        kind: 'confetti', x: g.x + 30 + rnd() * 30, y: GROUND - 80 - rnd() * 30,
        vx: (rnd() - 0.4) * 500, vy: -300 - rnd() * 420, g: 700, life: 1.6 + rnd(), size: 6 + rnd() * 4,
        color: CONFETTI[i % CONFETTI.length], rot: rnd() * TAU, vr: (rnd() - 0.5) * 16, drag: 1.2,
      });
    }
    addP(w, { kind: 'text', text: '+100', x: g.x + 40, y: GROUND - 150, vy: -60, life: 1.3, size: 36, color: '#FFD23F' });
    if (w.attract) return;
    for (let i = 0; i < 80; i++) {
      addP(w, {
        kind: 'confetti', screen: true, x: rnd() * W, y: VIEW_TOP - 20 - rnd() * 200,
        vx: (rnd() - 0.5) * 160, vy: 80 + rnd() * 200, g: 120, life: 2.6 + rnd(), size: 7 + rnd() * 5,
        color: CONFETTI[i % CONFETTI.length], rot: rnd() * TAU, vr: (rnd() - 0.5) * 12, drag: 0.4,
      });
    }
    banner('GOOOAL!', 'goal');
    Sound.play('goal');
  }

  const CONFETTI = ['#FFD23F', '#FF5A36', '#2EC4B6', '#FFFFFF', '#7B61FF', '#FF8FB1'];

  function gameOver(w) {
    w.over = true;
    w.overT = 0;
    w.player.buffer = 0;
    const b = w.ball;
    if (b.state === 'feet' || b.state === 'drop') {
      b.state = 'loose';
      b.vx = 280;
      b.vy = -260;
    }
    Sound.stopMusic(false);
    Sound.play('fulltime');
  }

  // ---------- autopilot (title screen demo / ?autoplay) ----------
  function autopilot(w) {
    const p = w.player;
    if (!p.grounded) return;
    const pw = w.dist + PLAYER_X;
    const v = w.speed * w.speedMul;
    let target = null;
    let nearest = Infinity;
    let pigeonNear = false;
    for (const o of w.obstacles) {
      if (o.dead || o.punted) continue;
      const def = OBSTACLES[o.type];
      const bs = boxes(o);
      let x0 = Infinity;
      let x1 = -Infinity;
      for (const b of bs) {
        x0 = Math.min(x0, b.x);
        x1 = Math.max(x1, b.x + b.w);
      }
      if (x1 < pw - 14) continue;
      const rel = v + (o.moving ? o.vx : 0);
      if (def.fly) {
        if (o.moving && (x0 - pw - 14) / rel < 0.8) pigeonNear = true;
        continue;
      }
      if (x0 < nearest) {
        nearest = x0;
        target = { c: (x0 + x1) / 2, rel };
      }
    }
    if (!target || pigeonNear) return;
    if ((target.c - pw) / target.rel <= 0.345) p.buffer = 0.03;
  }

  // ---------- update ----------
  function update(w, dt) {
    w.t += dt;
    const p = w.player;
    const b = w.ball;

    const m0 = w.dist / PXM;
    w.speed = speedAt(m0);
    if (w.over) w.speedMul = Math.max(0, w.speedMul - dt * 1.4);
    else w.speedMul = Math.min(1, w.speedMul + dt * 0.8);
    const v = w.speed * w.speedMul;
    w.dist += v * dt;
    const pw = w.dist + PLAYER_X;
    const m = w.dist / PXM;

    w.invuln = Math.max(0, w.invuln - dt);
    w.boot = Math.max(0, w.boot - dt);
    w.shake = Math.max(0, w.shake - dt * 45);
    w.cheer = Math.max(0, w.cheer - dt * 0.55);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.kickT = Math.max(0, p.kickT - dt);
    p.cheerT = Math.max(0, p.cheerT - dt);

    if (w.autoplay && !w.over) autopilot(w);

    // jump input (buffered)
    if (p.buffer > 0) {
      if (!w.over && p.grounded) {
        doJump(w);
        p.buffer = 0;
      } else if (!w.over && p.airJumps < 1) {
        doFlip(w);
        p.buffer = 0;
      } else {
        p.buffer = Math.max(0, p.buffer - dt);
      }
    }

    // vertical physics
    if (!p.grounded) {
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y >= GROUND) {
        const impact = p.vy;
        p.y = GROUND;
        p.vy = 0;
        p.grounded = true;
        p.airJumps = 0;
        p.spinT = 0;
        p.spin = 0;
        if (impact > 500) {
          for (let i = 0; i < 6; i++) {
            addP(w, { x: pw - 10 + rnd() * 20, y: GROUND - 2, vx: (rnd() - 0.5) * 200, vy: -20 - rnd() * 50, life: 0.35, size: 3 + rnd() * 3, color: '#F2F7DF' });
          }
          if (!w.attract) Sound.play('land');
        }
      }
    }
    p.air += ((p.grounded ? 0 : 1) - p.air) * Math.min(1, dt * 14);
    if (p.spinT > 0) {
      p.spinT = Math.max(0, p.spinT - dt);
      const k = 1 - p.spinT / SPIN_TIME;
      p.spin = (1 - Math.pow(1 - k, 3)) * TAU;
      if (p.spinT === 0) p.spin = 0;
    }

    // running animation
    if (w.over) {
      p.ko = Math.min(1, p.ko + dt * 3);
      w.overT += dt;
    } else {
      p.phase += dt * 16 * Math.sqrt(Math.max(0.15, v / BASE_SPEED));
      const step = Math.floor(p.phase / Math.PI);
      if (step !== p.step) {
        p.step = step;
        if (p.grounded && rnd() < 0.7) {
          addP(w, { x: pw - 6, y: GROUND - 2, vx: -40 - rnd() * 50, vy: -15 - rnd() * 30, life: 0.3, size: 2.5 + rnd() * 2, color: '#EAF4D3' });
        }
      }
    }
    p.blinkT -= dt;
    p.blink = p.blinkT < 0;
    if (p.blinkT < -0.12) p.blinkT = 2 + rnd() * 3;

    // ---- ball ----
    updateBall(w, dt, pw, v);

    // ---- spawning ----
    if (!w.over) spawnAhead(w);

    // ---- goals ----
    for (const g of w.goals) {
      if (g.bulge > 0) {
        g.bulgeT += dt;
        g.bulge = Math.max(0, Math.exp(-g.bulgeT * 2.5) * Math.cos(g.bulgeT * 14));
        if (g.bulgeT > 2) g.bulge = 0;
      }
      if (!g.kicked && !w.over && g.x - pw <= KICK_DIST) {
        g.kicked = true;
        w.prevGoalM = w.nextGoalM;
        w.nextGoalM += GOAL_EVERY;
        if (b.state === 'feet') {
          p.kickT = KICK_TIME;
          b.state = 'kicked';
          b.t = 0;
          b.dur = 0.55;
          b.sx = b.x;
          b.sy = b.y;
          b.tx = g.x + 38;
          b.ty = GROUND - 60;
          b.arc = 80;
          b.goal = g;
          if (!w.attract) Sound.play('kick');
        }
      }
    }
    w.goals = w.goals.filter((g) => g.x + 120 > w.dist);

    // ---- obstacles ----
    const pb = playerBox(w);
    for (const o of w.obstacles) {
      const def = OBSTACLES[o.type];
      if (o.punted) {
        o.x += o.pvx * dt;
        o.py += o.pvy * dt;
        o.pvy += GRAVITY * 0.8 * dt;
        o.rot += o.vr * dt;
        continue;
      }
      if (def.trigger && !o.moving && o.x - pw <= def.trigger) {
        o.moving = true;
        if (o.type === 'slider') o.sliding = true;
      }
      if (o.moving) {
        o.x -= o.vx * dt;
        if (o.sliding && rnd() < dt * 30) {
          addP(w, { x: o.x + 30 + rnd() * 40, y: GROUND - 4, vx: 60 + rnd() * 60, vy: -30 - rnd() * 50, life: 0.45, size: 4 + rnd() * 4, color: '#D9E8BF' });
        }
      }
      if (o.type === 'pigeon') o.y = o.baseY + Math.sin(w.t * 4 + o.seed) * 6;
      if (o.wob > 0) o.wob = Math.max(0, o.wob - dt * 1.4);
      if (!o.dead && !w.over) {
        const bs = boxes(o);
        for (const bx of bs) {
          if (overlap(pb, bx)) {
            onHit(w, o);
            break;
          }
        }
      }
    }
    w.obstacles = w.obstacles.filter((o) => o.x + 160 > w.dist - 60 && o.py < 900);

    // ---- items ----
    const pcx = pw;
    for (const it of w.items) {
      if (it.taken) continue;
      it.t += dt;
      if (w.boot > 0 && it.kind === 'star' && !w.over) {
        const dx = pcx - it.x;
        const dy = p.y - 40 - it.y;
        const dd = Math.hypot(dx, dy);
        if (dd < 260 && dd > 1) {
          const sp = 900 * dt;
          it.x += (dx / dd) * Math.min(sp, dd);
          it.y += (dy / dd) * Math.min(sp, dd);
        }
      }
      if (!w.over && Math.abs(it.x - pcx) < 30 && it.y > p.y - 92 && it.y < p.y + 12) collect(w, it);
    }
    w.items = w.items.filter((it) => !it.taken && it.x > w.dist - 60);

    // ---- milestones & zones ----
    if (!w.attract && !w.over) {
      const hundred = Math.floor(m / 100);
      if (hundred > w.lastHundred) {
        w.lastHundred = hundred;
        addP(w, { kind: 'text', text: hundred * 100 + ' m!', x: pw, y: p.y - 120, vy: -50, life: 1.1, size: 24, color: '#FFFFFF' });
        Sound.play('milestone');
      }
      const zi = Math.floor(m / ZONE_LEN);
      if (zi !== w.zoneI) {
        w.zoneI = zi;
        banner(ZONES[zi % 3].name, 'zone');
      }
    }

    // golden boot sparkle trail
    if (w.boot > 0 && rnd() < dt * 40) {
      addP(w, { kind: 'spark', x: pw - 10 + rnd() * 20, y: p.y - 10 - rnd() * 80, vx: -120 - rnd() * 80, vy: (rnd() - 0.5) * 60, life: 0.5, size: 6, color: rnd() < 0.5 ? '#FFE680' : '#FFFFFF' });
    }

    // ---- particles ----
    for (const q of w.particles) {
      q.life -= dt;
      if (q.drag) {
        q.vx *= Math.max(0, 1 - q.drag * dt);
        q.vy *= Math.max(0, 1 - q.drag * dt);
      }
      q.vy += q.g * dt;
      if (q.kind === 'confetti') q.vx += Math.sin(w.t * 9 + q.rot) * 120 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += q.vr * dt;
    }
    w.particles = w.particles.filter((q) => q.life > 0);
  }

  function updateBall(w, dt, pw, v) {
    const p = w.player;
    const b = w.ball;
    switch (b.state) {
      case 'feet': {
        const half = p.phase * 0.5;
        const gx = pw + 25 + Math.sin(half) * 7;
        const gy = p.y - BALL_R - Math.abs(Math.sin(p.phase)) * 3;
        const ax = pw + 12;
        const ay = p.y - 12;
        let bx = lerp(gx, ax, p.air);
        let by = lerp(gy, ay, p.air);
        if (p.spin) {
          const cx = pw;
          const cy = p.y - 46;
          const dx = bx - cx;
          const dy = by - cy;
          const c = Math.cos(p.spin);
          const s = Math.sin(p.spin);
          bx = cx + dx * c - dy * s;
          by = cy + dx * s + dy * c;
        }
        b.x = bx;
        b.y = by;
        b.rot += ((v + (p.grounded ? 0 : 300)) * dt) / BALL_R;
        break;
      }
      case 'kicked': {
        b.t += dt;
        const k = Math.min(1, b.t / b.dur);
        b.x = lerp(b.sx, b.tx, k);
        b.y = lerp(b.sy, b.ty, k) - Math.sin(k * Math.PI) * b.arc;
        b.rot += dt * 26;
        if (k >= 1) {
          b.state = 'net';
          b.t = 0;
          b.vy = 0;
          scoreGoal(w, b.goal);
        }
        break;
      }
      case 'net': {
        b.t += dt;
        b.vy += GRAVITY * 0.6 * dt;
        b.y = Math.min(GROUND - BALL_R, b.y + b.vy * dt);
        b.rot += dt * 4;
        if (b.t > 0.9) {
          b.state = 'drop';
          b.x = pw + 25;
          b.y = -40;
          b.vy = 0;
        }
        break;
      }
      case 'drop': {
        b.x = pw + 25;
        b.vy += GRAVITY * dt;
        b.y += b.vy * dt;
        b.rot += dt * 8;
        if (b.y >= GROUND - BALL_R) {
          b.y = GROUND - BALL_R;
          if (b.vy > 260) {
            b.vy = -b.vy * 0.45;
            addP(w, { x: b.x, y: GROUND - 2, vx: -60, vy: -30, life: 0.3, size: 4, color: '#F2F7DF' });
          } else {
            b.vy = 0;
            if (p.grounded) b.state = 'feet';
          }
        }
        break;
      }
      case 'loose': {
        b.vx *= Math.max(0, 1 - dt * 1.1);
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y >= GROUND - BALL_R) {
          b.y = GROUND - BALL_R;
          b.vy = b.vy > 200 ? -b.vy * 0.4 : 0;
        }
        b.rot += (b.vx * dt) / BALL_R;
        break;
      }
      default:
        break;
    }
  }

  function collect(w, it) {
    it.taken = true;
    const p = w.player;
    if (it.kind === 'star') {
      w.stars++;
      for (let i = 0; i < 5; i++) {
        const a = rnd() * TAU;
        addP(w, { kind: 'spark', x: it.x, y: it.y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, life: 0.35, size: 6, color: '#FFE680', drag: 4 });
      }
      if (!w.attract) {
        Sound.play('star');
        bump(ui.starChip);
      }
    } else if (it.kind === 'heart') {
      w.hearts = Math.min(MAX_HEARTS, w.hearts + 1);
      addP(w, { kind: 'text', text: '+1 ♥', x: it.x, y: it.y - 20, vy: -60, life: 1, size: 26, color: '#FF6B7A' });
      Sound.play('heart');
      refreshHearts(w, true);
    } else if (it.kind === 'boot') {
      w.boot = BOOT_TIME;
      addP(w, { kind: 'ring', x: it.x, y: it.y, life: 0.5, size: 90, color: '#FFD23F' });
      Sound.play('powerup');
      banner('Golden Boot!', 'kick');
    }
    if (p.hurtT > 0 && it.kind === 'heart') p.hurtT = 0;
  }

  // ---------- rendering ----------
  function render(w) {
    const sc = canvas.width / W;
    ctx.setTransform(sc, 0, 0, sc, 0, -VIEW_TOP * sc);
    const camX = w.dist + VIEW_SHIFT;
    const PX = PLAYER_X - VIEW_SHIFT; // Maxime's x on screen
    const m = camX / PXM;
    const zm = zoneAt(m);
    const p = w.player;
    const b = w.ball;

    ctx.save();
    if (w.shake > 0) ctx.translate((rnd() - 0.5) * w.shake, (rnd() - 0.5) * w.shake);

    Art.drawBackground(ctx, camX, zm, w.t, w.cheer);

    // goals (back part), then any ball that's flying into / sitting in the net
    for (const g of w.goals) Art.drawGoalBack(ctx, g.x - camX, GROUND, g.bulge);
    const ballInNet = b.state === 'kicked' || b.state === 'net';
    if (ballInNet) drawBallAt(w, camX);
    for (const g of w.goals) Art.drawGoalFront(ctx, g.x - camX, GROUND);

    // items
    for (const it of w.items) {
      const sx = it.x - camX;
      if (sx < -40 || sx > W + 40) continue;
      const bob = Math.sin(it.t * 3) * 4;
      if (it.kind === 'star') Art.drawStar(ctx, sx, it.y + bob, 13, it.t);
      else if (it.kind === 'heart') Art.drawHeartPickup(ctx, sx, it.y + bob, it.t);
      else Art.drawBootPickup(ctx, sx, it.y + bob, it.t);
    }

    // obstacles
    for (const o of w.obstacles) drawObstacle(w, o, camX);

    // player shadow
    const lift = Math.min(1, (GROUND - p.y) / 260);
    ctx.fillStyle = 'rgba(30,27,51,' + (0.28 * (1 - lift * 0.6)).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(PX + 4, GROUND + 3, 24 * (1 - lift * 0.5), 5 * (1 - lift * 0.4), 0, 0, TAU);
    ctx.fill();
    if (!ballInNet && b.state !== 'drop') {
      const bl = Math.min(1, (GROUND - BALL_R - b.y) / 260);
      ctx.fillStyle = 'rgba(30,27,51,' + (0.22 * (1 - bl * 0.7)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(b.x - camX, GROUND + 2, 10 * (1 - bl * 0.5), 3, 0, 0, TAU);
      ctx.fill();
    }

    // golden boot aura
    if (w.boot > 0) {
      const flick = w.boot < 1.5 ? (Math.floor(w.t * 10) % 2 ? 0.35 : 1) : 1;
      const g = ctx.createRadialGradient(PX, p.y - 46, 10, PX, p.y - 46, 80);
      g.addColorStop(0, 'rgba(255,225,90,' + 0.55 * flick + ')');
      g.addColorStop(1, 'rgba(255,225,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(PX - 80, p.y - 126, 160, 160);
    }

    // Maxime
    ctx.save();
    if (w.invuln > 0 && !w.over && Math.floor(w.t * 14) % 2 === 0) ctx.globalAlpha = 0.4;
    const kick = p.kickT > 0 ? Math.sin(Math.PI * (1 - p.kickT / KICK_TIME)) : 0;
    const cheer = p.cheerT > 0 ? Math.min(1, p.cheerT / 0.25, (1.3 - p.cheerT) / 0.15) : 0;
    let expr = 'happy';
    if (p.ko > 0.3) expr = 'ko';
    else if (p.hurtT > 0) expr = 'ouch';
    else if (p.cheerT > 0 || w.boot > 0) expr = 'grin';
    Art.drawKid(ctx, PX, p.y, {
      pose: 'run', phase: p.phase, air: p.air, vy: p.vy, kick, cheer, ko: p.ko, spin: p.spin,
      facing: 1, t: w.t, blink: p.blink, expr, glow: w.boot > 0,
    }, Art.MAXIME);
    ctx.restore();

    if (!ballInNet) drawBallAt(w, camX);

    // world particles
    for (const q of w.particles) if (!q.screen) drawParticle(q, camX);

    Art.drawForeground(ctx, camX, ZONES[zm.a], ZONES[zm.b], zm.t, w.t);
    ctx.restore();

    Art.drawNightVignette(ctx, zm);
    if (w.boot > 0) {
      ctx.strokeStyle = 'rgba(255,210,63,' + (0.35 + Math.sin(w.t * 10) * 0.15).toFixed(3) + ')';
      ctx.lineWidth = 14;
      ctx.strokeRect(0, VIEW_TOP, W, VIEW_BOTTOM - VIEW_TOP);
    }
    for (const q of w.particles) if (q.screen) drawParticle(q, 0);

    if (DEBUG) drawDebug(w, camX);
  }

  function drawBallAt(w, camX) {
    const b = w.ball;
    Art.drawBall(ctx, b.x - camX, b.y, BALL_R, b.rot);
  }

  function drawObstacle(w, o, camX) {
    const def = OBSTACLES[o.type];
    const sx = o.x - camX;
    if (sx < -200 || sx > W + 60) return;
    ctx.save();
    if (o.punted) {
      const cx = sx + def.w / 2;
      const cy = GROUND - 30;
      ctx.translate(cx, cy + o.py);
      ctx.rotate(o.rot);
      ctx.translate(-cx, -cy);
    } else if (o.wob > 0) {
      const cx = sx + def.w / 2;
      ctx.translate(cx, GROUND);
      ctx.rotate(Math.sin(o.wob * 30) * 0.25 * o.wob);
      ctx.translate(-cx, -GROUND);
    }
    if (!o.punted && !def.fly) {
      ctx.fillStyle = 'rgba(30,27,51,.22)';
      ctx.beginPath();
      ctx.ellipse(sx + def.w / 2, GROUND + 3, def.w / 2 + 6, 5, 0, 0, TAU);
      ctx.fill();
    }
    const t = w.t + o.seed;
    switch (o.type) {
      case 'cone':
        Art.drawCone(ctx, sx, GROUND);
        break;
      case 'cones2':
        Art.drawCone(ctx, sx, GROUND);
        Art.drawCone(ctx, sx + 44, GROUND);
        break;
      case 'hurdle':
        Art.drawHurdle(ctx, sx, GROUND);
        break;
      case 'bench':
        Art.drawBench(ctx, sx, GROUND);
        break;
      case 'defender':
        Art.drawKid(ctx, sx + 20, GROUND, { pose: 'stand', facing: -1, t, expr: 'focus' }, o.look);
        break;
      case 'wall':
        Art.drawKid(ctx, sx + 54, GROUND, { pose: 'wall', facing: -1, t: t + 0.4 }, o.look2);
        Art.drawKid(ctx, sx + 20, GROUND, { pose: 'wall', facing: -1, t }, o.look);
        break;
      case 'slider':
        Art.drawKid(ctx, sx + 44, GROUND, { pose: o.sliding ? 'slide' : 'ready', facing: -1, t }, o.look);
        break;
      case 'pigeon':
        Art.drawPigeon(ctx, sx + 20, o.y, t);
        break;
      default:
        break;
    }
    ctx.restore();
  }

  function drawParticle(q, camX) {
    const l = Math.max(0, q.life / q.max);
    const x = q.x - camX;
    const y = q.y;
    switch (q.kind) {
      case 'dust':
        ctx.globalAlpha = l * 0.7;
        ctx.fillStyle = q.color;
        Art.circle(ctx, x, y, q.size * (1 + (1 - l) * 1.4));
        ctx.fill();
        break;
      case 'spark':
        ctx.globalAlpha = Math.min(1, l * 1.5);
        ctx.fillStyle = q.color;
        Art.starPath(ctx, x, y, q.size * (0.4 + l * 0.6), q.size * 0.18, 4, q.rot);
        ctx.fill();
        break;
      case 'confetti':
        ctx.globalAlpha = Math.min(1, l * 3);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(q.rot);
        ctx.scale(1, Math.cos(q.rot * 2.3));
        ctx.fillStyle = q.color;
        ctx.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
        ctx.restore();
        break;
      case 'ring':
        ctx.globalAlpha = l;
        ctx.strokeStyle = q.color;
        ctx.lineWidth = 4 * l + 1;
        Art.circle(ctx, x, y, q.size * (1.15 - l));
        ctx.stroke();
        break;
      case 'text':
        ctx.globalAlpha = Math.min(1, l * 2.5);
        ctx.font = q.size + 'px "Lilita One", "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 6;
        ctx.strokeStyle = Art.INK;
        ctx.strokeText(q.text, x, y);
        ctx.fillStyle = q.color;
        ctx.fillText(q.text, x, y);
        break;
      default:
        break;
    }
    ctx.globalAlpha = 1;
  }

  function drawDebug(w, camX) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#00FF66';
    const pb = playerBox(w);
    ctx.strokeRect(pb.x - camX, pb.y, pb.w, pb.h);
    ctx.strokeStyle = '#FF0044';
    for (const o of w.obstacles) for (const b of boxes(o)) ctx.strokeRect(b.x - camX, b.y, b.w, b.h);
    ctx.fillStyle = '#fff';
    ctx.font = '14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('m ' + (w.dist / PXM).toFixed(0) + '  v ' + (w.speed * w.speedMul).toFixed(0) + '  obs ' + w.obstacles.length + '  parts ' + w.particles.length + '  fps ' + fps.toFixed(0), 12, VIEW_BOTTOM - 12);
    ctx.restore();
  }

  // ---------- UI ----------
  const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.4 2.9 4.5 6.6 4.2c2.2-.2 3.9 1 5.4 2.9 1.5-1.9 3.2-3.1 5.4-2.9 3.7.3 5.7 4.2 4.2 7.5C19.5 16.4 12 21 12 21z"/></svg>';
  ui.hearts.innerHTML = HEART_SVG.repeat(MAX_HEARTS);
  const heartEls = Array.from(ui.hearts.querySelectorAll('svg'));
  let shownHearts = MAX_HEARTS;

  function refreshHearts(w, popNew) {
    heartEls.forEach((el, i) => {
      const lost = i >= w.hearts;
      el.classList.toggle('lost', lost);
      if (popNew && !lost && i >= shownHearts) {
        el.classList.remove('pop');
        void el.getBoundingClientRect();
        el.classList.add('pop');
      }
    });
    shownHearts = w.hearts;
  }

  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function banner(text, cls) {
    if (!world || world.attract) return;
    const el = ui.banner;
    el.className = 'banner ' + cls;
    el.textContent = '';
    Array.from(text).forEach((ch, i) => {
      const s = document.createElement('span');
      s.textContent = ch === ' ' ? ' ' : ch;
      s.style.setProperty('--i', i);
      el.appendChild(s);
    });
    void el.offsetWidth;
    el.classList.add('show');
  }

  const hudCache = {};
  function setText(el, key, val) {
    if (hudCache[key] !== val) {
      hudCache[key] = val;
      el.textContent = val;
    }
  }

  function updateHUD(w) {
    if (state !== 'playing' && state !== 'paused') return;
    setText(ui.score, 'score', String(score(w)));
    setText(ui.dist, 'dist', String(Math.floor(w.dist / PXM)));
    setText(ui.stars, 'stars', String(w.stars));
    const lvl = 'LV ' + (Math.floor(w.dist / PXM / GOAL_EVERY) + 1);
    if (hudCache.level !== lvl) {
      if (hudCache.level) bump(ui.level);
      setText(ui.level, 'level', lvl);
    }
    const m = w.dist / PXM;
    const frac = clamp((m - w.prevGoalM) / (w.nextGoalM - w.prevGoalM), 0, 1);
    const pct = (frac * 100).toFixed(1) + '%';
    if (hudCache.goal !== pct) {
      hudCache.goal = pct;
      ui.goalFill.style.width = pct;
      ui.goalBall.style.left = pct;
      ui.goalBall.style.transform = 'rotate(' + Math.round(frac * 720) + 'deg)';
    }
    const boosting = w.boot > 0;
    if (hudCache.boost !== boosting) {
      hudCache.boost = boosting;
      ui.boost.hidden = !boosting;
    }
    if (boosting) ui.boostFill.style.width = ((w.boot / BOOT_TIME) * 100).toFixed(1) + '%';
  }

  function show(el, on) {
    el.hidden = !on;
  }

  function startGame() {
    Sound.init();
    world = newWorld(false);
    state = 'playing';
    for (const k in hudCache) delete hudCache[k];
    shownHearts = MAX_HEARTS;
    refreshHearts(world);
    show(ui.hud, true);
    show(ui.title, false);
    show(ui.over, false);
    show(ui.pause, false);
    ui.boost.hidden = true;
    Sound.stopMusic(true);
    Sound.startMusic();
    Sound.play('kickoff');
    banner('Kick off!', 'kick');
    world.runPromise = Online.startRun();
    pending = null;
    lb.nameForm.hidden = true;
    lb.rankLine.hidden = true;
  }

  function showGameOver(w) {
    state = 'over';
    overShownAt = performance.now();
    const s = score(w);
    const isBest = s > best;
    if (isBest) {
      best = s;
      try { localStorage.setItem('maxime.best', String(best)); } catch (e) { /* ignore */ }
    }
    ui.oDist.textContent = String(Math.floor(w.dist / PXM));
    ui.oStars.textContent = String(w.stars);
    ui.oGoals.textContent = String(w.goalsScored);
    ui.oScore.textContent = String(s);
    ui.oBest.textContent = String(best);
    ui.bestTitle.textContent = String(best);
    ui.newBest.hidden = !isBest;
    ui.boost.hidden = true;
    show(ui.over, true);

    const rec = { at: Date.now(), score: s, distance: Math.floor(w.dist / PXM), stars: w.stars, goals: w.goalsScored, punts: w.punts };
    Online.addRun(rec);
    const token = ++overToken;
    lb.nameForm.hidden = true;
    lb.rankLine.hidden = true;
    pending = null;
    if (Online.canSubmit && w.runPromise && rec.distance >= 5) {
      const name = Online.getName();
      if (name) {
        submitRun(token, w.runPromise, rec, name);
      } else {
        pending = { token, runPromise: w.runPromise, rec };
        showNameForm(lb.nameForm, lb.nameInput, lb.nameMsg);
      }
    }
  }

  function pauseGame() {
    if (state !== 'playing' || world.over) return;
    state = 'paused';
    show(ui.pause, true);
    Sound.stopMusic(false);
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    show(ui.pause, false);
    Sound.init();
    Sound.startMusic();
  }

  function togglePause() {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  }

  function toggleMute() {
    Sound.init();
    const m = Sound.toggleMute();
    stage.classList.toggle('muted', m);
  }

  function press() {
    if (boardOpen) return;
    if (state === 'title') {
      startGame();
    } else if (state === 'over') {
      if (performance.now() - overShownAt > 600) startGame();
    } else if (state === 'paused') {
      resumeGame();
    } else if (state === 'playing' && !world.over) {
      world.player.buffer = JUMP_BUFFER;
    }
  }


  // ---------- leaderboard ----------
  const lb = {
    board: $('screenBoard'),
    list: $('boardList'),
    note: $('boardNote'),
    tabs: Array.from(document.querySelectorAll('.tab')),
    nameForm: $('nameForm'),
    nameInput: $('nameInput'),
    nameMsg: $('nameMsg'),
    rankLine: $('rankLine'),
    renameForm: $('renameForm'),
    renameInput: $('renameInput'),
    renameMsg: $('renameMsg'),
    playingAs: $('playingAs'),
    rename: $('btnRename'),
  };
  const NAME_HINT = 'Use a nickname, not your full real name.';
  let boardOpen = false;
  let boardReq = 0;
  let overToken = 0;
  let pending = null; // finished run waiting for a nickname

  function setRank(text, muted) {
    lb.rankLine.textContent = text;
    lb.rankLine.classList.toggle('muted', !!muted);
    lb.rankLine.hidden = false;
  }

  function showNameForm(form, input, msg, error) {
    form.hidden = false;
    input.value = Online.getName();
    msg.textContent = error || NAME_HINT;
    msg.classList.toggle('err', !!error);
  }

  function saveName(input, msg) {
    const err = Online.checkName(input.value);
    if (err) {
      msg.textContent = err;
      msg.classList.add('err');
      return null;
    }
    const name = Online.cleanName(input.value);
    Online.setName(name);
    input.blur();
    return name;
  }

  async function submitRun(token, runPromise, rec, name) {
    const current = () => token === overToken && state === 'over';
    setRank('Saving your score…', true);
    const runId = await runPromise;
    if (!runId) {
      if (current()) setRank('The leaderboard is offline right now.', true);
      return;
    }
    const r = await Online.submit(runId, name, rec);
    if (r.ok) {
      Online.markSaved(rec.at, r.data.id);
      if (current()) {
        const wk = r.data.rank.week;
        const all = r.data.rank.all;
        setRank((wk <= 3 ? ['🥇', '🥈', '🥉'][wk - 1] + ' ' : '') + '#' + wk + ' this week · #' + all + ' all time' + (wk <= 10 ? '!' : ''));
      }
    } else if (r.data.field === 'name') {
      // the run ticket is still unused, so let them fix the name and try again
      if (current()) {
        lb.rankLine.hidden = true;
        pending = { token, runPromise: Promise.resolve(runId), rec };
        showNameForm(lb.nameForm, lb.nameInput, lb.nameMsg, r.data.error);
      }
    } else if (current()) {
      setRank(r.data.error || 'Could not save your score.', true);
    }
  }

  function updatePlayingAs() {
    const name = Online.getName();
    const online = Online.available;
    lb.playingAs.hidden = !online;
    lb.rename.hidden = !online;
    lb.playingAs.textContent = name ? 'Playing as ' + name : 'No name yet';
    lb.rename.textContent = name ? 'Change name' : 'Set name';
  }

  function openBoard(tab) {
    if (boardOpen) return;
    boardOpen = true;
    show(lb.board, true);
    lb.renameForm.hidden = true;
    updatePlayingAs();
    selectTab(tab || (Online.available ? 'week' : 'mine'));
  }

  function closeBoard() {
    boardOpen = false;
    lb.renameInput.blur();
    show(lb.board, false);
  }

  function addRow(rank, name, scoreVal, meta, cls, noMedal) {
    const li = document.createElement('li');
    if (rank <= 3 && !noMedal) li.classList.add('top' + rank);
    if (cls) li.classList.add(cls);
    const cells = [['rk', String(rank)], ['nm', name], ['mt', meta], ['sc', Number(scoreVal).toLocaleString()]];
    for (const [c, text] of cells) {
      const span = document.createElement('span');
      span.className = c;
      span.textContent = text; // names are untrusted: text only, never HTML
      li.appendChild(span);
    }
    lb.list.appendChild(li);
  }

  function emptyRow(text) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = text;
    lb.list.appendChild(li);
  }

  function fmtWhen(at) {
    const d = new Date(at);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  async function selectTab(tab) {
    lb.tabs.forEach((t) => {
      const on = t.dataset.tab === tab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
    });
    const req = ++boardReq;
    lb.list.textContent = '';
    lb.note.textContent = '';
    if (tab === 'mine') {
      const runs = Online.runs();
      if (!runs.length) {
        emptyRow('Play a game to see your runs here.');
        return;
      }
      const top = Math.max(...runs.map((r) => r.score));
      runs.slice(0, 10).forEach((r, i) => {
        addRow(i + 1, fmtWhen(r.at), r.score, r.distance + ' m · ' + r.stars + ' ★ · ' + r.goals + ' ⚽', r.score === top ? 'best' : '', true);
      });
      lb.note.textContent = 'Saved on this device · your best: ' + top.toLocaleString();
      return;
    }
    if (!Online.available) {
      emptyRow('The online leaderboard works on the hosted version of the game.');
      return;
    }
    emptyRow('Loading…');
    const r = await Online.board(tab);
    if (req !== boardReq) return;
    lb.list.textContent = '';
    if (!r.ok) {
      emptyRow(r.data.error || 'Could not load the leaderboard.');
      return;
    }
    const entries = Array.isArray(r.data.entries) ? r.data.entries : [];
    if (!entries.length) emptyRow(tab === 'week' ? 'No scores yet this week. Be the first!' : 'No scores yet. Be the first!');
    const mine = Online.myIds();
    for (const e of entries) {
      addRow(e.rank, String(e.name), e.score, e.distance + ' m · ' + e.goals + ' ⚽', mine.has(e.id) ? 'me' : '');
    }
    const total = Number(r.data.total) || 0;
    lb.note.textContent = tab === 'week' ? total + ' runs this week · resets every Monday' : total + ' runs on the board';
  }

  // ---------- input ----------
  window.addEventListener('keydown', (e) => {
    const c = e.code;
    if (e.target && e.target.matches && e.target.matches('input, textarea')) {
      if (c === 'Escape') e.target.blur();
      return; // typing a name: don't jump/pause
    }
    if (boardOpen) {
      if (c === 'Escape' || c === 'KeyL') {
        e.preventDefault();
        closeBoard();
      } else if (c === 'Space' || c === 'ArrowUp') {
        e.preventDefault();
      }
      return;
    }
    if (c === 'KeyL' && (state === 'title' || state === 'over')) {
      openBoard();
      return;
    }
    if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) {
        Sound.init(); // re-wakes audio if the browser suspended it (tab switch, iOS interruption)
        press();
      }
    } else if (c === 'Enter' || c === 'NumpadEnter') {
      if (state !== 'playing') {
        e.preventDefault();
        if (!e.repeat) press();
      }
    } else if (c === 'KeyP' || c === 'Escape') {
      togglePause();
    } else if (c === 'KeyM') {
      toggleMute();
    }
  });

  // Taps/clicks anywhere (including the letterbox around the stage) count as Space.
  window.addEventListener('pointerdown', (e) => {
    if (boardOpen && e.target === lb.board) {
      closeBoard(); // tap the dimmed backdrop to close
      return;
    }
    if (e.target.closest('button, input, label, form, a, .no-tap')) return;
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    press();
  });
  // Browsers only unlock audio / fullscreen when a touch *ends*, so do that here.
  window.addEventListener('pointerup', (e) => {
    Sound.init();
    if (e.pointerType === 'touch') maybeFullscreen();
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  let triedFullscreen = false;
  function maybeFullscreen() {
    if (triedFullscreen || state !== 'playing') return;
    triedFullscreen = true;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req || document.fullscreenElement || document.webkitFullscreenElement) return;
    try {
      const p = req.call(el, { navigationUI: 'hide' });
      if (p && p.then) {
        p.catch(() => {});
      }
    } catch (err) { /* fullscreen not allowed here — fine */ }
  }


  document.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
  });
  const onBtn = (id, fn) => $(id).addEventListener('click', (e) => {
    e.preventDefault();
    e.currentTarget.blur();
    fn();
  });
  onBtn('btnPlay', () => { if (state === 'title') startGame(); });
  onBtn('btnAgain', () => { if (state === 'over' && performance.now() - overShownAt > 600) startGame(); });
  onBtn('btnResume', resumeGame);
  onBtn('btnPause', togglePause);
  onBtn('btnMute', toggleMute);
  onBtn('btnBoardTitle', () => openBoard());
  onBtn('btnBoardOver', () => openBoard());
  onBtn('btnBoardClose', closeBoard);
  onBtn('btnRename', () => {
    if (lb.renameForm.hidden) showNameForm(lb.renameForm, lb.renameInput, lb.renameMsg);
    else lb.renameForm.hidden = true;
  });
  lb.tabs.forEach((t) => t.addEventListener('click', (e) => {
    e.currentTarget.blur();
    selectTab(t.dataset.tab);
  }));
  lb.nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = saveName(lb.nameInput, lb.nameMsg);
    if (!name) return;
    lb.nameForm.hidden = true;
    if (pending) {
      const p = pending;
      pending = null;
      submitRun(p.token, p.runPromise, p.rec, name);
    }
  });
  lb.renameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!saveName(lb.renameInput, lb.renameMsg)) return;
    lb.renameForm.hidden = true;
    updatePlayingAs();
    lb.note.textContent = 'Saved! New runs will use this name.';
  });
  document.addEventListener('focusout', () => setTimeout(resize, 120));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGame();
  });
  window.addEventListener('blur', pauseGame);

  // ---------- sizing ----------
  // Landscape: the world band is 540 units tall; wide screens (most phones) see a wider slice
  // (up to 1280 units) instead of black bars.
  // Portrait: the screen is filled. The camera shows 720 units across, with extra sky above
  // and grass below, and Maxime sits further left so the look-ahead stays close to landscape.
  const MIN_W = 960;
  const MAX_W = 1280;
  const PORTRAIT_W = 720;
  const PORTRAIT_PLAYER_X = 100;
  const PORTRAIT_GROUND = 0.62; // ground line at 62% of the screen height
  function resize() {
    const ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') return; // on-screen keyboard is open: keep the layout still
    const vv = window.visualViewport;
    const vw = Math.max(1, vv ? vv.width : window.innerWidth);
    const vh = Math.max(1, vv ? vv.height : window.innerHeight);
    const isPortrait = vw < vh;
    let viewW;
    let cssW;
    let cssH;
    if (isPortrait) {
      viewW = PORTRAIT_W;
      cssW = vw;
      cssH = vh;
      const viewH = (viewW * vh) / vw;
      VIEW_TOP = GROUND - PORTRAIT_GROUND * viewH;
      VIEW_BOTTOM = VIEW_TOP + viewH;
      VIEW_SHIFT = PLAYER_X - PORTRAIT_PLAYER_X;
      stage.style.setProperty('--u', (cssW / 46).toFixed(3) + 'px');
    } else {
      viewW = Math.round(clamp((H * vw) / vh, MIN_W, MAX_W));
      cssW = Math.min(vw, (vh * viewW) / H);
      cssH = (cssW * H) / viewW;
      VIEW_TOP = 0;
      VIEW_BOTTOM = H;
      VIEW_SHIFT = 0;
      stage.style.setProperty('--u', (cssH / 56.25).toFixed(3) + 'px');
    }
    stage.style.width = cssW + 'px';
    stage.style.height = cssH + 'px';
    stage.classList.toggle('framed', vw - cssW > 8 || vh - cssH > 8);
    stage.classList.toggle('portrait', isPortrait);
    if (isPortrait !== portrait) {
      portrait = isPortrait;
      if (state === 'playing') pauseGame(); // the view just changed under the player's thumb
    }
    W = viewW;
    Art.setView(viewW, VIEW_TOP, VIEW_BOTTOM);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(320, Math.round(cssW * dpr));
    const bh = Math.round((bw * (VIEW_BOTTOM - VIEW_TOP)) / W);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  // ---------- main loop ----------
  let last = performance.now();
  let fps = 60;
  function frame(now) {
    const raw = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (raw > 0) fps = lerp(fps, 1 / raw, 0.05);
    const dt = raw * TIME_SCALE;
    if (state !== 'paused' && dt > 0) {
      const steps = Math.ceil(dt / (1 / 120));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) update(world, h);
    }
    if (world.over && state === 'playing' && world.overT > 1.3) showGameOver(world);
    render(world);
    updateHUD(world);
    requestAnimationFrame(frame);
  }

  stage.classList.toggle('muted', Sound.muted);
  ui.bestTitle.textContent = String(best);
  world = newWorld(true);
  if (AUTOPLAY || START_M > 0) startGame();
  requestAnimationFrame(frame);

  if (params.has('test')) {
    window.__maxime = {
      get world() { return world; },
      get state() { return state; },
      press,
      boxes,
    };
  }
})();
