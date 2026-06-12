// The Wandless Wizard — Harry Potter themed gesture magic
// MediaPipe GestureRecognizer turns your hand into a wand; touch/mouse works too.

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
  leviosa: false,    // feathers rise while true
  leviosaHand: null, // {x, y} attraction point
  patronusUntil: 0,
  started: false,
  cameraOn: false,
};

const COLORS = {
  gold: [255, 214, 110],
  ember: [255, 150, 40],
  silver: [185, 220, 245],
  scarlet: [220, 40, 40],
  flame: [255, 110, 20],
  green: [120, 255, 140],
};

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
    });
  }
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
    const y = c.y + Math.sin(c.bob) * 8;
    // candle body
    sctx.fillStyle = `rgba(232, 222, 200, ${0.85 * candleA})`;
    sctx.fillRect(c.x - 2.5, y, 5, c.len);
    if (candleA > 0.05) {
      // flame glow
      const fr = 16 + Math.sin(c.flicker) * 3;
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
      sctx.ellipse(c.x, y - 6, 2.2, 4.5 + Math.sin(c.flicker) * 1.2, 0, 0, Math.PI * 2);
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

function updateFeathers(dt, t) {
  for (const f of feathers) {
    f.sway += dt * (1 + Math.random() * 0.3);
    if (f.grabbed && f.grabPoint) {
      // spring toward pinch point
      f.vx += (f.grabPoint.x - f.x) * 14 * dt;
      f.vy += (f.grabPoint.y - f.y) * 14 * dt;
      f.vx *= 0.86; f.vy *= 0.86;
    } else if (state.leviosa) {
      f.vy -= 220 * dt; // rise!
      if (state.leviosaHand) f.vx += (state.leviosaHand.x - f.x) * 0.6 * dt;
      f.vx *= 0.97; f.vy *= 0.95;
      if (Math.random() < dt * 12) trailSpark(f.x, f.y, 0, 0, COLORS.gold);
    } else {
      // gentle fall with sway, like a falling feather
      f.vy += 26 * dt;
      f.vy = Math.min(f.vy, 36);
      f.vx = Math.sin(f.sway) * 26;
      f.vrot = Math.sin(f.sway) * 0.6;
    }
    f.x += f.vx * dt * (f.grabbed || state.leviosa ? 1 : 0.9) * (f.grabbed ? 4 : 1);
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
  Open_Palm:   { name: "Lumos",              sub: "light floods the grounds" },
  Closed_Fist: { name: "Nox",                sub: "darkness falls" },
  Victory:     { name: "Expecto Patronum",   sub: "a silver guardian answers" },
  Pointing_Up: { name: "Wingardium Leviosa", sub: "swish and flick…" },
  Thumb_Up:    { name: "Expelliarmus",       sub: "the scarlet charm strikes" },
  ILoveYou:    { name: "Incendio",           sub: "fire blooms at your fingertips" },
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

function castSpell(gesture, x, y) {
  const spell = SPELLS[gesture];
  if (!spell) return;
  announce(spell);
  switch (gesture) {
    case "Open_Palm":
      state.lightTarget = 1;
      shockwave(x, y, COLORS.gold);
      sparkBurst(x, y, COLORS.gold, 60, 360, 1.3);
      break;
    case "Closed_Fist":
      state.lightTarget = -1;
      shockwave(x, y, [60, 60, 110]);
      break;
    case "Victory":
      state.patronusUntil = performance.now() + 3500;
      patronusBurst(x, y);
      break;
    case "Pointing_Up":
      sparkBurst(x, y, COLORS.gold, 30, 200, 1);
      break;
    case "Thumb_Up":
      shockwave(x, y, COLORS.scarlet);
      sparkBurst(x, y, COLORS.scarlet, 70, 450, 1.1);
      break;
    case "ILoveYou":
      sparkBurst(x, y, COLORS.flame, 40, 260, 0.9);
      break;
  }
}

// ---------------------------------------------------------------------------
// Touch / mouse wand
// ---------------------------------------------------------------------------
const pointers = new Map(); // pointerId -> {x, y, px, py}

magicCanvas.addEventListener("pointerdown", (e) => {
  if (!state.started) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY });
  sparkBurst(e.clientX, e.clientY, COLORS.gold, 22, 240, 0.9);
  // pinch-free touch grab of feathers
  for (const f of feathers) {
    if (Math.hypot(f.x - e.clientX, f.y - e.clientY) < 50) {
      f.grabbed = true;
      f.grabPoint = { x: e.clientX, y: e.clientY };
      f.pointerId = e.pointerId;
    }
  }
});
magicCanvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.px = p.x; p.py = p.y;
  p.x = e.clientX; p.y = e.clientY;
  const vx = (p.x - p.px) * 60, vy = (p.y - p.py) * 60;
  const steps = Math.min(6, Math.ceil(Math.hypot(p.x - p.px, p.y - p.py) / 8) || 1);
  for (let i = 0; i < steps; i++) {
    const tt = i / steps;
    trailSpark(p.px + (p.x - p.px) * tt, p.py + (p.y - p.py) * tt, vx, vy);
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
const hands = []; // per-hand: {gesture, sinceGesture, tip:{x,y}, ptip, pinch}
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
  state.leviosaHand = null;

  for (let i = 0; i < n; i++) {
    const lms = result.landmarks[i];
    const h = (hands[i] ||= { gesture: "None", held: 0, lastCast: {}, pinching: false });

    const tip = toScreen(lms[8]);       // index fingertip = wand tip
    const thumb = toScreen(lms[4]);
    const palm = toScreen(lms[9]);      // middle-finger MCP ≈ palm centre

    // wand trail from the fingertip
    if (h.tip) {
      const vx = (tip.x - h.tip.x) / dt, vy = (tip.y - h.tip.y) / dt;
      const speed = Math.hypot(vx, vy);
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

    const t = now / 1000;
    if (
      name !== "None" &&
      SPELLS[name] &&
      h.held >= GESTURE_HOLD &&
      !h.castedThisHold &&
      (!h.lastCast[name] || t - h.lastCast[name] > RECAST_COOLDOWN)
    ) {
      h.lastCast[name] = t;
      h.castedThisHold = true;
      castSpell(name, palm.x, palm.y);
    }

    // continuous effects while gesture is held
    if (name === "Pointing_Up") {
      state.leviosa = true;
      state.leviosaHand = tip;
    } else if (name === "ILoveYou") {
      flameJet(tip.x, tip.y);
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
  updateFeathers(dt, t);
  updateAndDrawParticles(dt);
  drawFeathers();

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
