/* Maxime — all procedural artwork: characters, ball, obstacles, pickups, backgrounds. */
(function () {
  'use strict';

  const INK = '#1E1B33';
  const TAU = Math.PI * 2;
  let W = 960; // view width in world units; widened on wide (phone) screens
  const H = 540;
  const GROUND = 450;
  let VT = 0; // world y at the top of the screen (negative in portrait)
  let VB = H; // world y at the bottom of the screen
  // In portrait the sky is much taller: push sun/clouds down below the HUD.
  const skyShift = () => (VT < 0 ? VT + 330 : 0);

  // ---------- helpers ----------
  function hash(i, s) {
    let x = Math.imul(i | 0, 374761393) ^ Math.imul((s | 0) + 1, 668265263);
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }

  const rgbCache = new Map();
  function rgb(hex) {
    let v = rgbCache.get(hex);
    if (!v) {
      const n = parseInt(hex.slice(1), 16);
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      rgbCache.set(hex, v);
    }
    return v;
  }
  function mix(a, b, t) {
    const A = rgb(a);
    const B = rgb(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }
  function mixHex(a, b, t) {
    const A = rgb(a);
    const B = rgb(b);
    const c = (i) => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
    return '#' + c(0) + c(1) + c(2);
  }
  const shade = (hex, t) => mixHex(hex, INK, t);
  const tint = (hex, t) => mixHex(hex, '#FFFFFF', t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function circle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
  }

  // several circles filled as one shape (no connecting wedges)
  function blob(ctx, list) {
    ctx.beginPath();
    for (const c of list) {
      ctx.moveTo(c[0] + c[2], c[1]);
      ctx.arc(c[0], c[1], c[2], 0, TAU);
    }
    ctx.fill();
  }

  function inked(ctx, fill, lw) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = lw || 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // thick outlined poly-line (limbs, posts)
  function seg(ctx, pts, w, color) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.lineWidth = w + 4.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function starPath(ctx, x, y, R, r, n, rot) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (rot || -Math.PI / 2) + (i * Math.PI) / n;
      const rad = i % 2 === 0 ? R : r;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function polygon(ctx, x, y, r, n, rot) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i * TAU) / n;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function heartPath(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x, y - s * 0.1, x - s * 0.55, y - s * 0.25, x - s * 0.55, y + s * 0.1);
    ctx.bezierCurveTo(x - s * 0.55, y + s * 0.45, x - s * 0.1, y + s * 0.65, x, y + s * 0.9);
    ctx.bezierCurveTo(x + s * 0.1, y + s * 0.65, x + s * 0.55, y + s * 0.45, x + s * 0.55, y + s * 0.1);
    ctx.bezierCurveTo(x + s * 0.55, y - s * 0.25, x, y - s * 0.1, x, y + s * 0.35);
    ctx.closePath();
  }

  // ---------- characters ----------
  function makeLook(o) {
    o.skinD = shade(o.skin, 0.18);
    o.jerseyD = shade(o.jersey, 0.2);
    o.socksD = shade(o.socks, 0.2);
    o.bootsD = shade(o.boots, 0.2);
    o.stripesD = o.stripes ? shade(o.stripes, 0.2) : null;
    return o;
  }

  const MAXIME = makeLook({
    skin: '#F3C29B',
    hair: '#4A2C1D',
    hairStyle: 'spiky',
    jersey: '#FF5A36',
    stripes: null,
    trim: '#FFFFFF',
    shorts: '#24306B',
    shortsStripe: '#FFFFFF',
    socks: '#FF5A36',
    sockStripe: '#FFFFFF',
    boots: '#FFD23F',
    band: '#FFD23F',
    number: '10',
    brow: 'happy',
  });

  const RIVAL_SKINS = ['#F6D3B5', '#E8B48A', '#C98E62', '#8D5A3B', '#F1C6A6'];
  const RIVAL_HAIR = [['#1E1B33', 'buzz'], ['#E8C15A', 'spiky'], ['#B5532B', 'curly'], ['#3B2416', 'curly'], ['#2A1A12', 'spiky'], ['#6B3E26', 'buzz']];
  const rivalLooks = [];
  for (let i = 0; i < 12; i++) {
    const hair = RIVAL_HAIR[i % RIVAL_HAIR.length];
    rivalLooks.push(makeLook({
      skin: RIVAL_SKINS[(i * 3) % RIVAL_SKINS.length],
      hair: hair[0],
      hairStyle: hair[1],
      jersey: '#2EC4B6',
      stripes: '#178A80',
      trim: '#FFFFFF',
      shorts: '#F4F1EA',
      shortsStripe: '#2EC4B6',
      socks: '#2EC4B6',
      sockStripe: '#F4F1EA',
      boots: '#4A4570',
      band: null,
      number: String(2 + ((i * 5) % 8)),
      brow: 'focus',
    }));
  }

  function computePose(st) {
    const P = {
      legs: [{ th: 0, b: 0 }, { th: 0, b: 0 }],
      arms: [{ u: 0, f: 0 }, { u: 0, f: 0 }],
      lean: 0.12,
      bob: 0,
      hipDrop: 0,
      bodyRot: 0,
    };
    const kind = st.pose || 'run';
    const t = st.t || 0;

    if (kind === 'run') {
      const p = st.phase || 0;
      for (let i = 0; i < 2; i++) {
        const ph = p + i * Math.PI;
        P.legs[i].th = Math.sin(ph) * 0.85;
        P.legs[i].b = 0.25 + 1.3 * Math.max(0, Math.cos(ph));
        const pa = ph + Math.PI;
        P.arms[i].u = Math.sin(pa) * 0.95;
        P.arms[i].f = P.arms[i].u + 1.5;
      }
      P.bob = -Math.abs(Math.cos(p)) * 3.5;
      P.lean = 0.16;

      const a = st.air || 0;
      if (a > 0) {
        const fall = st.vy > 0 ? Math.min(1, st.vy / 700) : 0;
        const air = {
          legs: [{ th: 1.0, b: 1.75 }, { th: -0.35, b: 1.05 }],
          arms: [{ u: lerp(2.5, 1.75, fall), f: lerp(2.9, 1.7, fall) }, { u: lerp(-1.0, -1.75, fall), f: lerp(-0.4, -1.4, fall) }],
        };
        for (let i = 0; i < 2; i++) {
          P.legs[i].th = lerp(P.legs[i].th, air.legs[i].th, a);
          P.legs[i].b = lerp(P.legs[i].b, air.legs[i].b, a);
          P.arms[i].u = lerp(P.arms[i].u, air.arms[i].u, a);
          P.arms[i].f = lerp(P.arms[i].f, air.arms[i].f, a);
        }
        P.bob = lerp(P.bob, 0, a);
        P.lean = lerp(P.lean, 0.06, a);
      }

      const k = st.kick || 0;
      if (k > 0) {
        P.legs[0].th = lerp(P.legs[0].th, 1.5, k);
        P.legs[0].b = lerp(P.legs[0].b, 0.12, k);
        P.legs[1].th = lerp(P.legs[1].th, -0.25, k);
        P.legs[1].b = lerp(P.legs[1].b, 0.35, k);
        P.arms[0].u = lerp(P.arms[0].u, -1.1, k);
        P.arms[0].f = lerp(P.arms[0].f, -0.6, k);
        P.arms[1].u = lerp(P.arms[1].u, 1.6, k);
        P.arms[1].f = lerp(P.arms[1].f, 2.0, k);
        P.lean = lerp(P.lean, -0.12, k);
      }

      const c = st.cheer || 0;
      if (c > 0) {
        const w = Math.sin(t * 16) * 0.15;
        P.arms[0].u = lerp(P.arms[0].u, 2.75 + w, c);
        P.arms[0].f = lerp(P.arms[0].f, 3.05 + w, c);
        P.arms[1].u = lerp(P.arms[1].u, -2.75 + w, c);
        P.arms[1].f = lerp(P.arms[1].f, -3.05 + w, c);
      }

      const ko = st.ko || 0;
      if (ko > 0) {
        P.legs[0].th = lerp(P.legs[0].th, 1.45, ko);
        P.legs[0].b = lerp(P.legs[0].b, 0.1, ko);
        P.legs[1].th = lerp(P.legs[1].th, 1.3, ko);
        P.legs[1].b = lerp(P.legs[1].b, 0.35, ko);
        P.arms[0].u = lerp(P.arms[0].u, -0.35, ko);
        P.arms[0].f = lerp(P.arms[0].f, 0.1, ko);
        P.arms[1].u = lerp(P.arms[1].u, -0.7, ko);
        P.arms[1].f = lerp(P.arms[1].f, -0.3, ko);
        P.lean = lerp(P.lean, -0.28, ko);
        P.hipDrop = lerp(0, 29, ko);
        P.bob = lerp(P.bob, 0, ko);
      }
    } else if (kind === 'stand') {
      const hop = Math.abs(Math.sin(t * 5));
      P.legs[0] = { th: 0.16, b: 0.1 + hop * 0.3 };
      P.legs[1] = { th: -0.16, b: 0.1 + hop * 0.3 };
      P.arms[0] = { u: 1.85, f: 2.1 };
      P.arms[1] = { u: -1.85, f: -2.1 };
      P.lean = 0.02;
      P.bob = -hop * 5;
    } else if (kind === 'wall') {
      const hop = Math.max(0, Math.sin(t * 6));
      P.legs[0] = { th: 0.1, b: 0.05 + hop * 0.4 };
      P.legs[1] = { th: -0.1, b: 0.05 + hop * 0.4 };
      const wv = Math.sin(t * 9) * 0.12;
      P.arms[0] = { u: 2.95 + wv, f: 3.1 + wv };
      P.arms[1] = { u: -2.95 + wv, f: -3.1 + wv };
      P.lean = 0;
      P.bob = -hop * 7;
    } else if (kind === 'ready') {
      const sway = Math.sin(t * 7) * 0.08;
      P.legs[0] = { th: 0.55 + sway, b: 1.0 };
      P.legs[1] = { th: -0.35 + sway, b: 0.6 };
      P.arms[0] = { u: 0.7, f: 1.6 };
      P.arms[1] = { u: -0.6, f: 0.4 };
      P.hipDrop = 7;
      P.lean = 0.45;
    } else if (kind === 'slide') {
      P.legs[0] = { th: 0.6, b: 0 };
      P.legs[1] = { th: 0.05, b: 1.7 };
      P.arms[0] = { u: 1.3, f: 1.7 };
      P.arms[1] = { u: -1.5, f: -1.2 };
      P.bodyRot = -1.0;
      P.hipDrop = 24;
      P.lean = 0.1;
    }
    return P;
  }

  function drawBoot(ctx, x, y, ang, color, glow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-ang);
    if (glow) {
      ctx.shadowColor = '#FFE680';
      ctx.shadowBlur = 14;
    }
    rr(ctx, -6, -4.5, 19, 9, 4.5);
    inked(ctx, color, 2.5);
    ctx.shadowBlur = 0;
    ctx.fillStyle = INK;
    ctx.fillRect(-5, 3, 17, 1.8);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(1, -2.5);
    ctx.lineTo(8, -1);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeg(ctx, hx, hy, L, look, back, glow) {
    const kx = hx + Math.sin(L.th) * 17;
    const ky = hy + Math.cos(L.th) * 17;
    const a2 = L.th - L.b;
    const fx = kx + Math.sin(a2) * 17;
    const fy = ky + Math.cos(a2) * 17;
    seg(ctx, [hx, hy, kx, ky], 9, back ? look.skinD : look.skin);
    seg(ctx, [kx, ky, fx, fy], 9, back ? look.socksD : look.socks);
    ctx.lineWidth = 8.5;
    ctx.strokeStyle = back ? shade(look.sockStripe, 0.15) : look.sockStripe;
    ctx.beginPath();
    ctx.moveTo(kx + (fx - kx) * 0.3, ky + (fy - ky) * 0.3);
    ctx.lineTo(kx + (fx - kx) * 0.42, ky + (fy - ky) * 0.42);
    ctx.stroke();
    drawBoot(ctx, fx, fy, a2, glow ? (back ? '#F0B400' : '#FFD84A') : (back ? look.bootsD : look.boots), glow);
  }

  function drawArm(ctx, sx, sy, A, look, back) {
    const ex = sx + Math.sin(A.u) * 12;
    const ey = sy + Math.cos(A.u) * 12;
    const hx = ex + Math.sin(A.f) * 11;
    const hy = ey + Math.cos(A.f) * 11;
    seg(ctx, [sx, sy, ex, ey, hx, hy], 7, back ? look.skinD : look.skin);
    seg(ctx, [sx, sy, sx + (ex - sx) * 0.5, sy + (ey - sy) * 0.5], 10, back ? look.jerseyD : look.jersey);
    circle(ctx, hx, hy, 4.2);
    inked(ctx, back ? look.skinD : look.skin, 2);
  }

  function drawTorso(ctx, look, facing) {
    rr(ctx, -11.5, -30, 24, 33, 8);
    ctx.fillStyle = look.jersey;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (look.stripes) {
      ctx.fillStyle = look.stripes;
      for (let sx = -9; sx < 13; sx += 8) ctx.fillRect(sx, -31, 3.5, 36);
    }
    ctx.fillStyle = 'rgba(30,27,51,.16)';
    ctx.fillRect(-12, -31, 6, 36);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(7, -31, 3, 36);
    ctx.restore();
    rr(ctx, -11.5, -30, 24, 33, 8);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    // collar
    ctx.strokeStyle = look.trim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-3, -28.5);
    ctx.quadraticCurveTo(4, -24.5, 10, -28);
    ctx.stroke();
    // number
    ctx.font = '15px "Lilita One", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.save();
    ctx.translate(1.5, -12);
    if (facing === -1) ctx.scale(-1, 1); // keep numbers readable on mirrored kids
    ctx.strokeText(look.number, 0, 0);
    ctx.fillStyle = look.trim;
    ctx.fillText(look.number, 0, 0);
    ctx.restore();
  }

  function drawShorts(ctx, look) {
    rr(ctx, -12.5, -4, 25.5, 13, 4);
    inked(ctx, look.shorts, 3);
    ctx.fillStyle = look.shortsStripe;
    ctx.fillRect(-1, -2.5, 3, 10);
  }

  function drawHair(ctx, cx, cy, r, look) {
    const style = look.hairStyle;
    const a0 = -0.25 * Math.PI;
    const a1 = -1.2 * Math.PI;
    if (style === 'curly') {
      for (let i = 0; i <= 7; i++) {
        const a = a0 + ((a1 - a0) * i) / 7;
        circle(ctx, cx + Math.cos(a) * (r + 1), cy + Math.sin(a) * (r + 1), 6.2);
        inked(ctx, look.hair, 2.5);
      }
    }
    ctx.beginPath();
    const N = style === 'spiky' ? 9 : 12;
    for (let i = 0; i <= N; i++) {
      const a = a0 + ((a1 - a0) * i) / N;
      let rad = r + 2.5;
      if (style === 'spiky' && i % 2 === 1) rad = r + 7.5;
      if (style === 'buzz') rad = r + 1.6;
      if (style === 'curly') rad = r + 2;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(cx - 9, cy + 4);
    ctx.lineTo(cx - 7, cy - 5);
    ctx.lineTo(cx + 1, cy - 9);
    if (style === 'buzz') {
      ctx.lineTo(cx + 13, cy - 10);
    } else {
      ctx.lineTo(cx + 5, cy - 5.5);
      ctx.lineTo(cx + 9, cy - 10);
      ctx.lineTo(cx + 13, cy - 6.5);
      ctx.lineTo(cx + 15, cy - 11);
    }
    ctx.closePath();
    ctx.fillStyle = look.hair;
    ctx.fill();
    if (style !== 'curly') {
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    // shine
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx - 1, cy - 2, r - 2, -0.85 * Math.PI, -0.62 * Math.PI);
    ctx.stroke();
  }

  function drawHead(ctx, cx, cy, st, look) {
    const r = 17;
    const t = st.t || 0;
    // headband tails (behind head)
    if (look.band) {
      const wv = Math.sin(t * 14) * 3.5 * (st.pose === 'run' ? 1 : 0.3);
      seg(ctx, [cx - 15, cy - 6, cx - 25, cy - 7 + wv, cx - 33, cy - 3 + wv * 1.4], 4, look.band);
      seg(ctx, [cx - 15, cy - 4, cx - 23, cy + 1 + wv * 0.8, cx - 29, cy + 7 + wv], 4, look.band);
    }
    // neck
    ctx.fillStyle = look.skinD;
    ctx.fillRect(cx - 7, cy + 12, 8, 7);
    // head
    circle(ctx, cx, cy, r);
    inked(ctx, look.skin, 3);
    // ear
    circle(ctx, cx - 4, cy + 2, 4.6);
    inked(ctx, look.skin, 2);
    ctx.beginPath();
    ctx.arc(cx - 4, cy + 2, 2, -1, 1.6);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    drawHair(ctx, cx, cy, r, look);

    if (look.band) {
      ctx.save();
      circle(ctx, cx, cy, r + 2.5);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(cx - 21, cy - 3);
      ctx.quadraticCurveTo(cx, cy - 13.5, cx + 21, cy - 9);
      ctx.lineWidth = 9.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = look.band;
      ctx.stroke();
      ctx.restore();
    }

    // face
    const ex = cx + 8.5;
    const ey = cy - 1;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = INK;
    const expr = st.expr || 'happy';
    if (expr === 'ko') {
      ctx.beginPath();
      ctx.moveTo(ex - 3.5, ey - 3.5); ctx.lineTo(ex + 3.5, ey + 3.5);
      ctx.moveTo(ex + 3.5, ey - 3.5); ctx.lineTo(ex - 3.5, ey + 3.5);
      ctx.stroke();
    } else if (expr === 'ouch') {
      ctx.beginPath();
      ctx.moveTo(ex - 3, ey - 3.5); ctx.lineTo(ex + 2.5, ey); ctx.lineTo(ex - 3, ey + 3.5);
      ctx.stroke();
    } else if (st.blink) {
      ctx.beginPath();
      ctx.moveTo(ex - 4, ey + 1);
      ctx.quadraticCurveTo(ex, ey + 3.5, ex + 4, ey + 1);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 4.6, 5.6, 0, 0, TAU);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.stroke();
      circle(ctx, ex + 1.6, ey + 0.6, 2.7);
      ctx.fillStyle = INK;
      ctx.fill();
      circle(ctx, ex + 2.5, ey - 0.6, 0.95);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    // brow
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    if (look.brow === 'focus') {
      ctx.moveTo(ex - 4.5, ey - 10);
      ctx.lineTo(ex + 4, ey - 6.5);
    } else if (expr === 'grin') {
      ctx.moveTo(ex - 4, ey - 8.5);
      ctx.quadraticCurveTo(ex, ey - 12, ex + 4, ey - 9);
    } else {
      ctx.moveTo(ex - 4, ey - 8.5);
      ctx.quadraticCurveTo(ex, ey - 10, ex + 4, ey - 8);
    }
    ctx.stroke();
    // nose
    ctx.beginPath();
    ctx.arc(cx + 16, cy + 2.8, 2.6, -1.4, 1.6);
    ctx.fillStyle = look.skin;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // blush
    circle(ctx, cx + 3.5, cy + 6.5, 3.4);
    ctx.fillStyle = 'rgba(255,105,105,.33)';
    ctx.fill();
    // mouth
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    if (expr === 'grin') {
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy + 5.5);
      ctx.lineTo(cx + 14.5, cy + 5);
      ctx.quadraticCurveTo(cx + 13, cy + 13, cx + 8, cy + 12);
      ctx.quadraticCurveTo(cx + 5, cy + 11, cx + 5, cy + 5.5);
      ctx.closePath();
      ctx.fillStyle = '#7A1F2B';
      ctx.fill();
      ctx.stroke();
      circle(ctx, cx + 9, cy + 10.5, 2);
      ctx.fillStyle = '#FF7A7A';
      ctx.fill();
    } else if (expr === 'ouch') {
      circle(ctx, cx + 10, cy + 8, 2.8);
      ctx.fillStyle = INK;
      ctx.fill();
    } else if (expr === 'ko') {
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy + 8);
      ctx.quadraticCurveTo(cx + 7.5, cy + 5.5, cx + 10, cy + 8);
      ctx.quadraticCurveTo(cx + 12.5, cy + 10.5, cx + 14, cy + 8);
      ctx.stroke();
    } else if (look.brow === 'focus') {
      ctx.beginPath();
      ctx.moveTo(cx + 6, cy + 8.5);
      ctx.lineTo(cx + 13, cy + 7.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx + 9.5, cy + 5.5, 4.4, 0.18 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // dizzy stars
    if (expr === 'ko') {
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (i * TAU) / 3;
        const sx = cx + Math.cos(a) * 17;
        const sy = cy - 24 + Math.sin(a) * 5;
        starPath(ctx, sx, sy, 5, 2.3, 5);
        inked(ctx, '#FFD23F', 1.5);
      }
    }
  }

  /**
   * Draw a kid at feet position (x, y).
   * st: { pose, phase, air, vy, kick, cheer, ko, spin, facing, t, blink, expr, glow, alpha }
   */
  function drawKid(ctx, x, y, st, look) {
    const P = computePose(st);
    ctx.save();
    ctx.translate(x, y);
    if (st.facing === -1) ctx.scale(-1, 1);
    if (st.spin) {
      ctx.translate(0, -46);
      ctx.rotate(st.spin);
      ctx.translate(0, 46);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.translate(0, -36 + P.hipDrop + P.bob);
    if (P.bodyRot) ctx.rotate(P.bodyRot);

    ctx.save();
    ctx.rotate(P.lean);
    drawArm(ctx, -1, -25, P.arms[1], look, true);
    ctx.restore();

    drawLeg(ctx, -3, 0, P.legs[1], look, true, st.glow);
    drawLeg(ctx, 3, 0, P.legs[0], look, false, st.glow);

    ctx.save();
    ctx.rotate(P.lean * 0.35);
    drawShorts(ctx, look);
    ctx.restore();

    ctx.save();
    ctx.rotate(P.lean);
    drawTorso(ctx, look, st.facing);
    drawHead(ctx, 4, -46, st, look);
    drawArm(ctx, 2, -25, P.arms[0], look, false);
    ctx.restore();

    ctx.restore();
  }

  // ---------- ball ----------
  function drawBall(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    circle(ctx, 0, 0, r);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.rotate(rot);
    ctx.fillStyle = INK;
    polygon(ctx, 0, 0, r * 0.38, 5, -Math.PI / 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + (k * TAU) / 5;
      polygon(ctx, Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, r * 0.4, 5, a + Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38);
      ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
      ctx.stroke();
    }
    ctx.restore();
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(30,27,51,.3)');
    circle(ctx, 0, 0, r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }

  // ---------- obstacles ----------
  function drawCone(ctx, x, y) {
    ctx.save();
    ctx.translate(x + 17, y);
    rr(ctx, -19, -6, 38, 6, 2);
    inked(ctx, '#E25A00', 2.5);
    ctx.beginPath();
    ctx.moveTo(-14, -5);
    ctx.lineTo(-4, -42);
    ctx.quadraticCurveTo(0, -47, 4, -42);
    ctx.lineTo(14, -5);
    ctx.closePath();
    ctx.fillStyle = '#FF7A1A';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#FFF6E5';
    ctx.fillRect(-20, -32, 40, 6);
    ctx.fillRect(-20, -19, 40, 6);
    ctx.fillStyle = 'rgba(30,27,51,.14)';
    ctx.fillRect(6, -48, 12, 48);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-7, -9);
    ctx.lineTo(-2.5, -36);
    ctx.stroke();
    ctx.restore();
  }

  function drawHurdle(ctx, x, y) {
    ctx.lineCap = 'round';
    seg(ctx, [x - 2, y - 2, x + 14, y - 2], 4, '#FF5A36');
    seg(ctx, [x + 32, y - 2, x + 48, y - 2], 4, '#FF5A36');
    seg(ctx, [x + 6, y - 3, x + 6, y - 56], 5, '#FFF6E5');
    seg(ctx, [x + 40, y - 3, x + 40, y - 56], 5, '#FFF6E5');
    rr(ctx, x - 1, y - 63, 48, 10, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#FF5A36';
    for (let i = -1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 12, y - 53);
      ctx.lineTo(x + i * 12 + 6, y - 53);
      ctx.lineTo(x + i * 12 + 12, y - 63);
      ctx.lineTo(x + i * 12 + 6, y - 63);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    rr(ctx, x - 1, y - 63, 48, 10, 3);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  function drawBench(ctx, x, y) {
    ctx.lineCap = 'round';
    const metal = '#3E3A63';
    const wood = '#D98C45';
    const woodD = '#B56E30';
    seg(ctx, [x + 14, y - 2, x + 14, y - 24], 5, metal);
    seg(ctx, [x + 90, y - 2, x + 90, y - 24], 5, metal);
    seg(ctx, [x + 16, y - 24, x + 12, y - 46], 4, metal);
    seg(ctx, [x + 88, y - 24, x + 92, y - 46], 4, metal);
    rr(ctx, x + 3, y - 47, 98, 7, 3);
    inked(ctx, woodD, 2.5);
    rr(ctx, x + 3, y - 38, 98, 7, 3);
    inked(ctx, woodD, 2.5);
    rr(ctx, x, y - 27, 104, 9, 3);
    inked(ctx, wood, 3);
    ctx.strokeStyle = 'rgba(30,27,51,.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y - 23);
    ctx.lineTo(x + 40, y - 23);
    ctx.moveTo(x + 58, y - 22);
    ctx.lineTo(x + 92, y - 22);
    ctx.stroke();
  }

  function drawPigeon(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1.35, 1.35);
    const flap = Math.sin(t * 20);
    ctx.lineJoin = 'round';
    // far wing
    ctx.save();
    ctx.translate(-2, -3);
    ctx.rotate(-0.4 - flap * 0.9);
    ctx.beginPath();
    ctx.ellipse(-10, 0, 13, 5.5, 0, 0, TAU);
    inked(ctx, '#7D84A0', 2.2);
    ctx.restore();
    // tail
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-24, -6);
    ctx.lineTo(-24, 4);
    ctx.closePath();
    inked(ctx, '#6E7591', 2.2);
    // body
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 8.5, -0.1, 0, TAU);
    inked(ctx, '#A3AAC2', 2.6);
    // head
    circle(ctx, 13, -6, 6.5);
    inked(ctx, '#8C93AE', 2.4);
    ctx.fillStyle = 'rgba(80,200,160,.55)';
    ctx.fillRect(8, -2, 6, 4);
    // beak
    ctx.beginPath();
    ctx.moveTo(19, -7);
    ctx.lineTo(25, -5);
    ctx.lineTo(19, -3.5);
    ctx.closePath();
    inked(ctx, '#FFB23F', 1.6);
    circle(ctx, 15, -7.5, 2.2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    circle(ctx, 15.6, -7.5, 1.1);
    ctx.fillStyle = INK;
    ctx.fill();
    // near wing
    ctx.save();
    ctx.translate(0, -3);
    ctx.rotate(-0.25 - flap * 1.0);
    ctx.beginPath();
    ctx.ellipse(-9, 0, 14, 6, 0, 0, TAU);
    inked(ctx, '#BCC2D8', 2.4);
    ctx.restore();
    ctx.restore();
  }

  // ---------- goal ----------
  const GOAL_H = 118;
  function drawGoalBack(ctx, x, y, bulge) {
    const top = y - GOAL_H;
    const bx = x + 58;
    const btop = top + 10;
    const bbx = x + 78;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(bx, btop);
    ctx.quadraticCurveTo(bbx + 6 + bulge * 30, (btop + y) / 2, bbx, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let d = -140; d < 140; d += 11) {
      const wob = bulge * 10;
      ctx.moveTo(x + d, top);
      ctx.lineTo(x + d + 120 + wob, y);
      ctx.moveTo(x + d + 120 + wob, top);
      ctx.lineTo(x + d, y);
    }
    ctx.stroke();
    ctx.restore();
    ctx.lineCap = 'round';
    seg(ctx, [bx, btop, bbx, y], 3.5, '#DCDCEA');
    seg(ctx, [x + 2, y, bbx, y], 3, '#DCDCEA');
  }

  function drawGoalFront(ctx, x, y) {
    ctx.lineCap = 'round';
    seg(ctx, [x + 58, y - GOAL_H + 10, x, y - GOAL_H], 6, '#FFFFFF');
    seg(ctx, [x, y, x, y - GOAL_H], 7, '#FFFFFF');
    ctx.fillStyle = 'rgba(30,27,51,.25)';
    ctx.beginPath();
    ctx.ellipse(x + 38, y + 3, 46, 5, 0, 0, TAU);
    ctx.fill();
  }

  // ---------- pickups ----------
  function drawStar(ctx, x, y, r, t) {
    const sx = Math.max(0.25, Math.abs(Math.cos(t * 3)));
    ctx.save();
    ctx.translate(x, y);
    circle(ctx, 0, 0, r * 1.55);
    ctx.fillStyle = 'rgba(255,220,90,.22)';
    ctx.fill();
    ctx.scale(sx, 1);
    ctx.lineJoin = 'round';
    starPath(ctx, 0, 0, r, r * 0.5, 5);
    inked(ctx, '#FFD23F', 2.6);
    starPath(ctx, -r * 0.12, -r * 0.14, r * 0.5, r * 0.25, 5);
    ctx.fillStyle = '#FFF1A8';
    ctx.fill();
    ctx.restore();
  }

  function drawHeartPickup(ctx, x, y, t) {
    const s = 26 * (1 + Math.sin(t * 7) * 0.07);
    ctx.save();
    circle(ctx, x, y, 22);
    ctx.fillStyle = 'rgba(255,120,120,.22)';
    ctx.fill();
    ctx.lineJoin = 'round';
    heartPath(ctx, x, y - s * 0.45, s);
    inked(ctx, '#FF4D5E', 3);
    circle(ctx, x - s * 0.24, y - s * 0.3, s * 0.09);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fill();
    ctx.restore();
  }

  function drawBootPickup(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    // rays
    ctx.save();
    ctx.rotate(t * 1.5);
    ctx.fillStyle = 'rgba(255,215,64,.35)';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-5, -34);
      ctx.lineTo(5, -34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.rotate(Math.sin(t * 4) * 0.15);
    ctx.scale(1.5, 1.5);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-11, -14);
    ctx.lineTo(0, -14);
    ctx.lineTo(2, -6);
    ctx.quadraticCurveTo(15, -5, 16, 2);
    ctx.lineTo(16, 5);
    ctx.lineTo(-12, 5);
    ctx.quadraticCurveTo(-13, -5, -11, -14);
    ctx.closePath();
    const g = ctx.createLinearGradient(-12, -14, 16, 6);
    g.addColorStop(0, '#FFF3A8');
    g.addColorStop(0.5, '#FFD23F');
    g.addColorStop(1, '#E59A00');
    inked(ctx, g, 2.6);
    ctx.fillStyle = INK;
    for (let i = 0; i < 4; i++) ctx.fillRect(-9 + i * 7, 5, 3, 3);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, -1);
    ctx.quadraticCurveTo(0, -4, 9, -1);
    ctx.stroke();
    ctx.restore();
    // sparkle
    const sp = (Math.sin(t * 5) + 1) / 2;
    starPath(ctx, x + 18, y - 20, 6 * sp + 2, 1.5, 4, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }

  // ---------- backgrounds ----------
  const ZONES = [
    {
      name: 'Sunny Park',
      skyTop: '#55BDFF', skyBot: '#D2F3FF',
      grassA: '#5CC450', grassB: '#4CB244', lip: '#8EE07A',
      cloud: '#FFFFFF', night: 0,
    },
    {
      name: 'Town Streets',
      skyTop: '#6F93F2', skyBot: '#FFCF9C',
      grassA: '#63BE4E', grassB: '#53AC43', lip: '#9BE27E',
      cloud: '#FFF0E0', night: 0.12,
    },
    {
      name: 'Big Stadium',
      skyTop: '#0E1433', skyBot: '#3B2D6E',
      grassA: '#3FB357', grassB: '#33A04A', lip: '#7EEA8A',
      cloud: '#4A4482', night: 1,
    },
  ];

  function tiles(camX, p, tw, fn) {
    const off = camX * p;
    const first = Math.floor(off / tw) - 1;
    const last = Math.floor((off + W) / tw) + 1;
    for (let i = first; i <= last; i++) fn(i, i * tw - off);
  }

  function drawSky(ctx, za, zb, t, time) {
    const g = ctx.createLinearGradient(0, VT, 0, GROUND);
    g.addColorStop(0, mix(za.skyTop, zb.skyTop, t));
    g.addColorStop(1, mix(za.skyBot, zb.skyBot, t));
    ctx.fillStyle = g;
    ctx.fillRect(0, VT, W, GROUND - VT + 2);

    const night = lerp(za.night, zb.night, t);
    if (night > 0.3) {
      ctx.fillStyle = '#FFFFFF';
      const starCount = Math.min(170, Math.round((70 * (260 - VT)) / 260));
      for (let i = 0; i < starCount; i++) {
        const sx = hash(i, 3) * W;
        const sy = VT + hash(i, 4) * (260 - VT);
        const tw = 0.5 + 0.5 * Math.sin(time * (1 + hash(i, 5) * 3) + i);
        ctx.globalAlpha = (night - 0.3) / 0.7 * tw * 0.9;
        ctx.fillRect(sx, sy, hash(i, 6) < 0.2 ? 2.4 : 1.4, hash(i, 6) < 0.2 ? 2.4 : 1.4);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawSunMoon(ctx, idx, alpha, time) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (idx === 0) {
      const x = W - 160;
      const y = 92 + skyShift();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * 0.15);
      ctx.fillStyle = 'rgba(255,236,140,.45)';
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(-7, -50);
        ctx.lineTo(7, -50);
        ctx.lineTo(0, -72);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      circle(ctx, x, y, 42);
      inked(ctx, '#FFE066', 3);
      // happy sun face
      ctx.fillStyle = INK;
      circle(ctx, x - 12, y - 4, 3.5); ctx.fill();
      circle(ctx, x + 12, y - 4, 3.5); ctx.fill();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y + 4, 11, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
      circle(ctx, x - 22, y + 8, 6);
      ctx.fillStyle = 'rgba(255,120,80,.35)';
      ctx.fill();
      circle(ctx, x + 22, y + 8, 6);
      ctx.fill();
    } else if (idx === 1) {
      const x = W - 200;
      const y = 190 + skyShift();
      const g = ctx.createRadialGradient(x, y, 20, x, y, 140);
      g.addColorStop(0, 'rgba(255,200,120,.65)');
      g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 140, y - 140, 280, 280);
      circle(ctx, x, y, 52);
      ctx.fillStyle = '#FFB75E';
      ctx.fill();
      circle(ctx, x, y, 40);
      ctx.fillStyle = '#FFC978';
      ctx.fill();
    } else {
      const x = W - 148;
      const y = 78 + skyShift();
      const g = ctx.createRadialGradient(x, y, 10, x, y, 90);
      g.addColorStop(0, 'rgba(255,250,220,.35)');
      g.addColorStop(1, 'rgba(255,250,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 90, y - 90, 180, 180);
      circle(ctx, x, y, 28);
      ctx.fillStyle = '#FFF6D8';
      ctx.fill();
      ctx.fillStyle = 'rgba(30,27,51,.1)';
      circle(ctx, x - 8, y - 6, 6); ctx.fill();
      circle(ctx, x + 9, y + 7, 4.5); ctx.fill();
      circle(ctx, x + 6, y - 11, 3); ctx.fill();
    }
    ctx.restore();
  }

  function drawClouds(ctx, camX, time, color, alpha, layer) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const drift = time * 10;
    const top = 50 + skyShift();
    const span = VT < 0 ? 290 - top : 140;
    const seed = layer ? 100 : 0;
    tiles(camX + drift / 0.06 + seed * 37, 0.06, 330, (i, sx) => {
      const r = hash(i, 11 + seed);
      if (r < 0.3) return;
      const cy = (layer ? VT + 60 : top) + hash(i, 12 + seed) * (layer ? Math.max(60, top - VT - 80) : span);
      const s = 0.6 + hash(i, 13) * 0.7;
      const cx = sx + hash(i, 14) * 120;
      ctx.fillStyle = color;
      blob(ctx, [[cx, cy, 26 * s], [cx + 30 * s, cy - 14 * s, 32 * s], [cx + 64 * s, cy - 2 * s, 26 * s], [cx + 34 * s, cy + 8 * s, 24 * s]]);
      ctx.fillStyle = 'rgba(30,27,51,.06)';
      ctx.beginPath();
      ctx.ellipse(cx + 32 * s, cy + 18 * s, 50 * s, 8 * s, 0, 0, TAU);
      ctx.fill();
    });
    ctx.restore();
  }

  function hills(ctx, camX, p, base, a1, f1, a2, f2, ph, color) {
    const off = camX * p;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 16; x += 16) {
      const wx = x + off;
      ctx.lineTo(x, base - a1 * Math.sin(wx * f1 + ph) - a2 * Math.sin(wx * f2 + ph * 2.3));
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  // --- park ---
  function parkFar(ctx, camX) {
    hills(ctx, camX, 0.1, 330, 42, 0.0035, 20, 0.011, 1.2, '#A9E092');
    // little far trees on the ridge
    tiles(camX, 0.16, 90, (i, sx) => {
      if (hash(i, 21) < 0.45) return;
      const x = sx + hash(i, 22) * 50;
      const off = camX * 0.16;
      const y = 372 - 30 * Math.sin((x + off) * 0.006 + 2) - 15 * Math.sin((x + off) * 0.017 + 4.6) + 4;
      ctx.fillStyle = '#6DBF6A';
      ctx.fillRect(x - 1.5, y - 10, 3, 12);
      circle(ctx, x, y - 16, 10 + hash(i, 23) * 5);
      ctx.fill();
    });
    hills(ctx, camX, 0.16, 372, 30, 0.006, 15, 0.017, 2, '#86D07A');
  }

  function parkMid(ctx, camX, time) {
    tiles(camX, 0.42, 170, (i, sx) => {
      const r = hash(i, 31);
      const x = sx + hash(i, 32) * 60;
      if (r < 0.55) {
        const h = 60 + hash(i, 33) * 50;
        const s = 0.85 + hash(i, 34) * 0.4;
        ctx.fillStyle = '#7A5236';
        ctx.fillRect(x - 6, 432 - h, 12, h);
        ctx.fillStyle = '#3C9C4D';
        const sway = Math.sin(time * 1.5 + i) * 1.5;
        blob(ctx, [[x + sway, 432 - h - 18 * s, 34 * s], [x - 26 * s + sway, 432 - h + 4 * s, 26 * s], [x + 26 * s + sway, 432 - h + 2 * s, 28 * s]]);
        ctx.fillStyle = '#56B85E';
        blob(ctx, [[x - 8 * s + sway, 432 - h - 26 * s, 18 * s], [x + 18 * s + sway, 432 - h - 6 * s, 12 * s]]);
        if (hash(i, 35) < 0.4) {
          ctx.fillStyle = '#FF6B6B';
          for (let k = 0; k < 4; k++) {
            circle(ctx, x + (hash(i * 7 + k, 36) - 0.5) * 50 * s + sway, 432 - h - 10 * s + (hash(i * 7 + k, 37) - 0.5) * 40 * s, 3.5);
            ctx.fill();
          }
        }
      } else if (r < 0.8) {
        ctx.fillStyle = '#3E9E4E';
        blob(ctx, [[x, 434, 22], [x + 28, 434, 28], [x + 58, 434, 18]]);
      }
    });
    // fence
    const off = camX * 0.62;
    ctx.fillStyle = '#F1E2C2';
    ctx.fillRect(0, 418, W, 6);
    ctx.fillRect(0, 432, W, 6);
    ctx.fillStyle = 'rgba(30,27,51,.12)';
    ctx.fillRect(0, 424, W, 2);
    ctx.fillRect(0, 438, W, 2);
    for (let x = -(off % 46); x < W + 46; x += 46) {
      ctx.fillStyle = '#F1E2C2';
      ctx.beginPath();
      ctx.moveTo(x, 452);
      ctx.lineTo(x, 412);
      ctx.lineTo(x + 5, 406);
      ctx.lineTo(x + 10, 412);
      ctx.lineTo(x + 10, 452);
      ctx.fill();
      ctx.fillStyle = 'rgba(30,27,51,.12)';
      ctx.fillRect(x + 7, 412, 3, 40);
    }
  }

  // --- town ---
  const BUILD_COLORS = ['#B7A6E3', '#A796D8', '#C6B7EC', '#9E8FD0'];
  const HOUSE_COLORS = ['#FF9F80', '#FFD27A', '#8FD3C8', '#F2A7C3', '#A9C7FF', '#FFB86B'];

  function townFar(ctx, camX, time) {
    tiles(camX, 0.14, 66, (i, sx) => {
      const h = 90 + hash(i, 41) * 170;
      const w = 50 + hash(i, 42) * 14;
      const x = sx;
      const top = 410 - h;
      ctx.fillStyle = BUILD_COLORS[Math.floor(hash(i, 43) * BUILD_COLORS.length)];
      ctx.fillRect(x, top, w, h);
      if (hash(i, 44) < 0.3) ctx.fillRect(x + w / 2 - 1, top - 22, 2, 22);
      if (hash(i, 45) < 0.25) ctx.fillRect(x + 8, top - 10, 16, 10);
      ctx.fillStyle = 'rgba(255,240,200,.55)';
      for (let wy = top + 12; wy < 400; wy += 18) {
        for (let wx = x + 7; wx < x + w - 8; wx += 13) {
          if (hash(wx * 13 + wy, 46 + i) < 0.55) ctx.fillRect(wx, wy, 6, 8);
        }
      }
    });
  }

  function townMid(ctx, camX, time) {
    tiles(camX, 0.42, 220, (i, sx) => {
      const r = hash(i, 51);
      if (r < 0.15) return;
      const w = 120 + hash(i, 52) * 60;
      const h = 90 + hash(i, 53) * 60;
      const x = sx + 10;
      const base = 440;
      const col = HOUSE_COLORS[Math.floor(hash(i, 54) * HOUSE_COLORS.length)];
      // chimney
      if (hash(i, 55) < 0.5) {
        ctx.fillStyle = '#B8574A';
        ctx.fillRect(x + w * 0.7, base - h - 44, 16, 36);
        // smoke
        ctx.fillStyle = 'rgba(255,255,255,.5)';
        for (let k = 0; k < 3; k++) {
          const ph = (time * 0.6 + k / 3 + hash(i, 56)) % 1;
          circle(ctx, x + w * 0.7 + 8 + ph * 18, base - h - 50 - ph * 40, 5 + ph * 8);
          ctx.globalAlpha = 1 - ph;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      // body
      ctx.fillStyle = col;
      ctx.fillRect(x, base - h, w, h);
      ctx.fillStyle = 'rgba(30,27,51,.12)';
      ctx.fillRect(x + w - 10, base - h, 10, h);
      // roof
      ctx.fillStyle = shade(col, 0.45);
      ctx.beginPath();
      ctx.moveTo(x - 12, base - h + 2);
      ctx.lineTo(x + w / 2, base - h - 48);
      ctx.lineTo(x + w + 12, base - h + 2);
      ctx.closePath();
      ctx.fill();
      // windows
      const win = '#FFF2B3';
      const rows = h > 120 ? 2 : 1;
      for (let ry = 0; ry < rows; ry++) {
        for (let k = 0; k < 2; k++) {
          const wx = x + 16 + k * (w - 60);
          const wy = base - h + 18 + ry * 46;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(wx - 3, wy - 3, 34, 30);
          ctx.fillStyle = win;
          ctx.fillRect(wx, wy, 28, 24);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(wx + 13, wy, 2, 24);
          ctx.fillRect(wx, wy + 11, 28, 2);
        }
      }
      // door
      ctx.fillStyle = shade(col, 0.55);
      rr(ctx, x + w / 2 - 13, base - 44, 26, 44, 10);
      ctx.fill();
      circle(ctx, x + w / 2 + 6, base - 22, 2);
      ctx.fillStyle = '#FFD23F';
      ctx.fill();
      // lamp post
      if (hash(i, 57) < 0.6) {
        const lx = sx + 205;
        ctx.fillStyle = '#3E3A63';
        ctx.fillRect(lx - 2, 330, 4, 110);
        ctx.fillRect(lx - 8, 436, 16, 6);
        rr(ctx, lx - 9, 314, 18, 18, 4);
        ctx.fill();
        circle(ctx, lx, 324, 6);
        ctx.fillStyle = '#FFE9A0';
        ctx.fill();
      }
    });
    // low wall
    ctx.fillStyle = '#D9876A';
    ctx.fillRect(0, 424, W, 28);
    ctx.fillStyle = '#EFA488';
    ctx.fillRect(0, 420, W, 7);
    const off = camX * 0.62;
    ctx.fillStyle = 'rgba(30,27,51,.14)';
    for (let row = 0; row < 2; row++) {
      ctx.fillRect(0, 436 + row * 9, W, 1.5);
      const sh = row * 20;
      for (let x = -((off + sh) % 40); x < W; x += 40) ctx.fillRect(x, 427 + row * 10, 1.5, 9);
    }
  }

  // --- stadium ---
  const CROWD = ['#FF5A36', '#FFD23F', '#FFFFFF', '#2EC4B6', '#FF8FB1', '#7B61FF', '#FF5A36', '#FFD23F'];
  const CROWD_D = CROWD.map((c) => shade(c, 0.25));
  const BOARDS = [
    ['GO MAXIME!', '#FF5A36', '#FFFFFF'],
    ['SUPER KICKS', '#2EC4B6', '#1E1B33'],
    ['No.10 FAN CLUB', '#FFD23F', '#1E1B33'],
    ['GOAL!!', '#7B61FF', '#FFFFFF'],
    ['DRIBBLE', '#1E1B33', '#FFD23F'],
  ];

  function stadiumFar(ctx, camX, time) {
    const off = camX * 0.08;
    // stadium bowl
    ctx.fillStyle = '#2A2456';
    ctx.beginPath();
    ctx.moveTo(0, 420);
    for (let x = 0; x <= W + 20; x += 20) {
      const wx = x + off;
      ctx.lineTo(x, 236 + Math.sin(wx * 0.004) * 10);
    }
    ctx.lineTo(W, 420);
    ctx.closePath();
    ctx.fill();
    // roof edge lights
    ctx.fillStyle = 'rgba(255,240,190,.8)';
    for (let x = -(off % 24); x < W; x += 24) {
      const wx = x + off;
      ctx.fillRect(x, 238 + Math.sin(wx * 0.004) * 10, 8, 3);
    }
    // floodlight towers
    tiles(camX, 0.11, 420, (i, sx) => {
      const x = sx + 140;
      ctx.fillStyle = '#3A3470';
      ctx.fillRect(x - 3, 130, 6, 120);
      ctx.fillRect(x - 26, 108, 52, 26);
      ctx.fillStyle = '#FFF8DC';
      for (let k = 0; k < 4; k++) {
        for (let j = 0; j < 2; j++) {
          circle(ctx, x - 18 + k * 12, 115 + j * 11, 4);
          ctx.fill();
        }
      }
      const g = ctx.createRadialGradient(x, 121, 10, x, 121, 110);
      g.addColorStop(0, 'rgba(255,248,210,.55)');
      g.addColorStop(1, 'rgba(255,248,210,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 110, 11, 220, 220);
      // beam
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bg = ctx.createLinearGradient(0, 130, 0, 450);
      bg.addColorStop(0, 'rgba(255,248,210,.13)');
      bg.addColorStop(1, 'rgba(255,248,210,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(x - 20, 130);
      ctx.lineTo(x + 20, 130);
      ctx.lineTo(x + 170, 450);
      ctx.lineTo(x - 130, 450);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  function stadiumMid(ctx, camX, time, cheer) {
    ctx.fillStyle = '#332E63';
    ctx.fillRect(0, 282, W, 140);
    ctx.fillStyle = '#28244F';
    for (let r = 0; r < 6; r++) ctx.fillRect(0, 296 + r * 22, W, 3);
    const off = camX * 0.5;
    const waveX = ((time * 380) % (W + 600)) - 300;
    const step = 13;
    for (let r = 0; r < 5; r++) {
      const y = 300 + r * 22;
      const rowOff = (off + r * 6) % step;
      for (let x = -rowOff - step; x < W + step; x += step) {
        const id = Math.floor((x + off + r * 6) / step) * 7 + r * 131;
        const hr = hash(id, 61);
        if (hr < 0.08) continue;
        const ci = Math.floor(hr * CROWD.length) % CROWD.length;
        const col = CROWD[ci];
        const dw = (x - waveX) / 70;
        const wave = Math.exp(-dw * dw) * 9;
        const bounce = cheer > 0 ? Math.abs(Math.sin(time * 12 + id)) * 6 * cheer : Math.sin(time * 3 + id) * 0.8;
        const yy = y - wave - bounce;
        ctx.fillStyle = CROWD_D[ci];
        ctx.fillRect(x - 5, yy + 4, 10, 10);
        ctx.fillStyle = hash(id, 62) < 0.5 ? '#F3C29B' : (hash(id, 63) < 0.5 ? '#C98E62' : '#8D5A3B');
        circle(ctx, x, yy, 4.6);
        ctx.fill();
        if (wave > 4 || cheer > 0.3) {
          ctx.fillStyle = col;
          ctx.fillRect(x - 6, yy - 10, 2.5, 8);
          ctx.fillRect(x + 3.5, yy - 10, 2.5, 8);
        }
      }
    }
    // advertising boards
    const boff = camX * 0.78;
    const bw = 230;
    const first = Math.floor(boff / bw) - 1;
    for (let i = first; i < first + Math.ceil(W / bw) + 3; i++) {
      const x = i * bw - boff;
      const b = BOARDS[((i % BOARDS.length) + BOARDS.length) % BOARDS.length];
      ctx.fillStyle = b[1];
      ctx.fillRect(x, 404, bw - 4, 40);
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(x, 404, bw - 4, 8);
      ctx.fillStyle = b[2];
      ctx.font = '24px "Lilita One", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b[0], x + bw / 2 - 2, 425);
    }
    ctx.fillStyle = INK;
    ctx.fillRect(0, 444, W, 6);
  }

  const FAR = [parkFar, townFar, stadiumFar];
  const MID = [parkMid, townMid, stadiumMid];

  function drawGround(ctx, camX, za, zb, t) {
    const A = mix(za.grassA, zb.grassA, t);
    const B = mix(za.grassB, zb.grassB, t);
    ctx.fillStyle = A;
    ctx.fillRect(0, GROUND, W, VB - GROUND);
    ctx.fillStyle = B;
    const sw = 90;
    const skew = (55 * (VB - GROUND)) / (H - GROUND);
    const first = Math.floor(camX / sw) - 1;
    const last = Math.floor((camX + W + skew) / sw) + 2;
    for (let i = first; i <= last; i++) {
      if (((i % 2) + 2) % 2) continue;
      const x0 = i * sw - camX;
      ctx.beginPath();
      ctx.moveTo(x0, GROUND);
      ctx.lineTo(x0 + sw, GROUND);
      ctx.lineTo(x0 + sw - skew, VB);
      ctx.lineTo(x0 - skew, VB);
      ctx.closePath();
      ctx.fill();
    }
    if (VB > H + 20) {
      // portrait: the grass fades a little darker toward the bottom of the screen
      const dg = ctx.createLinearGradient(0, H, 0, VB);
      dg.addColorStop(0, 'rgba(20,40,30,0)');
      dg.addColorStop(1, 'rgba(20,40,30,.28)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, H, W, VB - H);
    }
    // lip & ink edge
    ctx.fillStyle = mix(za.lip, zb.lip, t);
    ctx.fillRect(0, GROUND, W, 4);
    ctx.fillStyle = 'rgba(30,27,51,.55)';
    ctx.fillRect(0, GROUND - 1, W, 2);
    // chalk line
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect(0, GROUND + 24, W, 4);
    // metre markers painted on the grass every 50 m
    const PXM = 40;
    const mStep = 50 * PXM;
    const mFirst = Math.floor((camX - 200) / mStep);
    ctx.font = '30px "Bungee", "Lilita One", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = mFirst; k <= mFirst + 2; k++) {
      if (k <= 0) continue;
      const x = k * mStep - camX + 200;
      if (x < -100 || x > W + 100) continue;
      ctx.save();
      ctx.translate(x, GROUND + 58);
      ctx.transform(1, 0, -0.5, 1, 0, 0);
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.fillText(String(k * 50), 0, 0);
      ctx.fillRect(-2, -34, 4, 12);
      ctx.restore();
    }
    // blades along the top edge
    ctx.fillStyle = B;
    const bOff = camX % 14;
    for (let x = -bOff; x < W; x += 14) {
      const id = Math.floor((x + camX) / 14);
      const h = 3 + hash(id, 71) * 5;
      ctx.beginPath();
      ctx.moveTo(x, GROUND + 2);
      ctx.lineTo(x + 3, GROUND - h);
      ctx.lineTo(x + 6, GROUND + 2);
      ctx.fill();
    }
  }

  function drawForeground(ctx, camX, za, zb, t, time) {
    const col = shade(mixHex(za.grassB, zb.grassB, t), 0.18);
    tiles(camX, 1.25, 70, (i, sx) => {
      const r = hash(i, 81);
      if (r < 0.35) return;
      const x = sx + hash(i, 82) * 40;
      const sway = Math.sin(time * 2 + i) * 2;
      ctx.fillStyle = col;
      for (let k = 0; k < 4; k++) {
        const bx = x + k * 6;
        const h = 14 + hash(i * 5 + k, 83) * 16;
        ctx.beginPath();
        ctx.moveTo(bx - 3, VB + 2);
        ctx.quadraticCurveTo(bx + sway * 0.5, VB - h * 0.5, bx + sway + 2, VB - h);
        ctx.lineTo(bx + 4, VB + 2);
        ctx.fill();
      }
      if (r > 0.85 && t < 0.5 && za.night < 0.5) {
        circle(ctx, x + 10 + sway, VB - 24, 5);
        ctx.fillStyle = hash(i, 84) < 0.5 ? '#FFFFFF' : '#FFD23F';
        ctx.fill();
        circle(ctx, x + 10 + sway, VB - 24, 2);
        ctx.fillStyle = '#FF8A3D';
        ctx.fill();
      }
    });
  }

  /** zone mix: {a, b, t} – indices into ZONES and blend amount */
  function drawBackground(ctx, camX, zm, time, cheer) {
    const za = ZONES[zm.a];
    const zb = ZONES[zm.b];
    drawSky(ctx, za, zb, zm.t, time);
    drawSunMoon(ctx, zm.a, 1 - zm.t, time);
    if (zm.t > 0) drawSunMoon(ctx, zm.b, zm.t, time);
    const night = lerp(za.night, zb.night, zm.t);
    drawClouds(ctx, camX, time, mixHex(za.cloud, zb.cloud, zm.t), 0.9 * (1 - night * 0.8));
    if (VT < -150) drawClouds(ctx, camX * 0.7, time, mixHex(za.cloud, zb.cloud, zm.t), 0.7 * (1 - night * 0.8), 1);

    FAR[zm.a](ctx, camX, time);
    if (zm.t > 0) {
      ctx.save();
      ctx.globalAlpha = zm.t;
      FAR[zm.b](ctx, camX, time);
      ctx.restore();
    }
    MID[zm.a](ctx, camX, time, cheer);
    if (zm.t > 0) {
      ctx.save();
      ctx.globalAlpha = zm.t;
      MID[zm.b](ctx, camX, time, cheer);
      ctx.restore();
    }
    drawGround(ctx, camX, za, zb, zm.t);
  }

  function drawNightVignette(ctx, zm) {
    const night = lerp(ZONES[zm.a].night, ZONES[zm.b].night, zm.t);
    if (night <= 0.05) return;
    const cy = VT < 0 ? GROUND - 80 : H * 0.55;
    const r = Math.max(640, (VB - VT) * 0.65);
    const g = ctx.createRadialGradient(W / 2, cy, 200, W / 2, cy, r);
    g.addColorStop(0, 'rgba(14,12,40,0)');
    g.addColorStop(1, 'rgba(14,12,40,' + (0.45 * night).toFixed(3) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, VT, W, VB - VT);
  }

  window.Art = {
    INK, H, GROUND, ZONES, GOAL_H,
    get W() { return W; },
    setView(w, top, bottom) { W = w; VT = top; VB = bottom; },
    hash, mix, mixHex, shade, tint, rr, circle, starPath, heartPath, inked, seg,
    MAXIME, rivalLooks,
    drawKid, drawBall, drawCone, drawHurdle, drawBench, drawPigeon,
    drawGoalBack, drawGoalFront,
    drawStar, drawHeartPickup, drawBootPickup,
    drawBackground, drawForeground, drawNightVignette,
  };
})();
