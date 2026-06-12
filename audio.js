// Synthesized sound effects via Web Audio — no audio assets required.
// Everything is built from oscillators and filtered noise so the site
// stays a zero-dependency static page.

class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this._noiseBuf = null;
    this._last = {}; // throttle timestamps per sound name
    this._ambient = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
    }
  }

  _throttled(name, ms) {
    const now = performance.now();
    if (this._last[name] && now - this._last[name] < ms) return true;
    this._last[name] = now;
    return false;
  }

  get noiseBuffer() {
    if (!this._noiseBuf) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noiseBuf = buf;
    }
    return this._noiseBuf;
  }

  _out(pan) {
    // pan in [-1, 1]; returns the node chain head to connect sources into
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(this.master);
      return p;
    }
    return this.master;
  }

  tone({ freq = 440, end = freq, type = "sine", dur = 0.4, gain = 0.2,
         attack = 0.01, when = 0, pan = 0 }) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (end !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this._out(pan));
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.4, gain = 0.2, filter = "bandpass", freq = 1000, end = freq,
          q = 1, attack = 0.01, when = 0, pan = 0 }) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t0);
    if (end !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(40, end), t0 + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this._out(pan));
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // ---- continuous-ish textures (throttled) ----

  sparkle(pan = 0, intensity = 1) {
    if (!this.ctx || this._throttled("sparkle", 75)) return;
    this.tone({
      freq: 1400 + Math.random() * 2200, type: "triangle",
      dur: 0.12 + Math.random() * 0.1, gain: 0.045 * intensity, pan,
    });
  }

  whoosh(speed, pan = 0) {
    if (this._throttled("whoosh", 260)) return;
    const k = Math.min(1, speed / 3000);
    this.noise({
      dur: 0.3 + k * 0.2, gain: 0.05 + k * 0.16,
      freq: 250 + k * 300, end: 1400 + k * 900, q: 1.6, attack: 0.05, pan,
    });
  }

  crackle(pan = 0) {
    if (this._throttled("crackle", 90)) return;
    for (let i = 0; i < 3; i++) {
      this.noise({
        dur: 0.05 + Math.random() * 0.06, gain: 0.08,
        filter: "lowpass", freq: 500 + Math.random() * 2500,
        when: Math.random() * 0.08, pan,
      });
    }
  }

  // ---- spell one-shots ----

  lumos(pan = 0) {
    this.tone({ freq: 320, end: 980, dur: 0.7, gain: 0.18, attack: 0.05, pan });
    for (let i = 0; i < 4; i++) {
      this.tone({
        freq: 1200 + i * 420, type: "sine", dur: 0.9, gain: 0.05,
        attack: 0.15, when: 0.12 + i * 0.07, pan,
      });
    }
  }

  nox(pan = 0) {
    this.tone({ freq: 240, end: 55, dur: 1.0, gain: 0.2, attack: 0.03, pan });
    this.noise({ dur: 0.8, gain: 0.1, filter: "lowpass", freq: 700, end: 90, attack: 0.04, pan });
  }

  patronus(pan = 0) {
    // luminous slow chord: A3, E4, A4, C#5
    const notes = [220, 329.6, 440, 554.4];
    notes.forEach((f, i) =>
      this.tone({ freq: f, dur: 2.4, gain: 0.07, attack: 0.5, when: i * 0.09, pan })
    );
    this.tone({ freq: 1760, end: 2640, dur: 1.8, gain: 0.03, attack: 0.6, when: 0.3, pan });
    this.noise({ dur: 2.2, gain: 0.04, freq: 3000, end: 6000, q: 0.7, attack: 0.7, pan });
  }

  leviosa(pan = 0) {
    // rising harp-like arpeggio — swish and flick!
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone({ freq: f, type: "triangle", dur: 0.5, gain: 0.09, when: i * 0.09, pan })
    );
  }

  expelliarmus(pan = 0) {
    this.tone({ freq: 950, end: 140, type: "sawtooth", dur: 0.28, gain: 0.16, pan });
    this.noise({ dur: 0.35, gain: 0.18, freq: 2400, end: 300, q: 2, pan });
  }

  incendio(pan = 0) {
    this.noise({ dur: 0.6, gain: 0.16, filter: "lowpass", freq: 1800, end: 400, attack: 0.03, pan });
    this.crackle(pan);
  }

  protego(pan = 0) {
    // glassy shield shimmer with a reverse-swell underneath
    this.tone({ freq: 1244, dur: 0.8, gain: 0.08, attack: 0.01, pan });
    this.tone({ freq: 1865, dur: 0.9, gain: 0.05, attack: 0.01, when: 0.04, pan });
    this.noise({ dur: 0.7, gain: 0.08, freq: 800, end: 4200, q: 3, attack: 0.35, pan });
  }

  stupefy(pan = 0) {
    this.tone({ freq: 700, end: 110, type: "square", dur: 0.2, gain: 0.12, pan });
    this.noise({ dur: 0.18, gain: 0.14, freq: 1800, end: 250, q: 1.5, pan });
  }

  boltHit(pan = 0) {
    this.noise({ dur: 0.3, gain: 0.16, filter: "lowpass", freq: 2500, end: 200, pan });
    this.tone({ freq: 300, end: 70, dur: 0.3, gain: 0.1, pan });
  }

  avada(pan = 0) {
    this.tone({ freq: 55, type: "sawtooth", dur: 1.4, gain: 0.16, attack: 0.02, pan });
    this.tone({ freq: 82.4, type: "sawtooth", dur: 1.4, gain: 0.12, attack: 0.02, pan });
    this.noise({ dur: 1.1, gain: 0.16, freq: 350, end: 60, q: 1, attack: 0.02, pan });
    this.noise({ dur: 0.5, gain: 0.12, freq: 5000, end: 800, q: 0.5, pan });
  }

  grab(pan = 0) {
    this.tone({ freq: 660, end: 880, type: "triangle", dur: 0.15, gain: 0.07, pan });
  }

  // ---- ambient night wind ----

  startAmbient() {
    if (!this.ensure() || this._ambient) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 320;
    const g = this.ctx.createGain();
    g.gain.value = 0.025;
    // slow wind swell
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.014;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    lfo.start();
    this._ambient = { src, lfo };
  }
}

export const SFX = new Sfx();
