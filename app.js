// The Wandless Wizard — Harry Potter themed gesture magic
// MediaPipe GestureRecognizer turns your hand into a wand; touch/mouse works
// too. Wave the wand (flicks, circles) to cast, or speak the incantation.

import { SFX } from "./audio.js";

// MediaPipe is imported lazily in initRecognizer() so the site still works
// (touch mode, scene, particles) even when the CDN is unreachable.
const MEDIAPIPE_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

// ---------------------------------------------------------------------------
// DOM + canvases
// ---------------------------------------------------------------------------
const sceneCanvas = document.getElementById("scene");
const magicCanvas = document.getElementById("magic");
const sctx = sceneCanvas.getContext("2d");
const mctx = magicCanvas.getContext("2d");

const video = document.getElementById("webcam");
const camPreview = document.getElementById("camPreview");
const camCanvas = document.getElementById("camCanvas");
const camCtx = camCanvas.getContext("2d");

const intro = document.getElementById("intro");
const loadingEl = document.getElementById("loading");
const spellNameEl = document.getElementById("spellName");
const spellSubEl = document.getElementById("spellSub");
const hud = document.getElementById("hud");
const camErrorEl = document.getElementById("camError");
const voiceStatusEl = document.getElementById("voiceStatus");

let W = 0, H = 0, DPR = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  for (const c of [sceneCanvas, magicCanvas]) {
    c.width = W * DPR;
    c.height = H * DPR;
    c.getContext("2d").setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  buildStars();
  buildSkyline();
}
window.addEventListener("resize", resize);

// ---------------------------------------------------------------------------
// Global magical state
// ---------------------------------------------------------------------------
const state = {
  light: 0,          // -1 = Nox darkness, 0 = night, +1 = Lumos glow
  lightTarget: 0,
  leviosa: false,    // feathers rise while true (gesture held)
  leviosaUntil: 0,   // ...or until this time (voice / wand-flick casts)
  leviosaHand: null, // {x, y} attraction point
  patronusUntil: 0,
  flash: null,       // {color: [r,g,b], a} full-screen flash
  started: false,
  cameraOn: false,
  voiceOn: false,
};

const COLORS = {
  gold: [255, 214, 110],
  ember: [255, 150, 40],
  silver: [185, 220, 245],
  scarlet: [220, 40, 40],
  flame: [255, 110, 20],
  green: [110, 255, 120],
  shield: [140, 200, 255],
};

const pan = (x) => (x / W) * 2 - 1; // screen x → stereo pan

// ---------------------------------------------------------------------------
// Scene: stars, moon, Hogwarts skyline, floating candles
// ---------------------------------------------------------------------------
let stars = [];
function buildStars() {
  stars = [];
  const n = Math.floor((W * H) / 5500);
  for (let i = 0; i < n; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * H * 0.85,
      r: Math.random() * 1.3 + 0.3,
      tw: Math.random() * Math.PI * 2,
      twSpeed: 0.5 + Math.random() * 2,
    });
  }
}

let skyline = [];
function buildSkyline() {
  // Procedural castle silhouette along the bottom: towers with conical roofs.
  skyline = [];
  const base = H * 0.97;
  let x = -40;
  while (x < W + 80) {
    const towerW = 38 + Math.random() * 70;
    const towerH = 60 + Math.random() * (H * 0.16);
    skyline.push({ x, w: towerW, h: towerH, base, cone: Math.random() > 0.35 });
    x += towerW + 8 + Math.random() * 40;
  }
}

const candles = [];
function initCandles() {
  const n = Math.max(6, Math.floor(W / 180));
  for (let i = 0; i < n; i++) {
    candles.push({
      x: (i + 0.5) * (W / n) + (Math.random() - 0.5) * 60,
      y: H * (0.12 + Math.random() * 0.3),
      bob: Math.random() * Math.PI * 2,
      bobSpeed: 0.4 + Math.random() * 0.5,
      len: 26 + Math.random() * 22,
      flicker: Math.random() * Math.PI * 2,
      flare: 0, // boosted by taps / Incendio
    });
  }
}

function flareCandle(c) {
  c.flare = 1;
  sparkBurst(c.x, c.y - 8, COLORS.ember, 16, 140, 0.7);
  SFX.crackle(pan(c.x));
}

function drawScene(t, dt) {
  // Sky gradient shifts with light level
  const L = state.light;
  const topGlow = Math.max(0, L) * 50;
  const dark = Math.max(0, -L);
  const g = sctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgb(${8 + topGlow}, ${7 + topGlow}, ${22 + topGlow * 1.4})`);
  g.addColorStop(0.6, `rgb(${14 + topGlow}, ${11 + topGlow}, ${32 + topGlow * 1.2})`);
  g.addColorStop(1, `rgb(${20 + topGlow}, ${14 + topGlow}, ${38 + topGlow})`);
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, W, H);

  // Stars
  const starAlpha = (1 - dark * 0.9) * (1 - Math.max(0, L) * 0.5);
  for (const s of stars) {
    s.tw += s.twSpeed * dt;
    const a = (0.35 + 0.65 * Math.abs(Math.sin(s.tw))) * starAlpha;
    sctx.fillStyle = `rgba(232, 220, 192, ${a})`;
    sctx.beginPath();
    sctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    sctx.fill();
  }

  // Moon
  const mx = W * 0.82, my = H * 0.16, mr = Math.min(W, H) * 0.05;
  const moonA = 1 - dark * 0.85;
  const mg = sctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 3.2);
  mg.addColorStop(0, `rgba(235, 235, 215, ${0.9 * moonA})`);
  mg.addColorStop(0.25, `rgba(220, 220, 200, ${0.25 * moonA})`);
  mg.addColorStop(1, "rgba(220, 220, 200, 0)");
  sctx.fillStyle = mg;
  sctx.beginPath();
  sctx.arc(mx, my, mr * 3.2, 0, Math.PI * 2);
  sctx.fill();
  sctx.fillStyle = `rgba(238, 236, 220, ${moonA})`;
  sctx.beginPath();
  sctx.arc(mx, my, mr, 0, Math.PI * 2);
  sctx.fill();

  // Castle silhouette
  sctx.fillStyle = `rgba(4, 3, 10, ${0.95})`;
  for (const tw of skyline) {
    sctx.fillRect(tw.x, tw.base - tw.h, tw.w, tw.h + 10);
    if (tw.cone) {
      sctx.beginPath();
      sctx.moveTo(tw.x - 4, tw.base - tw.h);
      sctx.lineTo(tw.x + tw.w / 2, tw.base - tw.h - tw.w * 0.9);
      sctx.lineTo(tw.x + tw.w + 4, tw.base - tw.h);
      sctx.closePath();
      sctx.fill();
    } else {
      // battlements
      const m = 7;
      for (let bx = tw.x; bx < tw.x + tw.w - m; bx += m * 2) {
        sctx.fillRect(bx, tw.base - tw.h - m, m, m);
      }
    }
    // lit windows (extinguished during Nox)
    if (dark < 0.6) {
      const seed = Math.floor(tw.x);
      for (let wy = tw.base - tw.h + 18; wy < tw.base - 24; wy += 26) {
        if ((seed * 31 + Math.floor(wy)) % 7 < 2) {
          const flick = 0.55 + 0.45 * Math.sin(t * 3 + seed + wy);
          sctx.fillStyle = `rgba(255, 196, 80, ${flick * 0.65 * (1 - dark)})`;
          sctx.fillRect(tw.x + tw.w * 0.5 - 2, wy, 4, 7);
          sctx.fillStyle = "rgba(4, 3, 10, 0.95)";
        }
      }
    }
  }

  // Floating candles (Great Hall style)
  const candleA = 1 - dark;
  for (const c of candles) {
    c.bob += c.bobSpeed * dt;
    c.flicker += dt * 9;
    c.flare = Math.max(0, c.flare - dt * 0.8);
    const y = c.y + Math.sin(c.bob) * 8;
    c.drawY = y;
    // candle body
    sctx.fillStyle = `rgba(232, 222, 200, ${0.85 * candleA})`;
    sctx.fillRect(c.x - 2.5, y, 5, c.len);
    if (candleA > 0.05) {
      // flame glow
      const boost = 1 + c.flare * 1.6;
      const fr = (16 + Math.sin(c.flicker) * 3) * boost;
      const fg = sctx.createRadialGradient(c.x, y - 6, 1, c.x, y - 6, fr);
      fg.addColorStop(0, `rgba(255, 200, 90, ${0.85 * candleA})`);
      fg.addColorStop(0.4, `rgba(255, 150, 40, ${0.28 * candleA})`);
      fg.addColorStop(1, "rgba(255, 150, 40, 0)");
      sctx.fillStyle = fg;
      sctx.beginPath();
      sctx.arc(c.x, y - 6, fr, 0, Math.PI * 2);
      sctx.fill();
      // flame
      sctx.fillStyle = `rgba(255, 226, 150, ${candleA})`;
      sctx.beginPath();
      sctx.ellipse(c.x, y - 6, 2.2 * boost, (4.5 + Math.sin(c.flicker) * 1.2) * boost, 0, 0, Math.PI * 2);
      sctx.fill();
    }
  }

  // Lumos wash / Nox shroud
  if (L > 0.02) {
    sctx.fillStyle = `rgba(255, 240, 200, ${L * 0.10})`;
    sctx.fillRect(0, 0, W, H);
  } else if (dark > 0.02) {
    sctx.fillStyle = `rgba(0, 0, 0, ${dark * 0.62})`;
    sctx.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------
const particles = [];
const MAX_PARTICLES = 2600;

function spawn(p) {
  if (particles.length >= MAX_PARTICLES) particles.shift();
  particles.push(p);
}

function sparkBurst(x, y, color, count = 28, speed = 220, life = 0.9) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.25 + Math.random() * 0.75);
    spawn({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: life * (0.5 + Math.random() * 0.5),
      maxLife: life,
      size: 1.5 + Math.random() * 2.5,
      color,
      gravity: 60,
      drag: 0.92,
      twinkle: Math.random() > 0.5,
    });
  }
}

function trailSpark(x, y, vx, vy, color = COLORS.gold) {
  spawn({
    x: x + (Math.random() - 0.5) * 6,
    y: y + (Math.random() - 0.5) * 6,
    vx: vx * 0.15 + (Math.random() - 0.5) * 40,
    vy: vy * 0.15 + (Math.random() - 0.5) * 40 - 18,
    life: 0.6 + Math.random() * 0.7,
    maxLife: 1.3,
    size: 1 + Math.random() * 2.4,
    color,
    gravity: 28,
    drag: 0.96,
    twinkle: true,
  });
}

function flameJet(x, y) {
  for (let i = 0; i < 4; i++) {
    spawn({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 60,
      vy: -120 - Math.random() * 160,
      life: 0.5 + Math.random() * 0.5,
      maxLife: 1,
      size: 3 + Math.random() * 5,
      color: Math.random() > 0.4 ? COLORS.flame : COLORS.ember,
      gravity: -60,
      drag: 0.95,
      flame: true,
    });
  }
}

function shockwave(x, y, color) {
  spawn({ x, y, ring: true, r: 4, vr: 850, life: 0.7, maxLife: 0.7, color, size: 5 });
}

function patronusBurst(x, y) {
  shockwave(x, y, COLORS.silver);
  sparkBurst(x, y, COLORS.silver, 90, 320, 1.6);
  // orbiting wisps that linger
  for (let i = 0; i < 26; i++) {
    spawn({
      x, y,
      orbit: { cx: x, cy: y, r: 20 + Math.random() * 130, a: Math.random() * Math.PI * 2, va: 1.5 + Math.random() * 2.5 },
      vx: 0, vy: 0,
      life: 2.2 + Math.random() * 1.6,
      maxLife: 3.8,
      size: 2 + Math.random() * 3,
      color: COLORS.silver,
      twinkle: true,
    });
  }
}

function updateAndDrawParticles(dt) {
  mctx.clearRect(0, 0, W, H);
  mctx.globalCompositeOperation = "lighter";

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    const k = p.life / p.maxLife;

    if (p.ring) {
      p.r += p.vr * dt;
      p.vr *= 0.93;
      mctx.strokeStyle = rgba(p.color, k * 0.8);
      mctx.lineWidth = p.size * k + 1;
      mctx.beginPath();
      mctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      mctx.stroke();
      continue;
    }

    if (p.orbit) {
      p.orbit.a += p.orbit.va * dt;
      p.orbit.r *= 0.999;
      p.x = p.orbit.cx + Math.cos(p.orbit.a) * p.orbit.r;
      p.y = p.orbit.cy + Math.sin(p.orbit.a) * p.orbit.r * 0.6 - (1 - k) * 60;
    } else {
      p.vy += (p.gravity || 0) * dt;
      p.vx *= Math.pow(p.drag || 1, dt * 60);
      p.vy *= Math.pow(p.drag || 1, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    let alpha = k;
    if (p.twinkle) alpha *= 0.6 + 0.4 * Math.sin(p.life * 25);
    const size = p.flame ? p.size * k : p.size;

    // soft glow
    const grad = mctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 3.5);
    grad.addColorStop(0, rgba(p.color, alpha));
    grad.addColorStop(0.4, rgba(p.color, alpha * 0.35));
    grad.addColorStop(1, rgba(p.color, 0));
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(p.x, p.y, size * 3.5, 0, Math.PI * 2);
    mctx.fill();
    // bright core
    mctx.fillStyle = rgba([255, 255, 240], alpha * 0.9);
    mctx.beginPath();
    mctx.arc(p.x, p.y, size * 0.6, 0, Math.PI * 2);
    mctx.fill();
  }
  mctx.globalCompositeOperation = "source-over";
}

function rgba(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, a))})`;
}

// ---------------------------------------------------------------------------
// Bolts (Stupefy / Expelliarmus projectiles) and shields (Protego)
// ---------------------------------------------------------------------------
const bolts = [];
const shields = [];

function fireBolt(x, y, dx, dy, color) {
  const len = Math.hypot(dx, dy) || 1;
  const speed = 1500;
  bolts.push({
    x, y,
    vx: (dx / len) * speed,
    vy: (dy / len) * speed,
    color,
    life: 1.4,
  });
}

function raiseShield(x, y) {
  shields.push({ x, y, r: 30, life: 1.6, maxLife: 1.6 });
}

function updateBoltsAndShields(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // sparking tail
    for (let s = 0; s < 2; s++) trailSpark(b.x, b.y, -b.vx * 0.1, -b.vy * 0.1, b.color);

    let hit = b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20;

    // knock feathers flying
    for (const f of feathers) {
      if (Math.hypot(f.x - b.x, f.y - b.y) < 42) {
        f.vx += b.vx * 0.25;
        f.vy += b.vy * 0.25 - 80;
        f.grabbed = false;
        hit = true;
      }
    }
    // flare candles
    for (const c of candles) {
      if (Math.hypot(c.x - b.x, (c.drawY ?? c.y) - b.y) < 36) {
        flareCandle(c);
        hit = true;
      }
    }

    if (hit) {
      sparkBurst(b.x, b.y, b.color, 36, 340, 0.9);
      shockwave(b.x, b.y, b.color);
      SFX.boltHit(pan(b.x));
      bolts.splice(i, 1);
      continue;
    }

    // bright streaking head
    mctx.globalCompositeOperation = "lighter";
    const grad = mctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 18);
    grad.addColorStop(0, rgba([255, 255, 255], 0.9));
    grad.addColorStop(0.3, rgba(b.color, 0.7));
    grad.addColorStop(1, rgba(b.color, 0));
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(b.x, b.y, 18, 0, Math.PI * 2);
    mctx.fill();
    mctx.globalCompositeOperation = "source-over";
  }

  for (let i = shields.length - 1; i >= 0; i--) {
    const s = shields[i];
    s.life -= dt;
    if (s.life <= 0) { shields.splice(i, 1); continue; }
    const k = s.life / s.maxLife;
    s.r += dt * 220 * k;
    mctx.globalCompositeOperation = "lighter";
    const grad = mctx.createRadialGradient(s.x, s.y, s.r * 0.5, s.x, s.y, s.r);
    grad.addColorStop(0, rgba(COLORS.shield, 0));
    grad.addColorStop(0.85, rgba(COLORS.shield, 0.16 * k));
    grad.addColorStop(1, rgba(COLORS.shield, 0.4 * k));
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    mctx.fill();
    // shimmering rim runes
    mctx.strokeStyle = rgba(COLORS.shield, 0.55 * k);
    mctx.lineWidth = 2;
    mctx.setLineDash([10, 14]);
    mctx.lineDashOffset = performance.now() / 30;
    mctx.beginPath();
    mctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    mctx.stroke();
    mctx.setLineDash([]);
    mctx.globalCompositeOperation = "source-over";
  }
}

// ---------------------------------------------------------------------------
// Feathers (for Wingardium Leviosa) — pinch to grab, point up to levitate
// ---------------------------------------------------------------------------
const feathers = [];
function initFeathers() {
  for (let i = 0; i < 5; i++) {
    feathers.push({
      x: W * (0.15 + Math.random() * 0.7),
      y: H * (0.55 + Math.random() * 0.3),
      vx: 0, vy: 0,
      rot: Math.random() * Math.PI * 2,
      vrot: 0,
      sway: Math.random() * Math.PI * 2,
      size: 26 + Math.random() * 16,
      grabbed: false,
    });
  }
}

function updateFeathers(dt, now) {
  const levitating = state.leviosa || now < state.leviosaUntil;
  for (const f of feathers) {
    f.sway += dt * (1 + Math.random() * 0.3);
    if (f.grabbed && f.grabPoint) {
      // spring toward pinch point
      f.vx += (f.grabPoint.x - f.x) * 14 * dt;
      f.vy += (f.grabPoint.y - f.y) * 14 * dt;
      f.vx *= 0.86; f.vy *= 0.86;
    } else if (levitating) {
      f.vy -= 220 * dt; // rise!
      if (state.leviosaHand) f.vx += (state.leviosaHand.x - f.x) * 0.6 * dt;
      f.vx *= 0.97; f.vy *= 0.95;
      if (Math.random() < dt * 12) trailSpark(f.x, f.y, 0, 0, COLORS.gold);
    } else {
      // gentle fall with sway, like a falling feather
      f.vy += 26 * dt;
      f.vy = Math.min(f.vy, 36);
      f.vx = f.vx * 0.95 + Math.sin(f.sway) * 26 * 0.05 * 60 * dt;
      f.vrot = Math.sin(f.sway) * 0.6;
    }
    f.x += f.vx * dt * (f.grabbed ? 4 : 1);
    f.y += f.vy * dt * (f.grabbed ? 4 : 1);
    f.rot += (f.grabbed ? f.vx * 0.002 : f.vrot * dt);

    // wrap / clamp
    if (f.y > H + 40) { f.y = -30; f.x = W * (0.1 + Math.random() * 0.8); f.vy = 0; }
    if (f.y < -60) f.y = -60;
    f.x = Math.max(-20, Math.min(W + 20, f.x));
  }
}

function drawFeathers() {
  for (const f of feathers) {
    mctx.save();
    mctx.translate(f.x, f.y);
    mctx.rotate(f.rot + Math.sin(f.sway) * 0.25);
    const s = f.size;
    // quill spine
    mctx.strokeStyle = "rgba(225, 218, 200, 0.9)";
    mctx.lineWidth = 1.4;
    mctx.beginPath();
    mctx.moveTo(-s * 0.55, s * 0.5);
    mctx.quadraticCurveTo(0, -s * 0.1, s * 0.55, -s * 0.5);
    mctx.stroke();
    // vane
    mctx.fillStyle = "rgba(238, 233, 220, 0.78)";
    mctx.beginPath();
    mctx.moveTo(-s * 0.45, s * 0.42);
    mctx.quadraticCurveTo(-s * 0.1, -s * 0.55, s * 0.55, -s * 0.5);
    mctx.quadraticCurveTo(s * 0.05, s * 0.05, -s * 0.45, s * 0.42);
    mctx.fill();
    mctx.restore();
    if (f.grabbed) {
      mctx.strokeStyle = "rgba(255, 214, 110, 0.5)";
      mctx.lineWidth = 1;
      mctx.beginPath();
      mctx.arc(f.x, f.y, f.size * 0.9, 0, Math.PI * 2);
      mctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------
// Spell casting
// ---------------------------------------------------------------------------
const SPELLS = {
  lumos:        { name: "Lumos",              sub: "light floods the grounds" },
  nox:          { name: "Nox",                sub: "darkness falls" },
  patronum:     { name: "Expecto Patronum",   sub: "a silver guardian answers" },
  leviosa:      { name: "Wingardium Leviosa", sub: "swish and flick…" },
  expelliarmus: { name: "Expelliarmus",       sub: "the scarlet charm strikes" },
  incendio:     { name: "Incendio",           sub: "fire blooms at your fingertips" },
  protego:      { name: "Protego",            sub: "a shield of light surrounds you" },
  stupefy:      { name: "Stupefy",            sub: "a stunning bolt streaks away" },
  avada:        { name: "Avada Kedavra",      sub: "…you-know-which curse" },
};

const GESTURE_TO_SPELL = {
  Open_Palm: "lumos",
  Closed_Fist: "nox",
  Victory: "patronum",
  Pointing_Up: "leviosa",
  Thumb_Up: "expelliarmus",
  ILoveYou: "incendio",
};

let announceTimer = null;
function announce(spell) {
  spellNameEl.textContent = spell.name;
  spellSubEl.textContent = spell.sub;
  spellNameEl.classList.remove("show");
  spellSubEl.classList.remove("show");
  void spellNameEl.offsetWidth; // restart CSS animation
  spellNameEl.classList.add("show");
  spellSubEl.classList.add("show");
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    spellNameEl.classList.remove("show");
    spellSubEl.classList.remove("show");
  }, 2500);
}

// opts: {dir: {x, y}} for aimed spells
function castSpell(id, x, y, opts = {}) {
  const spell = SPELLS[id];
  if (!spell) return;
  announce(spell);
  const p = pan(x);
  switch (id) {
    case "lumos":
      state.lightTarget = 1;
      shockwave(x, y, COLORS.gold);
      sparkBurst(x, y, COLORS.gold, 60, 360, 1.3);
      SFX.lumos(p);
      break;
    case "nox":
      state.lightTarget = -1;
      shockwave(x, y, [60, 60, 110]);
      SFX.nox(p);
      break;
    case "patronum":
      state.patronusUntil = performance.now() + 3500;
      patronusBurst(x, y);
      SFX.patronus(p);
      break;
    case "leviosa":
      state.leviosaUntil = performance.now() + 2200;
      state.leviosaHand = { x, y: y - 80 };
      sparkBurst(x, y, COLORS.gold, 30, 200, 1);
      for (const f of feathers) f.vy -= 120; // feathers leap
      SFX.leviosa(p);
      break;
    case "expelliarmus":
      shockwave(x, y, COLORS.scarlet);
      sparkBurst(x, y, COLORS.scarlet, 70, 450, 1.1);
      SFX.expelliarmus(p);
      break;
    case "incendio":
      sparkBurst(x, y, COLORS.flame, 40, 260, 0.9);
      SFX.incendio(p);
      break;
    case "protego":
      raiseShield(x, y);
      sparkBurst(x, y, COLORS.shield, 26, 180, 0.8);
      SFX.protego(p);
      break;
    case "stupefy": {
      const dir = opts.dir || { x: 0, y: -1 };
      fireBolt(x, y, dir.x, dir.y, COLORS.scarlet);
      SFX.stupefy(p);
      break;
    }
    case "avada":
      state.flash = { color: COLORS.green, a: 0.85 };
      sparkBurst(x, y, COLORS.green, 90, 500, 1.2);
      shockwave(x, y, COLORS.green);
      state.lightTarget = -0.6;
      SFX.avada(p);
      break;
  }
}

// ---------------------------------------------------------------------------
// The wand — visible, and waveable. Flicks and circles cast spells.
// ---------------------------------------------------------------------------
const wand = { x: 0, y: 0, angle: -Math.PI / 3, visible: false, lastSeen: 0 };

function updateWand(x, y, vx, vy, now) {
  wand.x = x;
  wand.y = y;
  wand.visible = true;
  wand.lastSeen = now;
  const speed = Math.hypot(vx, vy);
  if (speed > 120) {
    const target = Math.atan2(vy, vx);
    let d = target - wand.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    wand.angle += d * 0.18;
  }
}

function drawWand(now) {
  if (!wand.visible) return;
  if (now - wand.lastSeen > 350) { wand.visible = false; return; }
  const len = 96;
  const a = wand.angle;
  const tipX = wand.x, tipY = wand.y;
  const baseX = tipX - Math.cos(a) * len;
  const baseY = tipY - Math.sin(a) * len;
  const midX = tipX - Math.cos(a) * len * 0.62;
  const midY = tipY - Math.sin(a) * len * 0.62;

  // handle (thicker, darker)
  mctx.strokeStyle = "#2a1a0e";
  mctx.lineCap = "round";
  mctx.lineWidth = 7;
  mctx.beginPath();
  mctx.moveTo(baseX, baseY);
  mctx.lineTo(midX, midY);
  mctx.stroke();
  // shaft (tapered, lighter)
  mctx.strokeStyle = "#5a3b1e";
  mctx.lineWidth = 4;
  mctx.beginPath();
  mctx.moveTo(midX, midY);
  mctx.lineTo(tipX, tipY);
  mctx.stroke();
  mctx.strokeStyle = "#7a522c";
  mctx.lineWidth = 1.5;
  mctx.beginPath();
  mctx.moveTo(midX, midY);
  mctx.lineTo(tipX, tipY);
  mctx.stroke();

  // glowing tip
  const silver = now < state.patronusUntil;
  const c = silver ? COLORS.silver : COLORS.gold;
  mctx.globalCompositeOperation = "lighter";
  const g = mctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 16);
  g.addColorStop(0, rgba([255, 255, 240], 0.9));
  g.addColorStop(0.3, rgba(c, 0.5));
  g.addColorStop(1, rgba(c, 0));
  mctx.fillStyle = g;
  mctx.beginPath();
  mctx.arc(tipX, tipY, 16, 0, Math.PI * 2);
  mctx.fill();
  mctx.globalCompositeOperation = "source-over";
}

// --- wand-motion recognition: flicks and circles -------------------------
// Each input source (a pointer, a tracked hand) gets its own motion tracker.
function makeMotionTracker() {
  return { pts: [], lastFlick: 0, lastCircle: 0 };
}

function trackMotion(m, x, y, now) {
  m.pts.push({ x, y, t: now });
  while (m.pts.length && now - m.pts[0].t > 1400) m.pts.shift();
  detectFlick(m, now);
  detectCircle(m, now);
}

function detectFlick(m, now) {
  if (now - m.lastFlick < 900) return;
  const recent = m.pts.filter((p) => now - p.t <= 140);
  if (recent.length < 3) return;
  const a = recent[0], b = recent[recent.length - 1];
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const dtms = b.t - a.t;
  if (dtms <= 0) return;
  const speed = (dist / dtms) * 1000;
  if (speed < 2300) return;
  // straightness: chord length vs path length
  let path = 0;
  for (let i = 1; i < recent.length; i++) {
    path += Math.hypot(recent[i].x - recent[i - 1].x, recent[i].y - recent[i - 1].y);
  }
  if (dist / path < 0.78) return;

  m.lastFlick = now;
  m.lastCircle = now; // a flick shouldn't also complete a circle
  m.pts.length = 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dy < 0 && Math.abs(dy) > Math.abs(dx) * 1.2) {
    // sharp upward flick — swish and flick!
    castSpell("leviosa", b.x, b.y);
  } else {
    castSpell("stupefy", b.x, b.y, { dir: { x: dx, y: dy } });
  }
}

function detectCircle(m, now) {
  if (now - m.lastCircle < 1600) return;
  const pts = m.pts;
  if (pts.length < 10) return;
  // total signed turning angle along the path
  let turn = 0;
  let prevAngle = null;
  let path = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
    const seg = Math.hypot(dx, dy);
    if (seg < 3) continue;
    path += seg;
    const ang = Math.atan2(dy, dx);
    if (prevAngle !== null) {
      let d = ang - prevAngle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += d;
    }
    prevAngle = ang;
  }
  if (Math.abs(turn) < Math.PI * 1.65 || path < 180) return;
  // loop closure: end near start relative to size
  const a = pts[0], b = pts[pts.length - 1];
  if (Math.hypot(b.x - a.x, b.y - a.y) > path / 3) return;

  m.lastCircle = now;
  m.lastFlick = now;
  // centre of the traced circle
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  cx /= pts.length; cy /= pts.length;
  m.pts.length = 0;
  castSpell("protego", cx, cy);
}

// ---------------------------------------------------------------------------
// Touch / mouse wand
// ---------------------------------------------------------------------------
const pointers = new Map(); // pointerId -> {x, y, px, py, motion}

magicCanvas.addEventListener("pointerdown", (e) => {
  if (!state.started) return;
  SFX.ensure();
  pointers.set(e.pointerId, {
    x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY,
    motion: makeMotionTracker(),
  });
  sparkBurst(e.clientX, e.clientY, COLORS.gold, 22, 240, 0.9);
  SFX.sparkle(pan(e.clientX), 2);
  updateWand(e.clientX, e.clientY, 0, 0, performance.now());

  // tap a candle to make it flare
  for (const c of candles) {
    if (Math.hypot(c.x - e.clientX, (c.drawY ?? c.y) - e.clientY) < 40) flareCandle(c);
  }
  // touch-grab feathers
  for (const f of feathers) {
    if (Math.hypot(f.x - e.clientX, f.y - e.clientY) < 50) {
      f.grabbed = true;
      f.grabPoint = { x: e.clientX, y: e.clientY };
      f.pointerId = e.pointerId;
      SFX.grab(pan(e.clientX));
    }
  }
});
magicCanvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const now = performance.now();
  p.px = p.x; p.py = p.y;
  p.x = e.clientX; p.y = e.clientY;
  const vx = (p.x - p.px) * 60, vy = (p.y - p.py) * 60;
  const speed = Math.hypot(vx, vy);
  updateWand(p.x, p.y, vx, vy, now);
  trackMotion(p.motion, p.x, p.y, now);
  if (speed > 900) SFX.whoosh(speed, pan(p.x));
  else SFX.sparkle(pan(p.x), Math.min(1, speed / 800));
  const steps = Math.min(6, Math.ceil(Math.hypot(p.x - p.px, p.y - p.py) / 8) || 1);
  for (let i = 0; i < steps; i++) {
    const tt = i / steps;
    trailSpark(p.px + (p.x - p.px) * tt, p.py + (p.y - p.py) * tt, vx, vy,
      now < state.patronusUntil ? COLORS.silver : COLORS.gold);
  }
  for (const f of feathers) {
    if (f.grabbed && f.pointerId === e.pointerId) f.grabPoint = { x: p.x, y: p.y };
  }
});
function releasePointer(e) {
  pointers.delete(e.pointerId);
  for (const f of feathers) {
    if (f.pointerId === e.pointerId) { f.grabbed = false; f.pointerId = null; }
  }
}
magicCanvas.addEventListener("pointerup", releasePointer);
magicCanvas.addEventListener("pointercancel", releasePointer);

// ---------------------------------------------------------------------------
// MediaPipe hands
// ---------------------------------------------------------------------------
let recognizer = null;
let lastVideoTime = -1;
const hands = []; // per-hand persistent tracking state
const PINCH_ON = 0.055, PINCH_OFF = 0.085;

async function initRecognizer() {
  const { GestureRecognizer, FilesetResolver } = await import(MEDIAPIPE_CDN);
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_CDN + "/wasm");
  recognizer = await GestureRecognizer.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  await new Promise((res) => (video.onloadedmetadata = res));
  await video.play();
  camCanvas.width = video.videoWidth;
  camCanvas.height = video.videoHeight;
  state.cameraOn = true;
  camPreview.classList.remove("hidden");
}

function toScreen(lm) {
  // video is mirrored for the user
  return { x: (1 - lm.x) * W, y: lm.y * H };
}

const GESTURE_HOLD = 0.18; // seconds a gesture must persist before casting
const RECAST_COOLDOWN = 1.4;

function processHands(now, dt) {
  if (!recognizer || !state.cameraOn || video.readyState < 2) return;
  if (video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;

  let result;
  try {
    result = recognizer.recognizeForVideo(video, now);
  } catch {
    return;
  }

  const n = result.landmarks ? result.landmarks.length : 0;
  hands.length = n;
  state.leviosa = false;
  if (now > state.leviosaUntil) state.leviosaHand = null;

  for (let i = 0; i < n; i++) {
    const lms = result.landmarks[i];
    const h = (hands[i] ||= {
      gesture: "None", held: 0, lastCast: {}, pinching: false,
      motion: makeMotionTracker(),
    });

    const tip = toScreen(lms[8]);       // index fingertip = wand tip
    const knuckle = toScreen(lms[5]);   // index base — gives the wand its angle
    const thumb = toScreen(lms[4]);
    const palm = toScreen(lms[9]);      // middle-finger MCP ≈ palm centre

    // wand follows the index finger, pointing the way the finger points
    wand.x = tip.x;
    wand.y = tip.y;
    wand.visible = true;
    wand.lastSeen = now;
    const fa = Math.atan2(tip.y - knuckle.y, tip.x - knuckle.x);
    let da = fa - wand.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    wand.angle += da * 0.3;

    // wand trail + whoosh from the fingertip
    if (h.tip) {
      const vx = (tip.x - h.tip.x) / dt, vy = (tip.y - h.tip.y) / dt;
      const speed = Math.hypot(vx, vy);
      if (speed > 900) SFX.whoosh(speed, pan(tip.x));
      else if (speed > 120) SFX.sparkle(pan(tip.x), Math.min(1, speed / 800));
      const count = Math.min(5, 1 + Math.floor(speed / 300));
      for (let s = 0; s < count; s++) {
        trailSpark(
          h.tip.x + (tip.x - h.tip.x) * (s / count),
          h.tip.y + (tip.y - h.tip.y) * (s / count),
          vx, vy,
          now < state.patronusUntil ? COLORS.silver : COLORS.gold
        );
      }
    }
    h.tip = tip;

    // wave the wand: flicks and circles cast spells
    trackMotion(h.motion, tip.x, tip.y, now);

    // pinch (thumb tip ↔ index tip in normalized space) grabs feathers
    const pinchDist = Math.hypot(lms[4].x - lms[8].x, lms[4].y - lms[8].y);
    const pinchPoint = { x: (tip.x + thumb.x) / 2, y: (tip.y + thumb.y) / 2 };
    if (!h.pinching && pinchDist < PINCH_ON) {
      h.pinching = true;
      let nearest = null, best = 90;
      for (const f of feathers) {
        const d = Math.hypot(f.x - pinchPoint.x, f.y - pinchPoint.y);
        if (d < best) { best = d; nearest = f; }
      }
      if (nearest) {
        nearest.grabbed = true;
        nearest.hand = h;
        sparkBurst(pinchPoint.x, pinchPoint.y, COLORS.gold, 10, 120, 0.5);
        SFX.grab(pan(pinchPoint.x));
      }
    } else if (h.pinching && pinchDist > PINCH_OFF) {
      h.pinching = false;
      for (const f of feathers) if (f.hand === h) { f.grabbed = false; f.hand = null; }
    }
    for (const f of feathers) if (f.hand === h && f.grabbed) f.grabPoint = pinchPoint;

    // gesture recognition → spells
    const g = result.gestures?.[i]?.[0];
    const name = g && g.score > 0.55 ? g.categoryName : "None";

    if (name === h.gesture) {
      h.held += dt;
    } else {
      h.gesture = name;
      h.held = 0;
      h.castedThisHold = false;
    }

    const spellId = GESTURE_TO_SPELL[name];
    const t = now / 1000;
    if (
      spellId &&
      h.held >= GESTURE_HOLD &&
      !h.castedThisHold &&
      (!h.lastCast[spellId] || t - h.lastCast[spellId] > RECAST_COOLDOWN)
    ) {
      h.lastCast[spellId] = t;
      h.castedThisHold = true;
      castSpell(spellId, palm.x, palm.y);
    }

    // continuous effects while gesture is held
    if (name === "Pointing_Up") {
      state.leviosa = true;
      state.leviosaHand = tip;
    } else if (name === "ILoveYou") {
      flameJet(tip.x, tip.y);
      SFX.crackle(pan(tip.x));
    } else if (name === "Open_Palm") {
      state.lightTarget = 1;
    } else if (name === "Closed_Fist") {
      state.lightTarget = -1;
    }
  }

  drawCamPreview(result);
}

const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17],
];

function drawCamPreview(result) {
  if (camPreview.classList.contains("hidden")) return;
  const cw = camCanvas.width, ch = camCanvas.height;
  camCtx.drawImage(video, 0, 0, cw, ch);
  camCtx.fillStyle = "rgba(5, 4, 14, 0.45)";
  camCtx.fillRect(0, 0, cw, ch);
  if (!result.landmarks) return;
  for (const lms of result.landmarks) {
    camCtx.strokeStyle = "rgba(255, 214, 110, 0.85)";
    camCtx.lineWidth = 2;
    for (const [a, b] of HAND_CONNECTIONS) {
      camCtx.beginPath();
      camCtx.moveTo(lms[a].x * cw, lms[a].y * ch);
      camCtx.lineTo(lms[b].x * cw, lms[b].y * ch);
      camCtx.stroke();
    }
    camCtx.fillStyle = "#ffd86b";
    for (const lm of lms) {
      camCtx.beginPath();
      camCtx.arc(lm.x * cw, lm.y * ch, 2.5, 0, Math.PI * 2);
      camCtx.fill();
    }
  }
}

// ---------------------------------------------------------------------------
// Voice incantations (Web Speech API)
// ---------------------------------------------------------------------------
const VOICE_SPELLS = [
  [/lumos|loomis|luminous/, "lumos"],
  [/\bnox\b|knocks|nocks|gnocch/, "nox"],
  [/patron/, "patronum"],
  [/levios|levio|leviosa|laviosa/, "leviosa"],
  [/expell|expel|spell yarmas/, "expelliarmus"],
  [/incendio|insendio|incendia/, "incendio"],
  [/protego|protago|pro tago|portego/, "protego"],
  [/stupef|stupif|stupid fi|stoopify/, "stupefy"],
  [/avada|kedavra|kadabra|cadabra/, "avada"],
];

let speech = null;
let voiceWanted = false;
const voiceCooldowns = {};

function setVoiceStatus(text, listening) {
  voiceStatusEl.textContent = text;
  voiceStatusEl.classList.toggle("hidden", !text);
  voiceStatusEl.classList.toggle("listening", !!listening);
}

function matchIncantation(transcript) {
  const s = transcript.toLowerCase();
  for (const [re, id] of VOICE_SPELLS) {
    if (re.test(s)) return id;
  }
  return null;
}

function castFromVoice(id) {
  const now = performance.now();
  if (voiceCooldowns[id] && now - voiceCooldowns[id] < 2500) return;
  voiceCooldowns[id] = now;
  // cast from the wand if it's around, otherwise centre-stage
  const x = wand.visible ? wand.x : W / 2;
  const y = wand.visible ? wand.y : H * 0.45;
  const dir = wand.visible
    ? { x: Math.cos(wand.angle), y: Math.sin(wand.angle) }
    : { x: 0, y: -1 };
  castSpell(id, x, y, { dir });
}

function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    setVoiceStatus("This browser cannot hear incantations (no speech recognition)", false);
    setTimeout(() => setVoiceStatus("", false), 4000);
    return false;
  }
  speech = new SR();
  speech.continuous = true;
  speech.interimResults = true;
  speech.lang = "en-US";

  speech.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const text = e.results[i][0].transcript;
      const id = matchIncantation(text);
      // cast on interim results too — the per-spell cooldown prevents repeats
      if (id) castFromVoice(id);
      if (e.results[i].isFinal) {
        setVoiceStatus(`🎙 “${text.trim()}”`, true);
        setTimeout(() => { if (state.voiceOn) setVoiceStatus("🎙 listening for incantations…", true); }, 2000);
      }
    }
  };
  speech.onend = () => {
    // Chrome stops recognition periodically — restart while enabled
    if (voiceWanted) {
      try { speech.start(); } catch { /* already starting */ }
    }
  };
  speech.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      voiceWanted = false;
      state.voiceOn = false;
      document.getElementById("toggleVoice").classList.remove("active");
      setVoiceStatus("The castle cannot hear you (microphone blocked)", false);
      setTimeout(() => setVoiceStatus("", false), 4000);
    }
  };

  try {
    speech.start();
  } catch {
    return false;
  }
  return true;
}

function toggleVoice() {
  const btn = document.getElementById("toggleVoice");
  if (state.voiceOn) {
    voiceWanted = false;
    state.voiceOn = false;
    if (speech) try { speech.stop(); } catch { /* noop */ }
    btn.classList.remove("active");
    setVoiceStatus("", false);
  } else {
    voiceWanted = true;
    if (startVoice()) {
      state.voiceOn = true;
      btn.classList.add("active");
      setVoiceStatus("🎙 listening for incantations…", true);
    }
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const t = now / 1000;

  // ease light level; Lumos/Nox slowly fade back to night
  state.light += (state.lightTarget - state.light) * Math.min(1, dt * 3);
  state.lightTarget *= Math.pow(0.985, dt * 60);

  drawScene(t, dt);
  processHands(now, dt);
  updateFeathers(dt, now);
  updateAndDrawParticles(dt);
  updateBoltsAndShields(dt);
  drawFeathers();
  drawWand(now);

  // full-screen spell flash (Avada Kedavra)
  if (state.flash) {
    state.flash.a -= dt * 1.6;
    if (state.flash.a <= 0) {
      state.flash = null;
    } else {
      mctx.fillStyle = rgba(state.flash.color, state.flash.a * 0.55);
      mctx.fillRect(0, 0, W, H);
    }
  }

  // ambient drifting motes
  if (state.started && Math.random() < dt * 8) {
    spawn({
      x: Math.random() * W, y: H + 10,
      vx: (Math.random() - 0.5) * 12, vy: -14 - Math.random() * 22,
      life: 4 + Math.random() * 4, maxLife: 8,
      size: 0.8 + Math.random() * 1.4,
      color: COLORS.gold, drag: 1, gravity: 0, twinkle: true,
    });
  }

  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function begin() {
  state.started = true;
  intro.classList.add("fading");
  hud.classList.remove("hidden");
  SFX.ensure();
  SFX.startAmbient();
  setTimeout(() => intro.classList.add("hidden"), 900);
}

document.getElementById("startTouch").addEventListener("click", begin);

document.getElementById("startCamera").addEventListener("click", async () => {
  if (state.cameraOn) { begin(); return; } // resuming from the spellbook
  camErrorEl.classList.add("hidden");
  loadingEl.classList.remove("hidden");
  try {
    await Promise.all([initRecognizer(), startCamera()]);
    begin();
  } catch (err) {
    camErrorEl.textContent =
      "The Scrying Glass refused to open (" + (err.message || err) +
      "). You can still cast with touch.";
    camErrorEl.classList.remove("hidden");
  } finally {
    loadingEl.classList.add("hidden");
  }
});

document.getElementById("toggleCam").addEventListener("click", () => {
  camPreview.classList.toggle("hidden");
});
document.getElementById("toggleVoice").addEventListener("click", () => {
  SFX.ensure();
  toggleVoice();
});
document.getElementById("toggleSound").addEventListener("click", (e) => {
  SFX.ensure();
  SFX.setMuted(!SFX.muted);
  e.currentTarget.textContent = SFX.muted ? "🔇" : "🔊";
  e.currentTarget.classList.toggle("active", !SFX.muted);
});
document.getElementById("showHelp").addEventListener("click", () => {
  intro.classList.remove("hidden", "fading");
  state.started = false;
  document.getElementById("startCamera").textContent =
    state.cameraOn ? "⚡ Resume Spellcasting" : "⚡ Begin Spellcasting";
});

resize();
initCandles();
initFeathers();
requestAnimationFrame(frame);
