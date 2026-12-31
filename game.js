'use strict';
/*
 * Nature Jump – gemütlicher Vertical-Platformer
 * Aufbau: 1 Konstanten · 2 Helfer · 3 Audio · 4 Zustand · 5 Partikel · 6 Levelgenerator
 *         7 Physik · 8 Hintergrund · 9 Objekte · 10 Figur · 11 Render · 12 Garten (Spielstand, Quests)
 *         13 UI/Eingabe · 14 Loop
 *
 * Koordinaten: Die Welt ist immer 420 Einheiten breit, y zeigt nach unten, der Boden liegt bei y = 0.
 */

/* ───────────── 1 · Konstanten ───────────── */
const W = 420;
const GRAVITY = 1500;
const JUMP_HEIGHT = 165;
const MUSHROOM_FACTOR = 2.2;                         // 2,2-fache Sprunghöhe
const jumpSpeed = (h) => Math.sqrt(2 * GRAVITY * h);
const MOVE_SPEED = 370;
const DRAG_SPEED = 1100;
// Wie schnell die Figur ihre Zielgeschwindigkeit annimmt (1/s); höher = direkter
const GRIP = { run: 32, turn: 48, stop: 26, drag: 70 };
const DRAG_FOLLOW = 30;                              // wie eng die Figur dem Finger folgt
// Neigen: Tempo, Totzone und Vollausschlag in Grad, Kurve (> 1 = feinfühliger um die Mitte),
// follow = wie schnell die geglättete Neigung dem Sensor folgt (1/s), grip = Beschleunigung (1/s)
const TILT = { speed: 540, dead: 1, full: 11.2, curve: 1.07, follow: 58, grip: 44, upright: 0.265 };
const GROUND_MARGIN = 90;                            // Boden liegt 90 Einheiten über dem unteren Rand
const FLOWER_Y = -230;                               // Startblume, zugleich Nullpunkt der Höhe
const PX_PER_M = 10;
const MAX_STEP = 1 / 120;
const BODY = 19;                                     // halbe Breite der Figur
const DEW_POINTS = 5;
const SUN_POINTS = 15;
const SUN_DEW = 3;                                   // ein Sonnenstrahl zählt wie drei Tautropfen

// Ab welcher Höhe (m) etwas auftaucht
const UNLOCK = { leaf: 60, bud: 120, puff: 160, bee: 200, mushroom: 280, web: 350, bug: 400, chute: 480, vine: 600, butterfly: 2000 };
// Flüge: Tempo nach oben, wie schnell es erreicht wird (1/s) und Dauer (s). Der Schmetterling trägt dreimal so hoch wie die Hummel.
const FLIGHTS = {
  bee: { speed: 640, grip: 5, dur: 2.1 },
  chute: { speed: 390, grip: 4, dur: 2.8 },
  butterfly: { speed: 860, grip: 4, dur: 4.9 },
};
const BUTTERFLY_CHANCE = 0.15;                       // Anteil an allen Flügen ab der Freischalthöhe
// Knospe: Breite geschlossen und offen, Dauer des Aufblühens (s), Höhen der Bonus-Tropfen über der Blüte, Häufigkeit
const BUD = { closed: 46, open: 116, time: 0.35, dew: [64, 106, 146], weight: 0.255 };
// Spinnennetz: Sprunghöhe im Verhältnis zum normalen Sprung, Tiefe und Dauer des Einsinkens (s), Häufigkeit
const WEB = { factor: 2.8, depth: 34, time: 0.28, weight: 0.075 };
// Bestäubungs-Combo: Blüten erhöhen sie, Blatt, Netz, Käfer und Ranke halten sie.
// Holz verzeiht sie einmal, das zweite Holz beendet sie, ebenso die Wiese.
const BLOOMS = ['puff', 'mushroom', 'bud'];
const COMBO_FACTORS = [1, 1, 1.5, 2, 2.5, 3];        // Faktor für Bonuspunkte nach so vielen Blüten
// Abstand zwischen zwei Ranken in Einheiten: ab min möglich, ab max an der nächsten passenden Stelle
const VINE_GAP = { min: 600, max: 2000 };
const TOASTS = [
  [UNLOCK.leaf, 'Treibende Blätter schweben umher'],
  [UNLOCK.bud, 'Knospen blühen auf, wenn du auf ihnen landest'],
  [UNLOCK.puff, 'Pusteblumen tragen dich nur einmal'],
  [220, 'Von Blüte zu Blüte: Deine Bonuspunkte steigen'],
  [UNLOCK.mushroom, 'Pilze katapultieren dich nach oben'],
  [UNLOCK.web, 'Spinnennetze federn: einsinken, zielen, abheben'],
  // Mit drittem Wert: Der Hinweis wartet, bis das erste davon ins Bild kommt
  [UNLOCK.bug, 'Psst, hier schlafen Marienkäfer', 'bug'],
  [UNLOCK.vine, 'Vorsicht, dornige Ranken tragen dich nur einmal', 'vine'],
  [UNLOCK.butterfly, 'Ein seltener Schmetterling! Er trägt dich besonders weit', 'butterfly'],
];

/* ───────────── 2 · Helfer ───────────── */
const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, exp, floor, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = (list) => list[floor(Math.random() * list.length)];
const mod = (v, m) => ((v % m) + m) % m;
/** Reproduzierbarer Pseudozufall 0..1 für die Hintergrundebenen. */
const hash = (n) => mod(sin(n * 127.1 + 311.7) * 43758.5453, 1);
/** Kürzester horizontaler Abstand unter Berücksichtigung des Screen-Wrappings. */
const wrapDx = (a, b) => mod(a - b + W / 2, W) - W / 2;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** Speichern darf scheitern (z. B. im privaten Modus), das Spiel läuft trotzdem. */
const store = {
  get(key) { try { return localStorage.getItem('naturejump.' + key); } catch { return null; } },
  set(key, v) { try { localStorage.setItem('naturejump.' + key, v); } catch { /* egal */ } },
};

/* ───────────── 3 · Audio (komplett synthetisiert) ───────────── */
const audio = {
  ctx: null, out: null, wet: null, noise: null, hum: null,
  muted: store.get('muted') === '1',
  step: 4,
  scale: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24],    // Dur-Pentatonik

  /** Muss aus einer Nutzergeste heraus aufgerufen werden. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      const soft = ctx.createDynamicsCompressor();
      this.out.connect(soft).connect(ctx.destination);

      const length = floor(ctx.sampleRate * 1.8);
      const ir = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < length; i++) d[i] = rand(-1, 1) * (1 - i / length) ** 3;
      }
      const reverb = ctx.createConvolver();
      reverb.buffer = ir;
      this.wet = ctx.createGain();
      this.wet.gain.value = 0.22;
      this.wet.connect(reverb).connect(this.out);

      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = rand(-1, 1);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  },
  get ready() { return this.ctx && this.ctx.state === 'running' && !this.muted; },

  setMuted(m) {
    this.muted = m;
    store.set('muted', m ? '1' : '0');
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  },

  tone({ f, to, type = 'sine', gain = 0.2, attack = 0.004, decay = 0.4, at = 0 }) {
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + decay * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  },
  breath({ f, q = 1, gain = 0.1, decay = 0.2, attack = 0.005 }) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.buffer = this.noise;
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(bp).connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    src.start(t, rand(0.5));
    src.stop(t + attack + decay + 0.05);
  },
  hz: (semi) => 261.63 * 2 ** (semi / 12),

  /** Kalimba: warmer Grundton, kurzer metallischer Oberton, leises Zupfgeräusch. */
  jump() {
    if (!this.ready) return;
    if (combo > 1) this.step = this.melody(combo);
    else this.step = clamp(this.step + pick([-2, -1, 1, 1, 2]), 0, 8);
    this.pluck(this.scale[this.step]);
    if (combo > 3) this.pluck(this.scale[this.step - 2], 0.4);   // zweite Stimme
  },
  /** Tonstufe der Combo: steigt mit jeder Blüte und wiegt sich oben weiter. */
  melody: (n) => (n < 9 ? n + 2 : 8 + (n % 3)),
  pluck(semi, k = 1) {
    const f = this.hz(semi);
    this.tone({ f, gain: 0.26 * k, decay: 0.7 });
    this.tone({ f: f * 2, gain: 0.05 * k, decay: 0.35 });
    this.tone({ f: f * 5.4, gain: 0.035 * k, decay: 0.09, attack: 0.002 });
    this.breath({ f: 1900, q: 2, gain: 0.05 * k, decay: 0.03, attack: 0.001 });
  },
  /** Hölzernes Ploppen. */
  mushroom() {
    if (!this.ready) return;
    this.tone({ f: 420, to: 130, gain: 0.42, decay: 0.24, attack: 0.002 });
    this.tone({ f: 190, to: 520, gain: 0.12, decay: 0.34, type: 'triangle', at: 0.05 });
    this.breath({ f: 750, q: 5, gain: 0.3, decay: 0.05, attack: 0.001 });
  },
  /** Weiches Aufblühen: drei Töne, die ineinander übergehen. */
  bloom() { if (this.ready) [0, 7, 16].forEach((s, i) => this.tone({ f: this.hz(12 + s), gain: 0.1, attack: 0.05, decay: 0.7, at: i * 0.06 })); },
  /** Gezupfter Faden, der beim Einsinken tiefer und beim Abheben höher klingt. */
  web(up) {
    if (!this.ready) return;
    this.tone(up ? { f: 262, to: 523, gain: 0.2, decay: 0.5, type: 'triangle' } : { f: 330, to: 196, gain: 0.16, decay: 0.35, type: 'triangle' });
    if (up) this.tone({ f: 1047, gain: 0.05, decay: 0.6, at: 0.04 });
  },
  chime(chain, sun) {
    if (!this.ready) return;
    const base = 24 + this.scale[min(chain, 6)];
    (sun ? [0, 7, 12] : [0, 7]).forEach((s, i) => {
      const f = this.hz(base + s);
      this.tone({ f, gain: 0.075, decay: 0.9, at: i * 0.07 });
      this.tone({ f: f * 2.76, gain: 0.014, decay: 0.35, at: i * 0.07 });
    });
  },
  /** Kleines Glockenspiel für erfüllte Quests. */
  quest() {
    if (!this.ready) return;
    [12, 16, 19, 24, 28].forEach((s, i) => {
      const f = this.hz(s + 12);
      this.tone({ f, gain: 0.085, decay: 1.3, at: i * 0.11 });
      this.tone({ f: f * 2.76, gain: 0.014, decay: 0.45, at: i * 0.11 });
    });
  },
  /** Aufsteigendes Glockenspiel für Wegmarken, mit jeder Stufe länger. */
  mark(tier) {
    if (!this.ready) return;
    for (let i = 0; i < tier + 4; i++) {
      const f = this.hz(12 + this.scale[i]);
      this.tone({ f, gain: 0.08, decay: 1.2, at: i * 0.09 });
      this.tone({ f: f * 2.76, gain: 0.012, decay: 0.4, at: i * 0.09 });
    }
  },
  puff() { if (this.ready) this.breath({ f: 2600, q: 0.7, gain: 0.07, decay: 0.45, attack: 0.05 }); },
  power() { if (this.ready) [0, 4, 7, 12].forEach((s, i) => this.tone({ f: this.hz(12 + s), gain: 0.12, decay: 0.6, at: i * 0.07 })); },
  bump() {
    if (!this.ready) return;
    this.tone({ f: 210, to: 120, gain: 0.3, decay: 0.3, type: 'triangle' });
    this.tone({ f: 157, to: 95, gain: 0.18, decay: 0.35, at: 0.09 });
  },
  /** Windspiel-Akkord. */
  gameOver() {
    if (!this.ready) return;
    [28, 24, 19, 16, 12, 21].forEach((s, i) => {
      const f = this.hz(s);
      const at = i * 0.16 + rand(0.05);
      this.tone({ f, gain: 0.1, decay: 2.4, at });
      this.tone({ f: f * 2.76, gain: 0.018, decay: 0.9, at });
    });
  },
  /** Leise Tonleiter, die den Schmetterlingsflug begleitet. */
  flutter(n) {
    if (!this.ready) return;
    this.pluck(this.scale[min(n - 1, 10)], 0.45);
    this.breath({ f: 1500, q: 0.8, gain: 0.03, decay: 0.25, attack: 0.08 });
  },
  startHum() {
    if (!this.ready || this.hum) return;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth'; osc.frequency.value = 147;
    lfo.frequency.value = 7; depth.gain.value = 9;
    lp.type = 'lowpass'; lp.frequency.value = 420;
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.09, this.ctx.currentTime, 0.1);
    lfo.connect(depth).connect(osc.frequency);
    osc.connect(lp).connect(g).connect(this.out);
    osc.start(); lfo.start();
    this.hum = { osc, lfo, g };
  },
  stopHum() {
    if (!this.hum) return;
    const { osc, lfo, g } = this.hum;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.08);
    osc.stop(t + 0.5); lfo.stop(t + 0.5);
    this.hum = null;
  },
};

/* ───────────── 4 · Zustand ───────────── */
let H = 700;              // sichtbare Welthöhe, folgt dem Seitenverhältnis
let state = 'menu';       // menu | play | pause | over
let time = 0;             // läuft immer, treibt Animationen
let cam = 0;              // Welt-y der oberen Bildschirmkante
let platforms = [], items = [], hazards = [], particles = [], floaters = [];
let genY = 0, lastMain = null, puffRun = 0, sincePower = 0, sinceVine = 0, greeted = false;   // greeted = sicherer Schmetterling ist gesetzt
let combo = 0, woodHit = false;   // Blüten in Folge; ob die Combo schon einmal Holz berührt hat
let maxClimb = 0, bonus = 0, chain = 0, chainT = 0, toastIndex = 0, overT = 0;
let best = parseInt(store.get('best'), 10) || 0;
let bestAtStart = 0;

const player = {};
const input = { left: false, right: false, last: 0, pointer: null, px: 0, pending: 0 };

const comboFactor = () => COMBO_FACTORS[min(combo, COMBO_FACTORS.length - 1)];
const metres = () => floor(maxClimb / PX_PER_M);
const points = () => metres() + bonus;
const restCam = () => GROUND_MARGIN - H;

function resetWorld() {
  Object.assign(player, {
    x: W / 2, y: FLOWER_Y - 60, vx: 0, vy: 0, face: 1, look: 0,
    sq: 1, sqv: 0, lean: 0, leaf: 0, leafV: 0,
    blink: 0, nextBlink: 2, stun: 0, safe: 0, boost: null, web: null, glide: 0, trail: 0,
  });
  cam = restCam();
  platforms = [makePlatform('flower', W / 2, FLOWER_Y, 96)];
  items = []; hazards = []; floaters = []; marks = [];
  maxClimb = bonus = combo = chain = toastIndex = puffRun = sincePower = 0;
  greeted = false;
  sinceVine = VINE_GAP.max;                           // die erste Ranke kommt bald nach dem Freischalten
  genY = FLOWER_Y;
  lastMain = platforms[0];
}

/* ───────────── 5 · Partikel ───────────── */
const PETALS = ['#E8A598', '#F3C6BC', '#FAF5E8', '#F6D365', '#D98A6C'];
const LEAVES = ['#A8C69F', '#8DB580', '#C3D6A4', '#7FA374'];

function spawn(kind, x, y, n, o = {}) {
  for (let i = 0; i < n && particles.length < 420; i++) {
    const a = o.angle === undefined ? rand(TAU) : o.angle + rand(-1, 1) * (o.spread ?? 0.6);
    const v = rand(o.v0 ?? 20, o.v1 ?? 90);
    const life = rand(o.l0 ?? 0.7, o.l1 ?? 1.5);
    particles.push({
      kind, x: x + rand(-1, 1) * (o.w ?? 6), y: y + rand(-3, 3),
      vx: cos(a) * v, vy: sin(a) * v,
      r: rand(o.r0 ?? 2, o.r1 ?? 4), rot: rand(TAU), vr: rand(-4, 4), ph: rand(TAU),
      life, max: life, c: pick(o.colors ?? PETALS), g: o.g ?? 60,
    });
  }
}

function updateParticles(dt) {
  const drag = exp(-1.8 * dt);
  for (const p of particles) {
    p.life -= dt;
    p.vx *= drag;
    p.vy = p.vy * drag + p.g * dt;
    p.x += (p.vx + sin(time * 2.4 + p.ph) * 16) * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  particles = particles.filter((p) => p.life > 0 && p.y < cam + H + 60);
  for (const f of floaters) { f.t += dt; f.y -= 34 * dt; }
  floaters = floaters.filter((f) => f.t < 0.9);
}

function landingBurst(x, y, type) {
  spawn('dot', x, y, 7, { colors: ['#F6D365', '#FBE7A8', '#FAF5E8'], angle: -PI / 2, spread: 1.4, v0: 30, v1: 110, r0: 1, r1: 2.4, w: 14 });
  if (type === 'web') spawn('dot', x, y, 5, { colors: ['#CFEAF0', '#FFFFFF'], angle: -PI / 2, spread: 1.4, r0: 1, r1: 2.6, w: 30 });
  else if (type === 'leaf') spawn('leaf', x, y, 4, { colors: LEAVES, angle: -PI / 2, spread: 1.5, r0: 3, r1: 5, w: 18 });
  else if (type === 'flower') spawn('petal', x, y, 6, { angle: -PI / 2, spread: 1.4, r0: 3, r1: 5, w: 26 });
  else if (type !== 'puff' && type !== 'mushroom') {
    spawn('leaf', x, y, 3, { colors: LEAVES, angle: -PI / 2, spread: 1.4, r0: 2.5, r1: 4, w: 16 });
    spawn('petal', x, y, 2, { angle: -PI / 2, spread: 1.4, r0: 2.5, r1: 4, w: 16 });
  }
}

/* ───────────── 6 · Levelgenerator ───────────── */
function makePlatform(type, x, y, w) {
  return {
    type, x, y, w, cx: x, amp: 0, speed: 0, ph: rand(TAU),
    dip: 0, dipV: 0, gone: 0, born: time, flip: rand() < 0.5 ? -1 : 1,
    r: Array.from({ length: 6 }, () => Math.random()),
  };
}

function startRun() {
  placeMarks();
  for (const x of [66, W - 66]) platforms.push(makePlatform('log', x, -112, 88));
  fillAhead();
}

function choosePlatform(m) {
  const d = clamp(m / 1400, 0, 1);
  const table = [['log', lerp(1, 0.34, d)]];
  if (m >= UNLOCK.leaf) table.push(['leaf', lerp(0.28, 0.42, d)]);
  if (m >= UNLOCK.bud && lastMain.type !== 'bud') table.push(['bud', BUD.weight]);
  if (m >= UNLOCK.web && lastMain.type !== 'web' && lastMain.type !== 'mushroom') table.push(['web', WEB.weight]);
  if (m >= UNLOCK.puff && puffRun < 2) table.push(['puff', lerp(0.2, 0.36, d)]);
  if (m >= UNLOCK.mushroom && lastMain.type !== 'mushroom') table.push(['mushroom', 0.13]);
  let roll = rand(table.reduce((s, [, w]) => s + w, 0));
  for (const [type, w] of table) if ((roll -= w) <= 0) return type;
  return 'log';
}

/**
 * Erzeugt Plattformen bis knapp über den sichtbaren Bereich. Jede Hauptplattform liegt höchstens
 * 134 Einheiten über der vorherigen (Sprunghöhe 165), der Weg nach oben ist also immer schaffbar.
 */
function fillAhead() {
  while (genY > cam - 260) {
    const prev = lastMain;
    const m0 = (FLOWER_Y - genY) / PX_PER_M;
    const d = clamp(m0 / 1300, 0, 1);
    const gap = rand(lerp(62, 96, d), lerp(94, 134, d));
    genY -= gap;
    const type = choosePlatform(m0);
    const width = type === 'bud' ? BUD.open : type === 'web' ? 96 : type === 'mushroom' ? 74 : type === 'puff' ? 72 : type === 'leaf' ? lerp(90, 74, d) : lerp(98, 72, d) * rand(0.94, 1.08);
    const half = width / 2 + (type === 'web' ? 18 : 8);   // Blätter am Netz ragen über die Landefläche hinaus
    const p = makePlatform(type, rand(half, W - half), genY, width);
    if (type === 'bud') { p.w = BUD.closed; p.room = BUD.open; p.bloom = 0; }
    if (type === 'leaf') {
      p.amp = rand(45, lerp(80, 125, d));
      p.cx = clamp(p.x, half + p.amp, W - half - p.amp);
      p.speed = rand(0.7, lerp(1, 1.5, d));
      p.x = p.cx + sin(p.ph) * p.amp;
    }
    platforms.push(p);
    puffRun = type === 'puff' ? puffRun + 1 : 0;
    lastMain = p;
    sincePower += gap;
    sinceVine += gap;

    // Zusätzliche Äste sorgen unten für Entspannung und werden nach oben hin seltener.
    if (type !== 'leaf' && rand() < lerp(0.5, 0.1, d)) {
      const ex = mod(p.x + W / 2 + rand(-40, 40), W);
      const ew = lerp(90, 72, d);
      if (ex > ew / 2 + 6 && ex < W - ew / 2 - 6 && abs(ex - p.x) > (width + ew) / 2 + 26) {
        platforms.push(makePlatform('log', ex, genY + rand(-14, 14), ew));
      }
    }

    placeExtras(prev, p, gap, m0);
  }
}

function placeExtras(prev, p, gap, m) {
  const still = p.type === 'log' || p.type === 'puff';

  if (!greeted && m >= UNLOCK.butterfly && still) {
    // Der erste Schmetterling ist sicher und zählt nicht für die Abstände der übrigen Flüge
    greeted = true;
    items.push({ kind: 'butterfly', x: p.x, y: p.y - 44, ph: rand(TAU) });
    return;
  }
  if (p.type === 'mushroom' && rand() < 0.75) {
    // Sonnenstrahlen in der langen Flugbahn über dem Pilz
    for (let i = 0; i < 3; i++) items.push({ kind: 'sun', x: p.x, y: p.y - 190 - i * 52, ph: rand(TAU) });
  } else if (sincePower > 4200 && m >= UNLOCK.bee && still && rand() < 0.3) {
    const kind = m >= UNLOCK.butterfly && rand() < BUTTERFLY_CHANCE ? 'butterfly' : m >= UNLOCK.chute && rand() < 0.5 ? 'chute' : 'bee';
    items.push({ kind, x: p.x, y: p.y - 44, ph: rand(TAU) });
    sincePower = 0;
    return;
  } else if (rand() < 0.3) {
    // Tautropfen als Sprungbogen, der einen Umweg verlangt
    const dir = wrapDx(p.x, prev.x) > 0 ? -1 : 1;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n;
      items.push({
        kind: i === n - 1 && rand() < 0.35 ? 'sun' : 'dew',
        x: mod(p.x + dir * (34 + t * 105), W), y: p.y - 28 - sin(t * PI * 0.62) * 86, ph: i * 0.6,
      });
    }
  }

  if (m >= UNLOCK.bug && p.type === 'log' && p.w > 72 && rand() < 0.2) {
    const side = p.flip;
    hazards.push({ kind: 'bug', p, dx: side * (p.w / 2 - 17), x: p.x + side * (p.w / 2 - 17), y: p.y, side, away: 0, ph: rand(TAU) });
  } else if (m >= UNLOCK.vine && gap > 88 && sinceVine > VINE_GAP.min && (sinceVine > VINE_GAP.max || rand() < 0.3)) {
    placeVine(prev, p, gap);
  }
}

/** Setzt eine Ranke an den Rand, an dem sie weder Absprung noch Landung im Weg ist. */
function placeVine(prev, p, gap) {
  const y = p.y + gap * 0.5;
  // Treibende Blätter zählen mit ihrer ganzen Strecke
  const clear = (q, x, room) => (q.amp ? abs(q.cx - x) - q.amp : abs(wrapDx(q.x, x))) > (q.room ?? q.w) / 2 + room;
  const fits = (right) => {
    const x = right ? W - 50 : 50;
    return [p, prev].every((q) => clear(q, x, 50 + BODY)) && platforms.every((q) => abs(q.y - y) > 34 || clear(q, x, 60));
  };
  const first = p.x < W / 2;
  const right = fits(first) ? first : !first;
  if (right !== first && !fits(right)) return;
  hazards.push({ kind: 'vine', x: right ? W - 50 : 50, y, side: right ? 1 : -1, away: 0, ph: rand(TAU), hit: 0 });
  sinceVine = 0;
}

/* ───────────── 7 · Physik ───────────── */
/*
 * Bewegungen werden pro Teilschritt exakt integriert (Parabel bzw. Exponentialkurve) statt mit
 * einfachem Euler. Sprunghöhe und Laufweg sind damit unabhängig von der Bildwiederholrate.
 */
function approach(obj, pos, vel, target, k, h) {
  const e = exp(-k * h);
  const dv = obj[vel] - target;
  obj[pos] += target * h + (dv * (1 - e)) / k;
  obj[vel] = target + dv * e;
}

function step(h) {
  const p = player;
  time += h;

  for (const q of platforms) {
    if (q.type === 'leaf') q.x = q.cx + sin(time * q.speed + q.ph) * q.amp;
    q.dipV += (-260 * q.dip - 13 * q.dipV) * h;
    q.dip += q.dipV * h;
    if (q.gone) q.gone += h;
    if (q.bloom > 0 && q.bloom < 1) { q.bloom = min(1, q.bloom + h / BUD.time); q.w = lerp(BUD.closed, BUD.open, q.bloom); }
  }
  for (const it of items) if (it.rise > 0) { it.rise = max(0, it.rise - h / 0.22); it.y = it.top + it.lift * it.rise ** 2; }
  updateHazards(h);
  animatePlayer(h);
  if (state === 'over') { stepOver(h); return; }

  // Horizontal: Tasten geben eine Zielgeschwindigkeit vor, Ziehen eine Zielstrecke.
  const oldX = p.x;
  let dir = 0;
  if (state === 'play') dir = input.left && input.right ? input.last : (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let want = dir * MOVE_SPEED;
  let grip = !dir ? GRIP.stop : dir * p.vx < 0 ? GRIP.turn : GRIP.run;
  // Geglättet wird hier pro Teilschritt, nicht pro Messwert: So bleibt die Bewegung auch bei
  // unregelmäßig eintreffenden Sensordaten und auf schnellen Displays gleichmäßig.
  tilt.lean += (tilt.target - tilt.lean) * (1 - exp(-TILT.follow * h));
  if (!dir && tilt.active && state === 'play') { want = tiltSpeed(tilt.lean); grip = TILT.grip; }
  else if (!dir && input.pointer !== null && state === 'play') { want = clamp(input.pending * DRAG_FOLLOW, -DRAG_SPEED, DRAG_SPEED); grip = GRIP.drag; }
  if (p.stun > 0) { p.stun -= h; want = p.vx * 0.9; grip = 3; }
  approach(p, 'x', 'vx', want, grip, h);
  const moved = p.x - oldX;
  if (input.pending) input.pending = abs(input.pending) < abs(moved) ? 0 : input.pending - moved;
  if (abs(p.vx) > 30) p.face = p.vx > 0 ? 1 : -1;
  p.x = mod(p.x, W);
  p.safe = max(0, p.safe - h);

  // Vertikal
  const oldY = p.y;
  if (p.boost) stepBoost(h);
  else if (p.web) stepWeb(h);
  else if (p.glide > 0 && p.vy > 0) { p.glide -= h; approach(p, 'y', 'vy', 130, 6, h); }
  else { p.y += p.vy * h + 0.5 * GRAVITY * h * h; p.vy += GRAVITY * h; }

  if (p.vy > 0 && !p.boost && !p.web) land(oldY);
  leaveTrail(h);
  if (state !== 'play') return;

  collect();
  hitHazards(oldY);
  if (state !== 'play') return;

  maxClimb = max(maxClimb, FLOWER_Y - p.y);
  passMarks();
  chainT -= h;
  if (chainT <= 0) chain = 0;

  // Kamera folgt weich und nur nach oben.
  const goal = p.y - H * 0.44;
  if (goal < cam) cam = goal + (cam - goal) * exp(-9 * h);
  fillAhead();
  const floorY = cam + H + 70;
  platforms = platforms.filter((q) => q.y < floorY && q.gone < 0.6);
  items = items.filter((i) => !i.taken && i.y < floorY);
  hazards = hazards.filter((z) => {
    if (z.kind === 'bug' && !z.away && !z.touched && z.y >= floorY) track('bug');   // ausgewichen
    return z.y < floorY && z.away < 2.5;
  });
  track('height', metres(), true);

  if (toastIndex < TOASTS.length) {
    const [from, text, sight] = TOASTS[toastIndex];
    if (metres() >= from && (!sight || [...hazards, ...items].some((z) => z.kind === sight && z.y > cam))) {
      if (hints) showToast(text);
      toastIndex++;
    }
  }
  if (p.y - 44 > cam + H) endRun();
}

function land(oldY) {
  const p = player;
  let hit = null;
  for (const q of platforms) {
    if (q.gone || oldY > q.y || p.y < q.y) continue;
    if (abs(wrapDx(p.x, q.x)) < q.w / 2 + BODY * 0.55 && (!hit || q.y < hit.y)) hit = q;
  }
  if (hit) {
    p.y = hit.y;
    hit.dipV = hit.type === 'mushroom' ? 260 : hit.type === 'web' ? 0 : 120;
    landingBurst(p.x, hit.y, hit.type);
    track(hit.type);
    pollinate(hit);
    if (hit.type === 'mushroom') {
      bounce(JUMP_HEIGHT * MUSHROOM_FACTOR, 0.45);
      spawn('spore', p.x, hit.y - 2, 26, { colors: ['#FBE7C6', '#F3C6BC', '#FAF5E8'], angle: -PI / 2, spread: 1.7, v0: 40, v1: 210, r0: 2, r1: 6, l0: 0.6, l1: 1.5, g: -12, w: 26 });
      audio.mushroom();
      if (combo > 1) audio.jump();                    // Melodie läuft über dem Ploppen weiter
    } else if (hit.type === 'web') {
      p.web = { q: hit, t: 0, depth: WEB.depth * clamp(p.vy / 700, 0.6, 1) };
      p.glide = 0;
      audio.web(false);
    } else {
      bounce(state === 'menu' ? 118 : JUMP_HEIGHT, 0.6);
      audio.jump();
    }
    if (hit.bloom === 0) openBud(hit);
    if (hit.type === 'puff') {
      hit.gone = 0.001;
      spawn('seed', hit.x, hit.y + 6, 18, { v0: 20, v1: 120, r0: 5, r1: 8, l0: 1.2, l1: 2.6, g: 14, w: 30, colors: ['#FFFFFF', '#FAF5E8'] });
      spawn('petal', hit.x, hit.y + 6, 8, { r0: 3, r1: 5, w: 28 });
      audio.puff();
    }
  } else if (oldY <= 0 && p.y >= 0 && cam + H > 0) {
    p.y = 0;                                         // Die Wiese federt, solange sie zu sehen ist.
    landingBurst(p.x, 0, 'log');
    combo = 0;
    bounce(JUMP_HEIGHT, 0.6);
    audio.jump();
  }
}

/** Führt die Combo weiter. Jede Blüte zählt nur einmal, sonst könnte man sie auf der Stelle hochtreiben. */
function pollinate(q) {
  if (state !== 'play') return;
  if (BLOOMS.includes(q.type)) {
    if (q.pollinated) return;
    q.pollinated = true;
    if (!combo) woodHit = false;
    const before = comboFactor();
    combo++;
    if (comboFactor() > before) floaters.push({ x: q.x, y: q.y - 52, t: -0.3, text: `Combo ${factorText()}` });
    if (combo > 1) spawn('dot', player.x, q.y - 4, 6 + min(combo, 6) * 2, { colors: GOLD, angle: -PI / 2, spread: 1.5, v0: 40, v1: 160, r0: 1.4, r1: 3.2, l0: 0.6, l1: 1.2, w: 26 });
  } else if (q.type === 'log' && combo && !woodHit) {
    woodHit = true;
    if (combo > 1) floaters.push({ x: q.x, y: q.y - 52, t: -0.3, text: 'Combo hält noch' });
  } else if (q.type === 'log' || q.type === 'flower') combo = 0;
}
const GOLD = ['#F6D365', '#FFE9A8', '#EFB944', '#E3A02F'];
const POLLEN_TRAIL = ['#EFAE2B', '#E2951C', '#F8C53C'];
const factorText = () => '×' + comboFactor().toLocaleString('de-DE');

/** Lässt eine Knospe aufblühen; ihre Tropfen steigen entlang der voraussichtlichen Flugbahn auf. */
function openBud(q) {
  const p = player;
  q.bloom = 0.001;
  const v = jumpSpeed(JUMP_HEIGHT);
  for (const [i, up] of BUD.dew.entries()) {
    const t = (v - Math.sqrt(v * v - 2 * GRAVITY * up)) / GRAVITY;
    items.push({ kind: 'dew', x: mod(p.x + clamp(p.vx, -220, 220) * t, W), y: q.y - 8, top: q.y - 20 - up, lift: up + 12, rise: 1, ph: i * 0.6 });
  }
  spawn('petal', q.x, q.y, 14, { colors: ['#E39BA8', '#F3C1C4', '#FAF5E8'], angle: -PI / 2, spread: 1.5, v0: 40, v1: 170, r0: 3, r1: 6, w: 26 });
  audio.bloom();
}

/** Einsinken und Zurückfedern folgen einer halben Sinuskurve und sind so unabhängig von der Bildrate. */
function stepWeb(h) {
  const p = player, { q, depth } = p.web;
  p.web.t += h;
  const a = (p.web.t / WEB.time) * PI;
  const dx = clamp(wrapDx(p.x, q.x), -q.w / 2 + 8, q.w / 2 - 8);
  p.x = mod(q.x + dx, W);                             // Zielen geht nur innerhalb des Netzes
  q.sagX = dx;
  if (a < PI) {
    q.sag = sin(a) * depth;
    p.y = q.y + q.sag;
    p.vy = ((cos(a) * depth) / WEB.time) * PI;
    return;
  }
  p.web = null;
  p.y = q.y;
  q.sag = 0;
  q.dipV = -240;                                      // das Netz schwingt nach
  bounce(JUMP_HEIGHT * WEB.factor, 0.7);
  spawn('dot', p.x, q.y, 12, { colors: ['#CFEAF0', '#FFFFFF'], angle: -PI / 2, spread: 1.3, v0: 50, v1: 190, r0: 1, r1: 3, l0: 0.4, l1: 0.9, w: 30 });
  audio.web(true);
}

function bounce(height, squash) {
  player.vy = -jumpSpeed(height);
  player.sq = squash;
  player.sqv = 0;
  player.stun = 0;
  player.glide = 0;
  SKINS[garden.skin].burst?.(player.x, player.y);
}

function leaveTrail(h) {
  if (combo > 1 && state === 'play') {                // Pollenspur ersetzt den Schweif des Skins
    if ((player.trail -= h) > 0) return;
    player.trail = 0.045 - min(combo, 5) * 0.003;
    const x = player.x, y = player.y - 15, o = { colors: POLLEN_TRAIL, v0: 2, v1: 16, w: 9 };
    spawn('haze', x, y, 1, { ...o, r0: 9, r1: 12 + min(combo, 5), l0: 0.5, l1: 0.8, g: 4 });
    spawn('glint', x, y, 1, { ...o, r0: 3.2, r1: 5.6 + min(combo, 5) * 0.5, l0: 0.7, l1: 1.4, g: 12 });
    spawn('dot', x, y, 2, { ...o, v1: 26, r0: 0.5, r1: 1.2, l0: 0.6, l1: 1.3, g: 16, w: 13 });
    return;
  }
  const { trail } = SKINS[garden.skin];
  if (!trail || (player.trail -= h) > 0) return;
  player.trail = 0.07;
  trail(player.x, player.y - 16);
}

function stepBoost(h) {
  const p = player, b = p.boost;
  b.t += h;
  const { speed, grip } = FLIGHTS[b.kind];
  approach(p, 'y', 'vy', -speed, grip, h);
  if (b.kind === 'butterfly' && b.t > b.note * 0.42) audio.flutter(b.note++);
  if ((b.trail -= h) <= 0) {
    b.trail += 0.035;
    if (b.kind === 'butterfly') {
      spawn('petal', p.x, p.y - 4, 1, { colors: ['#E8A598', '#F6D365', '#FAF5E8', '#D98A6C'], v0: 10, v1: 60, r0: 2, r1: 4, l0: 0.8, l1: 1.6, g: 40, w: 34 });
      if (rand() < 0.5) spawn('star', p.x, p.y - 14, 1, { colors: ['#FFF3B8', '#FFFFFF'], v0: 5, v1: 30, r0: 1.6, r1: 3.2, g: 12, w: 34 });
    } else if (b.kind === 'bee') spawn('dot', p.x, p.y + 6, 1, { colors: ['#F6D365', '#FBE7A8'], v0: 5, v1: 30, r0: 1.5, r1: 3.5, g: 26, w: 16 });
    else spawn(rand() < 0.4 ? 'seed' : 'dot', p.x, p.y - 20, 1, { colors: ['#FFFFFF', '#FAF5E8'], v0: 5, v1: 30, r0: 2, r1: 4, g: 18, w: 22 });
  }
  if (b.t > b.dur) {
    p.boost = null;
    p.safe = 0.5;
    if (b.kind === 'bee') audio.stopHum(); else if (b.kind === 'chute') p.glide = 1.8;
  }
}

function collect() {
  const p = player;
  for (const it of items) {
    if (it.rise > 0.5) continue;                      // Tropfen löst sich gerade erst aus der Knospe
    if (abs(wrapDx(p.x, it.x)) > 31 || abs(p.y - 20 - it.y) > 34) continue;
    if (FLIGHTS[it.kind]) {
      if (p.boost) continue;
      p.boost = { kind: it.kind, t: 0, dur: FLIGHTS[it.kind].dur, trail: 0, note: 1 };
      if (p.web) { p.web.q.sag = 0; p.web = null; }
      p.glide = 0; p.stun = 0;
      audio.power();
      track(it.kind);
      if (it.kind === 'bee') audio.startHum();
      spawn('petal', it.x, it.y, 10, { v1: 130 });
    } else {
      const sun = it.kind === 'sun';
      const value = Math.round((sun ? SUN_POINTS : DEW_POINTS) * comboFactor());
      bonus += value;
      garden.run += sun ? SUN_DEW : 1;
      track('dew', sun ? SUN_DEW : 1);
      audio.chime(chain++, sun);
      chainT = 1.2;
      floaters.push({ x: it.x, y: it.y - 10, t: 0, text: '+' + value });
      spawn('dot', it.x, it.y, 9, { colors: sun ? ['#F6D365', '#FFF3C4'] : ['#CFEAF0', '#FFFFFF'], v0: 30, v1: 120, r0: 1, r1: 3, l0: 0.4, l1: 0.8 });
    }
    it.taken = true;
  }
}

function updateHazards(h) {
  for (const z of hazards) {
    if (z.kind === 'bug') {
      if (z.away) { z.away += h; z.x += z.side * 70 * h; z.y -= (60 + z.away * 120) * h; }
      else z.x = z.p.x + z.dx;
    } else z.hit = max(0, z.hit - h * 3);
  }
}

function hitHazards(oldY) {
  const p = player;
  if (p.boost || p.web || p.safe > 0) return;
  for (const z of hazards) {
    if (z.away) continue;
    const bug = z.kind === 'bug';
    const halfW = bug ? 13 : 46;
    const top = bug ? z.y - 17 : z.y - 9;
    const bottom = bug ? z.y : z.y + 9;
    const dx = wrapDx(p.x, z.x);
    if (abs(dx) > halfW + BODY * 0.6 || p.y < top || p.y - 34 > bottom) continue;
    if (p.vy > 0 && oldY <= top + 6) {
      // Von oben: freundlicher Absprung, auf jeder Ranke aber nur einmal
      p.y = top;
      if (z.worn) { z.hit = 1; audio.bump(); endRun('Autsch, Dornen!'); return; }
      bounce(JUMP_HEIGHT * 1.12, 0.6);
      audio.jump();
      landingBurst(p.x, top, 'leaf');
      if (bug) { z.away = 0.001; track('bug'); }
      else {
        z.hit = 1;
        z.worn = true;
        spawn('petal', z.side > 0 ? W - 62 : 62, z.y, 8, { colors: ['#D98A6C', '#E8A598'], r0: 3, r1: 5 });  // die Blüte fällt ab
      }
    } else {
      p.vy = max(p.vy, 90);
      p.vx = (dx < 0 ? -1 : 1) * 210;
      p.stun = 0.45;
      p.safe = 1.3;
      p.sq = 0.75;
      z.hit = 1;
      z.touched = true;
      input.pending = 0;
      audio.bump();
      spawn('petal', p.x, p.y - 20, 9, { v1: 140 });
    }
    return;
  }
}

/** Nach dem Sturz segelt der Moosgeist an einem Löwenzahnsamen zurück ins Bild. */
function stepOver(h) {
  overT += h;
  player.x = W / 2 + sin(overT * 1.1) * 46;
  player.vx = cos(overT * 1.1) * 50;
  player.face = player.vx > 0 ? 1 : -1;
  const target = cam + H * 0.25;
  const from = cam - 70;
  player.y = from + (target - from) * (1 - exp(-overT * 0.9)) + sin(overT * 2.1) * 4;
  player.vy = 0;
}

function animatePlayer(h) {
  const p = player;
  const goal = p.boost || state === 'over' ? 1 : 1 + clamp(abs(p.vy) / 5200, 0, 0.17);
  p.sqv += ((goal - p.sq) * 330 - p.sqv * 17) * h;
  p.sq = clamp(p.sq + p.sqv * h, 0.4, 1.5);
  p.look += (p.face - p.look) * (1 - exp(-24 * h));
  p.lean += (clamp(p.vx / 1500, -0.24, 0.24) - p.lean) * (1 - exp(-20 * h));
  const leafGoal = clamp(-p.vy / 900, -0.8, 0.8);
  p.leafV += ((leafGoal - p.leaf) * 140 - p.leafV * 9) * h;
  p.leaf += p.leafV * h;
  p.nextBlink -= h;
  if (p.nextBlink < 0) { p.blink = 0.16; p.nextBlink = rand(1.6, 4.2); }
  p.blink = max(0, p.blink - h);
}

/* ───────────── 8 · Hintergrund ───────────── */
const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d', { alpha: false });  // zeigt für Vorschaubilder kurz auf eine andere Fläche

/*
 * Tageszeiten bestimmen die gesamte Lichtstimmung, der Himmel verändert sich darin weiter mit der Höhe.
 * sky   = [Höhe in m, oben, Mitte, unten]
 * tint  = [Farbe, Stärke]: Lichtfarbe, die Landschaft und Wiese einfärbt
 * hills, trees, house = eigene Farben statt der eingefärbten
 * glow  = Schein von innen nach außen, disk = Farbe des Gestirns unten und oben, sun = [y unten, y oben, r unten, r oben]
 * stars = Sternenhelligkeit in der Höhe m, cloud = Weißanteil von Licht- und Schattenseite, beam = Stärke der Lichtstrahlen
 * air   = was durch die Luft schwebt
 */
const highStars = (m) => clamp((m - 900) / 700, 0, 1);
const THEMES = {
  dawn: {
    name: 'Morgentau', note: 'Frisches Grün im Morgennebel', price: 0, page: '#CFE3DC',
    sky: [
      [0, '#C9E0D8', '#EDF1DF', '#FAF5E8'],
      [180, '#C4DDD2', '#F5EDD2', '#FBE3B8'],
      [450, '#F0B79E', '#F8D2A9', '#FCE9C2'],
      [800, '#C99DB6', '#EDB5A6', '#F9D3AA'],
      [1200, '#9088BA', '#C1A3C6', '#EDBDB8'],
      [2000, '#66639C', '#9587B9', '#CFA9C2'],
    ],
    glow: ['255,246,208', '255,236,178', '255,222,160'], disk: ['#FFFAE2', '#FFE0AA'], sun: [0.31, 0.74, 30, 42],
    stars: highStars, cloud: [0.62, 0.28], beam: 1, air: drawSeeds,
  },
  golden: {
    name: 'Goldene Stunde', note: 'Tiefe Sonne und goldener Staub', price: 500, page: '#F3CD97',
    sky: [
      [0, '#EFB26F', '#F7CE92', '#FDE9BC'],
      [180, '#EBA262', '#F5C285', '#FBDFAC'],
      [450, '#DD8559', '#F0AC76', '#F8D09A'],
      [800, '#C26A58', '#E29068', '#F4BC86'],
      [1200, '#97546A', '#CC7767', '#EEA67C'],
      [2000, '#6C4470', '#A9606F', '#DE9179'],
    ],
    tint: ['#EDAF45', 0.32],
    glow: ['255,240,190', '255,214,130', '255,186,100'], disk: ['#FFF1C4', '#FFD08A'], sun: [0.47, 0.78, 40, 50],
    stars: highStars, cloud: [0.42, 0.1], beam: 1.7,
    air(rise) { drawDust(rise); drawSeeds(rise, '#FFE49A'); },
  },
  blossom: {
    name: 'Kirschblüten-Brise', note: 'Blütenblätter rieseln durch Rosa', price: 1000, page: '#F7DEE0',
    sky: [
      [0, '#F3CDD6', '#FAE3E1', '#FFF5E9'],
      [180, '#F0C2CF', '#F8DAD9', '#FDEEE1'],
      [450, '#E9B0C5', '#F4CBD0', '#FBE2D6'],
      [800, '#D5A0C2', '#ECB9C9', '#F7D3CE'],
      [1200, '#B593C5', '#D7A9C8', '#F0C2CB'],
      [2000, '#917FBC', '#BB97C5', '#E2B2C8'],
    ],
    tint: ['#F3C6B8', 0.18], hills: ['#EBC0CB', '#E8B4C1', '#EBC9C6', '#B4C99B'], trees: ['#F0B3C1', '#F7CDD5'],
    glow: ['255,248,232', '255,234,220', '255,214,214'], disk: ['#FFFCF0', '#FFEBD8'], sun: [0.31, 0.74, 30, 42],
    stars: highStars, cloud: [0.72, 0.38], beam: 0.8, air: drawFallingPetals,
  },
  night: {
    name: 'Glühwürmchen-Nacht', note: 'Sterne, Mond und leuchtende Pilze', price: 1600, page: '#2B3063',
    sky: [
      [0, '#1B2150', '#30366F', '#5C5E98'],
      [300, '#181D4A', '#2C3069', '#514F8E'],
      [900, '#151640', '#2A2860', '#54488A'],
      [2000, '#100F33', '#281F55', '#4B3A7A'],
    ],
    tint: ['#232A5E', 0.64], trees: ['#5E7F86', '#6B8C8C'], house: '#F7D58A',
    glow: ['222,228,255', '176,186,240', '140,150,220'], disk: ['#FBF6DF', '#FBF6DF'], sun: [0.3, 0.3, 27, 27], moon: true,
    stars: () => 1, cloud: [0.14, 0.05], beam: 0, lit: true, air: drawFireflies,
  },
};
for (const t of Object.values(THEMES)) { t.sky = t.sky.map(([m, ...c]) => [m, ...c.map(rgb)]); t.tones = new Map(); }
let theme = THEMES.dawn;

/** Farbe im Licht der Tageszeit; k schwächt die Einfärbung ab. */
function tone(hex, k = 1) {
  if (!theme.tint) return hex;
  const key = hex + k;
  let c = theme.tones.get(key);
  if (!c) theme.tones.set(key, c = '#' + mix(rgb(hex), rgb(theme.tint[0]), theme.tint[1] * k).map((v) => v.toString(16).padStart(2, '0')).join(''));
  return c;
}

function skyAt(m) {
  const SKY = theme.sky;
  let i = 0;
  while (i < SKY.length - 2 && m > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1];
  const t = clamp((m - a[0]) / (b[0] - a[0]), 0, 1);
  return [1, 2, 3].map((k) => mix(a[k], b[k], t));
}

const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };
const ellipse = (x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); };

function drawBackground() {
  const rise = max(0, restCam() - cam);
  const m = rise / PX_PER_M;
  const sky = skyAt(m);
  drawLight(sky, m);
  drawStars(theme.stars(m), rise);
  drawSun(m);
  drawClouds(rise, 0.1, 0, 0.5, 0.75, sky);
  drawHills(rise, sky);
  drawClouds(rise, 0.26, 50, 0.85, 1.15, sky);
  drawFoliage(rise);
  drawBeams(m);
  theme.air(rise);
}

/*
 * Himmel und Sonnenschein sind weiche Verläufe über das ganze Bild. Sie entstehen auf einer kleinen
 * Fläche und werden vergrößert, das spart auf hochauflösenden Displays viel Rechenarbeit.
 */
const lightLayer = document.createElement('canvas');
const lightCtx = lightLayer.getContext('2d', { alpha: false });
const LIGHT_SCALE = 0.25;
function drawLight(sky, m) {
  const w = Math.ceil(W * LIGHT_SCALE), h = Math.ceil(H * LIGHT_SCALE);
  if (lightLayer.width !== w || lightLayer.height !== h) { lightLayer.width = w; lightLayer.height = h; }
  const main = ctx;
  ctx = lightCtx;
  ctx.setTransform(w / W, 0, 0, h / H, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  sky.forEach((c, i) => g.addColorStop(i / 2, css(c)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  drawGlow(m);
  ctx = main;
  ctx.drawImage(lightLayer, 0, 0, W, H);
}

function drawStars(a, rise) {
  if (a <= 0) return;
  ctx.fillStyle = '#FFF8E0';
  for (let i = 0; i < 46; i++) {
    const y = mod(hash(i) * H * 1.1 + rise * 0.03, H * 1.1);
    ctx.globalAlpha = a * (0.35 + 0.35 * sin(time * 1.4 + i * 2)) * (1 - y / (H * 1.15));
    circle(hash(i + 90) * W, y, 0.7 + hash(i + 40) * 1.3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function sunAt(m) {
  const t = clamp(m / 1300, 0, 1);
  const [y0, y1, r0, r1] = theme.sun;
  return [lerp(338, theme.moon ? 338 : 285, t), H * lerp(y0, y1, t), t, lerp(r0, r1, t)];
}
function drawGlow(m) {
  const [x, y, t] = sunAt(m);
  const k = theme.moon ? 0.5 : 1;
  const glow = ctx.createRadialGradient(x, y, 6, x, y, 260);
  glow.addColorStop(0, `rgba(${theme.glow[0]},${lerp(0.95, 0.8, t) * k})`);
  glow.addColorStop(0.16, `rgba(${theme.glow[1]},${0.5 * k})`);
  glow.addColorStop(0.5, `rgba(${theme.glow[2]},${0.16 * k})`);
  glow.addColorStop(1, `rgba(${theme.glow[2]},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
}
function drawSun(m) {
  const [x, y, t, radius] = sunAt(m);
  ctx.fillStyle = css(mix(rgb(theme.disk[0]), rgb(theme.disk[1]), t));
  if (theme.moon) {                                   // Sichel aus zwei Bögen
    const dir = PI + 0.35, d = radius * 0.55, r = radius * 0.92;
    const cut = (d * d + radius * radius - r * r) / (2 * d);
    const outer = Math.acos(cut / radius), inner = Math.acos((cut - d) / r);
    ctx.beginPath();
    ctx.arc(x, y, radius, dir + outer, dir - outer);
    ctx.arc(x + cos(dir) * d, y + sin(dir) * d, r, dir - inner, dir + inner, true);
    ctx.closePath();
  } else circle(x, y, radius);
  ctx.fill();
}

const CLOUD = [[-46, 6, 20], [-22, -6, 27], [8, -13, 32], [36, -2, 24], [56, 8, 16]];
function drawClouds(rise, par, seed, s0, s1, sky) {
  const cell = 210;
  const shift = rise * par;
  const first = floor(-shift / cell) - 1;
  const light = mix(sky[2], [255, 255, 255], theme.cloud[0]);
  const shade = mix(sky[1], [255, 255, 255], theme.cloud[1]);
  for (let i = first; i * cell + shift < H + 80; i++) {
    const y = i * cell + shift + hash(i + seed) * 120;
    // Unten nah am Hügelland bleiben die Wolken aus
    if (i * cell > H * 0.38) continue;
    const s = lerp(s0, s1, hash(i * 3 + seed + 7));
    const x = mod(hash(i * 7 + seed) * 700 + time * (3 + par * 26), W + 220) - 110;
    for (const [color, dy, k] of [[shade, 7, 1], [light, 0, 0.95]]) {
      ctx.fillStyle = css(color, 0.8);
      ctx.beginPath();
      for (const [cx, cy, r] of CLOUD) {
        ctx.moveTo(x + (cx + r * k) * s, y + (cy + dy) * s);
        ctx.arc(x + cx * s, y + (cy + dy) * s, r * k * s, 0, TAU);
      }
      ctx.roundRect(x - 64 * s, y + (4 + dy) * s, 134 * s, 21 * s, 10 * s);
      ctx.fill();
    }
  }
}

function hill(base, amp, f, ph, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H + 2);
  for (let x = 0; x <= W; x += 14) ctx.lineTo(x, base - amp * (0.5 + 0.35 * sin(x * f + ph) + 0.15 * sin(x * f * 2.3 + ph * 2)));
  ctx.lineTo(W, H + 2);
  ctx.fill();
}

function drawHills(rise, sky) {
  if (rise * 0.22 > 460) return;
  const gy = H - GROUND_MARGIN;
  const haze = (hex, t) => css(mix(rgb(tone(hex)), sky[1], t));
  const far = gy + rise * 0.22, mid = gy + rise * 0.36, near = gy + rise * 0.55;
  const hills = theme.hills || ['#B4CDB4', '#A8C69F', '#9DC092', '#8DB580'];
  hill(far - 118, 130, 0.0105, 0.6, haze(hills[0], 0.55));
  hill(far - 60, 110, 0.0135, 2.9, haze(hills[1], 0.38));
  drawGlasshouse(104, far - 133, theme.house || haze('#FAF5E8', 0.1), haze('#7FA374', 0.35));
  // Baumreihe
  const trees = theme.trees || ['#8FB386', '#A3BF8C'];
  for (let i = 0; i < 9; i++) {
    const x = i * 54 + hash(i) * 26 - 8, r = 15 + hash(i + 5) * 13, y = mid - 78 + hash(i + 9) * 16;
    ctx.fillStyle = haze(trees[i % 3 ? 0 : 1], 0.22);
    ellipse(x, y, r, r * 1.35);
    ctx.fill();
  }
  hill(mid - 18, 84, 0.0125, 4.4, haze(hills[2], 0.16));
  // Blumenflecken auf dem mittleren Hügel
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = haze(PETALS[i % 5], 0.12);
    circle(hash(i + 20) * W, mid - 22 + hash(i + 70) * 44, 1.6 + hash(i) * 1.6);
    ctx.fill();
  }
  hill(near + 22, 62, 0.0165, 1.2, haze(hills[3], 0.05));
}

/** Kleines Gewächshaus auf dem fernen Hügel. */
function drawGlasshouse(x, y, glass, frame) {
  ctx.fillStyle = glass;
  ctx.strokeStyle = frame;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x - 36, y + 14); ctx.lineTo(x - 36, y - 12);
  ctx.quadraticCurveTo(x - 34, y - 24, x - 15, y - 25);
  ctx.quadraticCurveTo(x - 13, y - 44, x, y - 46);
  ctx.quadraticCurveTo(x + 13, y - 44, x + 15, y - 25);
  ctx.quadraticCurveTo(x + 34, y - 24, x + 36, y - 12);
  ctx.lineTo(x + 36, y + 14); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  for (const dx of [-24, -13, 0, 13, 24]) { ctx.moveTo(x + dx, y + 14); ctx.lineTo(x + dx, y - (abs(dx) < 5 ? 46 : abs(dx) < 15 ? 26 : 21)); }
  ctx.moveTo(x - 36, y - 8); ctx.lineTo(x + 36, y - 8);
  ctx.moveTo(x - 14, y - 26); ctx.lineTo(x + 14, y - 26);
  ctx.stroke();
}

/** Weiche Zweige am Rand, halten den Gartencharakter auch über der Wiese. */
function drawFoliage(rise) {
  const cell = 330, shift = rise * 0.72;
  const fade = clamp(1.1 - rise / 11000, 0, 1) * 0.42;
  if (!fade) return;
  for (let i = floor(-shift / cell) - 1; i * cell + shift < H; i++) {
    if (i >= 0) break;                                // erst oberhalb des Startbilds
    const side = i % 2 ? 1 : -1;
    const y = i * cell + shift + hash(i) * 130 + 60;
    ctx.save();
    ctx.translate(side > 0 ? W + 6 : -6, y);
    ctx.scale(-side, 1);
    ctx.rotate(sin(time * 0.6 + i) * 0.03 + 0.12);
    ctx.globalAlpha = fade;
    ctx.strokeStyle = ctx.fillStyle = tone(i % 3 ? '#8FB386' : '#A9B98A');
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(38, -8, 84, 14); ctx.stroke();
    for (let k = 0; k < 7; k++) {
      const lx = 10 + k * 12;
      ellipse(lx, (k % 2 ? 10 : -13) + k * 1.4, 13, 6.5, k % 2 ? 0.8 : -0.8);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawBeams(m) {
  const a = clamp(1 - m / 900, 0, 1) * 0.15 * theme.beam;
  if (!a) return;
  ctx.save();
  ctx.translate(330, -40);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(i ? 0.2 : 0.14);
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.95);
    g.addColorStop(0, `rgba(255,247,214,${a * (1 + 0.5 * sin(time * 0.5 + i * 1.7))})`);
    g.addColorStop(1, 'rgba(255,247,214,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.lineTo(46, H); ctx.lineTo(-46, H); ctx.fill();
  }
  ctx.restore();
}

function dandelionSeed(x, y, r, rot, color = '#FFFFFF') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = color;
  ctx.lineWidth = max(0.6, r * 0.11);
  ctx.beginPath();
  ctx.moveTo(0, r * 1.5); ctx.lineTo(0, 0);
  for (let i = -3; i <= 3; i++) { ctx.moveTo(0, 0); ctx.lineTo(sin(i * 0.42) * r, -cos(i * 0.42) * r); }
  ctx.stroke();
  ctx.fillStyle = '#A58A63';
  ellipse(0, r * 1.6, r * 0.13, r * 0.32);
  ctx.fill();
  ctx.restore();
}

function drawSeeds(rise, dust = '#FFF6D2') {
  const span = H + 60;
  for (let i = 0; i < 15; i++) {
    const depth = 0.3 + hash(i + 3) * 0.45;
    const x = mod(hash(i) * W + time * (7 + depth * 13) + sin(time * 0.7 + i) * 14, W + 40) - 20;
    const y = mod(hash(i + 11) * span - time * 6 * depth + rise * depth, span) - 30;
    ctx.globalAlpha = 0.35 + depth * 0.6;
    if (i % 3) { ctx.fillStyle = dust; circle(x, y, 1 + depth * 1.6); ctx.fill(); }
    else dandelionSeed(x, y, 6 + depth * 7, 0.25 + sin(time * 0.8 + i) * 0.3);
  }
  ctx.globalAlpha = 1;
}

/** Punkte, die mit time treiben und beim Aufstieg mit eigener Tiefe vorbeiziehen; draw(x, y, Tiefe, Index). */
function drift(n, seed, rise, vx, vy, draw) {
  const span = H + 60;
  for (let i = 0; i < n; i++) {
    const depth = 0.3 + hash(i + seed) * 0.6;
    const x = mod(hash(i + seed + 40) * (W + 40) + time * vx * depth + sin(time * 0.8 + i * 1.7) * 18, W + 40) - 20;
    draw(x, mod(hash(i + seed + 80) * span + time * vy * depth + rise * depth, span) - 30, depth, i);
  }
  ctx.globalAlpha = 1;
}
function drawDust(rise) {
  drift(30, 300, rise, 9, -9, (x, y, depth, i) => {
    ctx.globalAlpha = 0.35 + 0.4 * sin(time * 1.6 + i * 2) ** 2;
    ctx.fillStyle = i % 2 ? '#FFE9A8' : '#FFD66E';
    circle(x, y, 0.8 + depth * 1.9); ctx.fill();
  });
}
function drawFallingPetals(rise) {
  drift(30, 500, rise, 20, 46, (x, y, depth, i) => {
    const turn = time * (0.8 + depth) + i;
    ctx.globalAlpha = 0.45 + depth * 0.5;
    ctx.fillStyle = ['#F6B7C6', '#FFD9E0', '#EE9FB4'][i % 3];
    ellipse(x, y, 2.4 + depth * 3.4, (2.4 + depth * 3.4) * (0.3 + 0.35 * abs(sin(turn))), turn * 0.7);
    ctx.fill();
  });
}

/** Weicher Lichtfleck, einmal vorgezeichnet, weil Leuchten sonst viel Rechenarbeit kostet. */
function glowSprite(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const g = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  [[0, 0.95], [0.14, 0.7], [0.4, 0.22], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgba(${color},${a})`));
  g2.fillStyle = g;
  g2.fillRect(0, 0, 64, 64);
  return c;
}
const FIREFLY = glowSprite('238,255,150');
const LANTERN = glowSprite('255,178,120');
const POLLEN = glowSprite('255,214,90');
const ROSELIGHT = glowSprite('255,150,190');
const MOONLIGHT = glowSprite('150,205,255');
const glowAt = (sprite, x, y, rx, ry = rx) => ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);

function drawFireflies(rise) {
  drift(20, 700, rise, 5, -4, (x, y, depth, i) => {
    const fx = x + sin(time * 0.9 + i * 2.1) * 12, fy = y + cos(time * 1.1 + i * 1.3) * 10;
    ctx.globalAlpha = 0.25 + 0.75 * max(0, sin(time * (0.9 + depth) + i * 2.4));
    glowAt(FIREFLY, fx, fy, 9 + depth * 10);
    ctx.fillStyle = '#FBFFD6'; circle(fx, fy, 1 + depth); ctx.fill();
  });
}

/** Wiese in Weltkoordinaten; front = Halme vor der Figur. */
function drawMeadow(front) {
  if (cam + H < -70) return;
  if (!front) {
    const g = ctx.createLinearGradient(0, -8, 0, GROUND_MARGIN);
    g.addColorStop(0, tone('#9CC18C')); g.addColorStop(1, tone('#7BA56F'));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-5, 400);
    for (let x = -5; x <= W + 20; x += 20) ctx.lineTo(x, 2 + sin(x * 0.03) * 3);
    ctx.lineTo(W + 5, 400); ctx.fill();
  }
  const n = front ? 58 : 74;
  const base = front ? 46 : 8;
  for (let i = 0; i < n; i++) {
    const s = i + (front ? 200 : 0);
    const x = (i + hash(s)) * (W / n);
    const y = base + hash(s + 31) * (front ? 48 : 16);
    const len = (front ? 26 : 20) + hash(s + 9) * 22;
    const sway = sin(time * 1.3 + x * 0.022) * 5 + sin(time * 2.7 + i) * 1.4;
    ctx.fillStyle = tone((front ? ['#6F9A66', '#83AC76', '#94B97F'] : ['#8DB580', '#A8C69F', '#7FA974'])[i % 3]);
    ctx.beginPath();
    ctx.moveTo(x - 2.6, y);
    ctx.quadraticCurveTo(x - 1, y - len * 0.6, x + sway, y - len);
    ctx.quadraticCurveTo(x + 2, y - len * 0.5, x + 2.6, y);
    ctx.fill();
  }
  for (let i = 0; i < (front ? 13 : 9); i++) {
    const s = i + (front ? 500 : 400);
    const x = (i + 0.15 + hash(s) * 0.7) * (W / (front ? 13 : 9));
    const y = front ? 58 + hash(s + 1) * 28 : 14;
    const len = 26 + hash(s + 2) * 24;
    const sway = sin(time * 1.3 + x * 0.022) * 4;
    ctx.strokeStyle = tone('#6F9A66'); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x, y - len / 2, x + sway, y - len); ctx.stroke();
    blossom(x + sway, y - len, 5 + hash(s + 3) * 3.5, tone(PETALS[i % 5], 0.5), sway * 0.05, tone(i % 5 === 3 ? '#D98A6C' : '#F6D365', 0.5));
  }
}

function blossom(x, y, r, color, rot = 0, heart = '#F6D365', n = 6) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU, px = x + cos(a) * r * 0.72, py = y + sin(a) * r * 0.72;
    ctx.moveTo(px + cos(a) * r * 0.62, py + sin(a) * r * 0.62);
    ctx.ellipse(px, py, r * 0.62, r * 0.42, a, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = heart;
  circle(x, y, r * 0.4);
  ctx.fill();
}

/* ───────────── 9 · Objekte ───────────── */
function leafShape(len, wid) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
}

function sprout(x, y, s, tilt) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt + sin(time * 1.8 + x) * 0.08);
  ctx.strokeStyle = '#6F9A66'; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, -9 * s); ctx.stroke();
  ctx.translate(0, -8 * s);
  ctx.fillStyle = '#A9CC93';
  ctx.save(); ctx.rotate(-0.5); leafShape(9 * s, 5 * s); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#8DB580';
  ctx.save(); ctx.rotate(PI + 0.5); leafShape(9 * s, 5 * s); ctx.fill(); ctx.restore();
  ctx.restore();
}

/*
 * Das Spinnennetz hat zwei Gestalten: Traumfänger am Tag, Blütenkranz in der Nacht.
 * draw = hinter der Figur, front = davor. Größe und Sprungkraft sind gleich.
 */
let webDew = [];                                      // Tropfen des zuletzt gezeichneten Netzes, sie funkeln nachts
/** Wie weit ein Faden zwischen -hw und hw an der Stelle x unter der Figur nachgibt */
const webGive = (p, x, hw) => {
  const sx = p.sagX || 0, u = x < sx ? (x + hw) / (sx + hw) : (hw - x) / (hw - sx);
  return ((p.sag || 0) + p.dip) * sin(clamp(u, 0, 1) * PI / 2);
};
/** Heller Faden mit feinem Schatten, damit er auch vor hellem Himmel lesbar bleibt */
const silk = (w, path) => {
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); path();
  paint(null, theme.lit ? 'rgba(120,150,220,.35)' : 'rgba(92,112,128,.42)', w + 1.3);
  paint(null, '#FFFFFF', w);
};
const dewdrop = (x, y, r) => {
  circle(x, y, r); paint('#A9DCE8', '#5A96A5', 0.9);
  circle(x - r * 0.3, y - r * 0.35, r * 0.32); paint('#FFFFFF');
  webDew.push([x, y, r]);
};
const leaflet = (x, y, rot, len, wid, color = '#8DB580') => at(x, y, rot, () => { leafShape(len, wid); paint(color, '#6F9A66', 0.9); });
const bezier = (P, t) => [0, 1].map((k) => (1 - t) ** 3 * P[0][k] + 3 * (1 - t) ** 2 * t * P[1][k] + 3 * (1 - t) * t * t * P[2][k] + t ** 3 * P[3][k]);

const WEB_DAY = {
  draw(p) {
    const hw = 47, load = (p.sag || 0) + p.dip;
    // Federn und Tropfen baumeln an der Sichel
    for (const [x, y, l, c, d] of [[-28, 41, 12, '#E8A598', '#A9604F'], [0, 53, 17, '#FAF5E8', '#A98F6B'], [28, 41, 12, '#A8C69F', '#5F8258']]) at(x, y, sin(time * 1.4 + x * 0.05) * 0.13, () => {
      silk(1, () => { ctx.moveTo(0, 0); ctx.lineTo(0, l); });
      dewdrop(0, l * 0.55, 2.7);
      ctx.beginPath(); ctx.moveTo(0, l - 1); ctx.bezierCurveTo(8, l + 6, 6, l + 16, 0, l + 23); ctx.bezierCurveTo(-6, l + 16, -8, l + 6, 0, l - 1); paint(c, d, 1);
      ctx.beginPath(); ctx.moveTo(0, l); ctx.lineTo(0, l + 19); for (const q of [7, 11, 15]) { ctx.moveTo(-3.4, l + q - 2.5); ctx.lineTo(0, l + q); ctx.lineTo(3.4, l + q - 2.5); } paint(null, d, 0.8);
    });
    // Mondsichel
    ctx.beginPath(); ctx.moveTo(-52, -11); ctx.bezierCurveTo(-64, 72, 64, 72, 52, -11); ctx.bezierCurveTo(50, 53, -50, 53, -52, -11); ctx.closePath();
    const g = ctx.createLinearGradient(-50, 0, 50, 40); g.addColorStop(0, '#F3D59B'); g.addColorStop(0.5, '#DDA96E'); g.addColorStop(1, '#C48A5A'); paint(g, '#8F603F', 1.6);
    ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-50, 12); ctx.bezierCurveTo(-40, 57, 40, 57, 50, 12); paint(null, 'rgba(143,96,63,.45)', 1);
    const inner = (t) => bezier([[-52, -11], [-50, 53], [50, 53], [52, -11]], t);
    const pull = ([x, y]) => [x + ((p.sagX || 0) - x) * 0.12 * clamp(load / 34, 0, 1), y + webGive(p, clamp(x, -hw, hw), hw) * clamp(1 - y / 42, 0, 1) ];
    // jede Reihe hängt in den Mitten der vorigen, so entsteht der Stern
    const Y = (x) => -4 + 8 * (1 - (x / 50) ** 2) + webGive(p, x, 50);
    ctx.save(); ctx.beginPath(); for (let i = 0; i <= 20; i++) { const x = lerp(-50, 50, i / 20); ctx.lineTo(x, Y(x)); } ctx.lineTo(60, 80); ctx.lineTo(-60, 80); ctx.clip();
    const ties = [];
    let row = Array.from({ length: 9 }, (_, i) => inner(0.09 + i * 0.1025));
    for (const [k, w] of [[0.2, 1.1], [0.24, 1], [0.3, 1], [0.36, 1]]) {
      const next = row.slice(1).map((q, i) => { const m = [(q[0] + row[i][0]) / 2, (q[1] + row[i][1]) / 2]; return [lerp(m[0], 0, k), lerp(m[1], 4, k)]; });
      silk(w, () => row.forEach((q, i) => { const a = pull(q); if (!i) ctx.moveTo(...a); else { ctx.lineTo(...pull(next[i - 1])); ctx.lineTo(...a); } }));
      ties.push(row[0], row[row.length - 1]); row = next;
    }
    ties.push(...row, row[0], row[row.length - 1]);
    silk(0.9, () => ties.forEach((q, i) => { const a = pull(q), x = a[0] * 0.86 + (i < 8 ? 0 : (i - 10.5) * 5); ctx.moveTo(...a); ctx.lineTo(x, Y(x)); }));
    ctx.restore();
    silk(2.2, () => { for (let i = 0; i <= 20; i++) { const x = lerp(-50, 50, i / 20); ctx.lineTo(x, Y(x)); } });
    for (const x of [-34, -12, 14, 35]) dewdrop(x, Y(x) + 1.5, 2.5);
    const c = pull([0, 19]); star5(c[0], c[1], 6, sin(time) * 0.1); paint('#F6D365', '#B98528', 1.1); webDew.push([...c, 4]);
    // Bänder und Blüten an den Spitzen
    for (const k of [-1, 1]) { leaflet(k * 53, 2, k > 0 ? 0.3 : PI - 0.3, 13, 8); leaflet(k * 52, 6, k > 0 ? 1.1 : PI - 1.1, 12, 7, '#A8C69F'); flower(k * 52, -5, 7.5, '#D9CBF0', '#8570AE', '#F6D365', 6); }
  },
};

const WEB_NIGHT = {
  CY: 3, RX: 50, RY: 12.5,
  rim(a0, a1, bend = () => 0) {
    const { CY, RX, RY } = this, line = () => { ctx.beginPath(); for (let i = 0; i <= 30; i++) { const a = lerp(a0, a1, i / 30), x = cos(a) * RX; ctx.lineTo(x, CY + sin(a) * RY + bend(x)); } };
    ctx.lineCap = 'butt';
    for (const [w, c] of [[7, '#6B8F5D'], [4.8, '#94B97F']]) { line(); paint(null, c, w); }
    ctx.lineCap = 'round'; ctx.beginPath();
    for (let a = a0 + 0.1; a < a1; a += 0.21) { const x = cos(a) * RX, y = CY + sin(a) * RY + bend(x); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x + 2, y + 2); }
    paint(null, '#C6DDAE', 1.5);
  },
  draw(p) {
    const { CY, RX, RY } = this, load = (p.sag || 0) + p.dip;
    ctx.lineCap = 'round';                          // Ranken hängen unter dem Kranz
    for (const [x, l, k] of [[-37, 34, 1], [-14, 24, -1], [16, 38, 1], [38, 26, -1]]) at(x, CY + RY * Math.sqrt(1 - (x / RX) ** 2) + webGive(p, x, RX) * 0.8, sin(time * 1.2 + x) * 0.07, () => {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(k * 7, l * 0.5, 0, l); ctx.arc(k * 4, l, 4, k > 0 ? PI : 0, k > 0 ? -0.6 : PI + 0.6, k > 0); paint(null, '#7BA56F', 1.9);
      leaflet(k * 3, l * 0.4, k > 0 ? 0.6 : PI - 0.6, 11, 7, '#A8C69F'); leaflet(k * 2, l * 0.7, k > 0 ? PI - 0.7 : 0.7, 9, 6);
    });
    this.rim(PI, TAU);
    const hub = [(p.sagX || 0) * clamp(load / 12, 0, 1), CY + 2 + load];
    const pt = (a, k) => { const x = lerp(hub[0], cos(a) * RX, k); return [x, CY + sin(a) * RY * k + (hub[1] - CY) * (1 - k) ** 1.6]; };
    const n = 12;
    ellipse(0, CY, RX, RY); paint('rgba(255,255,255,.2)');
    silk(0.9, () => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU; ctx.moveTo(...pt(a, 0)); for (const k of [0.25, 0.5, 0.75, 1]) ctx.lineTo(...pt(a, k)); } });
    for (const [k, w] of [[0.3, 1], [0.54, 1], [0.78, 1.2]]) silk(w, () => { for (let i = 0; i <= n; i++) { const a = ((i + 0.5) / n) * TAU; if (!i) ctx.moveTo(...pt(a, k)); else ctx.quadraticCurveTo(...pt(a - PI / n, k * 0.93), ...pt(a, k)); } });
    for (const [i, k, r] of [[1, 0.78, 2.5], [3, 0.54, 2.3], [5, 0.78, 2.6], [0, 0.54, 2.2], [7, 0.78, 2], [10, 0.78, 2]]) dewdrop(...pt(((i + 0.5) / n) * TAU, k), r);
    flower(-34, CY - 9, 5, '#FFF6DE', '#C9A24F', '#F0B93F', 6); flower(30, CY - 10, 5, '#F3C1C4', '#B9707C', '#F6D365', 5);
  },
  front(p) {
    const { CY } = this, bend = (x) => webGive(p, x, 50) * 0.8, y = (x) => CY + 12.5 * Math.sqrt(1 - (x / 50) ** 2) + bend(x);
    this.rim(0, PI, bend);
    leaflet(-46, CY + 6, 2.5, 13, 8); leaflet(47, CY + 5, 0.6, 13, 8); leaflet(3, y(3), 0.5, 12, 7, '#A8C69F'); leaflet(-3, y(3), PI - 0.5, 12, 7, '#A8C69F');
    flower(-49, CY, 8, '#F3C1C4', '#B9707C', '#F6D365'); flower(-25, y(-25), 6.4, '#FFF6DE', '#C9A24F', '#F0B93F', 6); flower(0, y(0) + 1, 6.4, '#E8A598', '#A9604F', '#F6D365'); flower(25, y(25), 6.4, '#D9CBF0', '#8570AE', '#F6D365', 6, 0.3); flower(49, CY, 8, '#FFF6DE', '#C9A24F', '#F0B93F', 6);
  },
};
const webLook = () => (theme.lit ? WEB_NIGHT : WEB_DAY);

const DRAW = {
  log(p) {
    const w = p.w, x0 = -w / 2, h = 17, f = p.flip;
    // Aststummel
    ctx.strokeStyle = '#A9785C'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(f * w * 0.22, 12); ctx.lineTo(f * (w * 0.22 + 9), 23); ctx.stroke();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#CB9873'); g.addColorStop(1, '#9A6B52');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(x0, 1, w, h, 8.5); ctx.fill();
    // Rinde
    ctx.strokeStyle = 'rgba(110,72,52,.4)'; ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const bx = x0 + 18 + ((w - 46) * i) / 3 + p.r[i] * 6, by = 10.5 + (i % 2) * 3.5;
      ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + 6, by - 1.5, bx + 11, by);
    }
    ctx.stroke();
    // Schnittfläche
    const ex = f * (w / 2 - 6);
    ctx.fillStyle = '#F0D2AC'; ellipse(ex, 9.5, 6, 8.2); ctx.fill();
    ctx.strokeStyle = '#C99A73'; ctx.lineWidth = 1.1;
    ellipse(ex, 9.5, 3.6, 5.2); ctx.stroke(); ellipse(ex, 9.5, 1.3, 2); ctx.stroke();
    // Moos
    for (const [color, dy, k] of [['#7FA974', 2.4, 1], ['#A8C69F', 0, 0.86]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      const n = 8, a = x0 + 4, b = -x0 - 4;
      ctx.moveTo(a, 1);
      ctx.quadraticCurveTo(0, -4, b, 1);
      for (let i = n; i > 0; i--) {
        const xa = lerp(a, b, i / n), xb = lerp(a, b, (i - 1) / n);
        ctx.quadraticCurveTo((xa + xb) / 2, 3 + dy + (6 + p.r[i % 6] * 8) * k, xb, 2 + dy * 0.4);
      }
      ctx.fill();
    }
    sprout(-f * w * 0.3, 0, 0.85 + p.r[0] * 0.35, -0.12);
    if (p.r[1] > 0.45) sprout(f * w * 0.14, 0, 0.75, 0.16);
    if (p.r[2] > 0.4) blossom(-f * w * 0.12, -3, 4.6, PETALS[floor(p.r[3] * 3)], p.r[4]);
  },

  leaf(p) {
    const w = p.w / 2 + 6;
    ctx.rotate(cos(time * p.speed + p.ph) * 0.07);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7F9F5F'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-p.flip * (w - 4), 4); ctx.quadraticCurveTo(-p.flip * (w + 5), 3, -p.flip * (w + 11), -6); ctx.stroke();
    const shape = (o) => {
      ctx.beginPath();
      ctx.moveTo(-w, 3); ctx.quadraticCurveTo(-w * 0.5, -4 + o, 0, -1 + o); ctx.quadraticCurveTo(w * 0.5, -4 + o, w, 3);
      ctx.quadraticCurveTo(w * 0.45, 21, 0, 18); ctx.quadraticCurveTo(-w * 0.45, 21, -w, 3);
    };
    ctx.fillStyle = '#86A860'; shape(0); ctx.fill();
    const g = ctx.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, '#C9D98B'); g.addColorStop(1, '#A5C481');
    ctx.save(); ctx.scale(0.97, 0.74); ctx.fillStyle = g; shape(0); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(100,130,70,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-w + 6, 4); ctx.quadraticCurveTo(0, 8, w - 6, 4);
    for (let i = -3; i <= 3; i++) { const x = i * w * 0.23; ctx.moveTo(x, 6); ctx.lineTo(x + p.flip * 8, 1.5); ctx.moveTo(x, 6); ctx.lineTo(x + p.flip * 7, 12); }
    ctx.stroke();
  },

  puff(p) {
    const w = p.w / 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#9DB67F'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.quadraticCurveTo(p.flip * 5, 30, p.flip * -2, 46); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ellipse(0, 11, w, 15); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    const tips = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU + p.r[0], k = i % 2 ? 1 : 0.74;
      const x = cos(a) * w * k, y = 11 + sin(a) * 14 * k;
      ctx.moveTo(0, 12); ctx.lineTo(x, y);
      tips.push([x, y]);
    }
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    for (const [x, y] of tips) { ctx.moveTo(x + 3.4, y); ctx.arc(x, y, 3.4, 0, TAU); }
    ctx.fill();
    ctx.fillStyle = '#E8A598';
    ctx.beginPath();
    for (let i = 0; i < 26; i += 3) { const [x, y] = tips[i]; ctx.moveTo(x + 1.5, y); ctx.arc(x, y, 1.5, 0, TAU); }
    ctx.fill();
    ctx.fillStyle = '#C9A77A'; ellipse(0, 12, 6, 4.5); ctx.fill();
  },

  mushroom(p) {
    const w = p.w / 2 + 4;
    const press = clamp(p.dip / 14, -0.5, 0.7);
    ctx.fillStyle = '#F6E9D2';
    ctx.beginPath(); ctx.moveTo(-11, 16); ctx.quadraticCurveTo(-8, 32, -15, 44); ctx.quadraticCurveTo(0, 50, 15, 44); ctx.quadraticCurveTo(8, 32, 11, 16); ctx.fill();
    ctx.fillStyle = 'rgba(200,160,120,.3)';
    ctx.beginPath(); ctx.moveTo(3, 18); ctx.quadraticCurveTo(4, 32, 8, 46); ctx.quadraticCurveTo(13, 46, 15, 44); ctx.quadraticCurveTo(8, 32, 11, 16); ctx.fill();
    ctx.scale(1 + press * 0.22, 1 - press * 0.4);
    ctx.fillStyle = '#EBCDB0'; ellipse(0, 20, w * 0.86, 7); ctx.fill();
    const g = ctx.createLinearGradient(0, -4, 0, 24);
    g.addColorStop(0, '#E9A184'); g.addColorStop(1, '#C9704F');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-w, 19); ctx.bezierCurveTo(-w * 0.95, -8, w * 0.95, -8, w, 19); ctx.quadraticCurveTo(0, 27, -w, 19); ctx.fill();
    ctx.fillStyle = '#FAF5E8';
    for (const [x, y, rx, ry] of [[-22, 10, 6, 4], [-4, 5, 8, 4], [17, 9, 6, 4], [4, 17, 4, 2.6], [-31, 17, 3, 2], [30, 17, 3, 2]]) { ellipse(x, y, rx, ry); ctx.fill(); }
  },

  bud(p) {
    const o = p.bloom ? 1 + 2.2 * (p.bloom - 1) ** 3 + 1.2 * (p.bloom - 1) ** 2 : 0;   // schwingt leicht über
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7BA56F'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 18); ctx.quadraticCurveTo(p.flip * 6, 34, p.flip * -3, 54); ctx.stroke();
    at(p.flip * 2, 38, p.flip > 0 ? -0.35 : PI + 0.35, () => { ctx.fillStyle = '#8DB580'; leafShape(24, 9); ctx.fill(); });
    const sway = o ? 0 : sin(time * 1.8 + p.ph) * 0.05;
    // Blütenblätter fächern sich aus der Knospe zu einer breiten, flachen Schale auf
    for (const [row, colors, n, size] of [[0, ['#CB7F93', '#D68E9F'], 4, 1], [1, ['#EBA9B2', '#F3C1C4'], 3, 0.84]]) {
      for (let i = n; i >= 0; i--) {
        for (const k of i ? [-1, 1] : [1]) {
          const side = i / n;
          at(k * side * 5, 20, -PI / 2 + k * side * lerp(0.42, 1.36, o) + sway, () => {
            ctx.fillStyle = colors[(i + row) % 2];
            leafShape(lerp(31, 25 + side * 40, o) * size, lerp(12, 13, o)); ctx.fill();
          });
        }
      }
    }
    if (o > 0.3) {
      ctx.fillStyle = '#F6D365'; ellipse(0, 9, 17 * o, 6 * o); ctx.fill();
      ctx.fillStyle = '#E0AE45';
      ctx.beginPath();
      for (let i = -3; i <= 3; i++) { const x = i * 4.4 * o, y = 6 + abs(i) * 0.7; ctx.moveTo(x + 1.6, y); ctx.arc(x, y, 1.6, 0, TAU); }
      ctx.fill();
    }
    for (const k of [-1, 0, 1]) at(0, 24, -PI / 2 + k * lerp(0.55, 1.25, o) + sway, () => { ctx.fillStyle = k ? '#8DB580' : '#A8C69F'; leafShape(lerp(k ? 24 : 18, k ? 30 : 10, o), 9); ctx.fill(); });
  },

  web(p) {
    webDew = [];
    ctx.translate(0, -p.dip);                         // nur das Netz schwingt, der Rahmen steht fest
    webLook().draw(p);
  },

  flower(p) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7BA56F'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.quadraticCurveTo(12, 120, -2, 250 - p.dip); ctx.stroke();
    for (const [y, a, l] of [[128, -0.45, 62], [160, PI + 0.4, 56]]) {
      ctx.save(); ctx.translate(5, y); ctx.rotate(a + sin(time * 1.2 + y) * 0.04);
      ctx.fillStyle = '#8DB580'; leafShape(l, 19); ctx.fill();
      ctx.strokeStyle = '#7BA56F'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(l * 0.8, 0); ctx.stroke();
      ctx.restore();
    }
    const n = 14;
    for (const [color, k, off] of [['#DB8F7F', 1, 0.5], ['#E8A598', 0.96, 0], ['#F3C6BC', 0.76, 0.5]]) {
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const a = ((i + off) / n) * TAU;
        ellipse(cos(a) * 45 * k, 9 + sin(a) * 13 * k, 19 * k, 8 * k, Math.atan2(sin(a) * 13, cos(a) * 45));
        ctx.fill();
      }
    }
    ctx.fillStyle = '#E0AE45'; ellipse(0, 8, 30, 10); ctx.fill();
    ctx.fillStyle = '#F6D365'; ellipse(0, 5, 29, 9); ctx.fill();
    ctx.fillStyle = '#E9B94C';
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt(i / 16); circle(cos(a) * 24 * r, 5 + sin(a) * 6.5 * r, 1.3); ctx.fill(); }
  },
};

/** Nächtliches Leuchten hinter (back) und auf (front) den Plattformen. */
const NIGHT_LIGHT = {
  mushroom: { back: (p) => glowAt(LANTERN, 0, 14, p.w * 1.2, 66) },
  bud: {
    back: (p) => glowAt(ROSELIGHT, 0, 10, p.w * 0.7 + 32, 60),
    front(p) {                                        // Licht im Herzen der Blüte
      const o = p.bloom || 0;
      glowAt(POLLEN, 0, lerp(8, 6, o), lerp(15, 40, o), lerp(20, 17, o));
    },
  },
  web: {
    back: (p) => glowAt(MOONLIGHT, 0, 14, p.w * 0.95, 58),
    front(p) {                                        // Tautropfen funkeln im Mondlicht
      ctx.fillStyle = '#F2FCFF';
      for (const [i, [x, y, r]] of webDew.entries()) {
        const s = sin(time * 1.9 + i * 1.7 + p.ph);
        if (s > 0.1) sparkle(x, y, r + s * 3.5);
      }
    },
  },
};

/** Vorderer Rand des Netzes. Er liegt vor der Figur, damit sie im Kranz versinkt. */
function drawWebFront(p) {
  if (p.y < cam - 60) return;
  const age = clamp((time - p.born) * 2.5, 0, 1), grow = 1 - (1 - age) ** 3 * 0.5;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(grow, grow);
  ctx.globalAlpha = age;
  webLook().front(p);
  ctx.restore();
}

function drawPlatform(p) {
  if (p.y < cam - 60) return;
  const age = clamp((time - p.born) * 2.5, 0, 1);
  const grow = p.gone ? 1 + p.gone * 1.2 : 1 - (1 - age) ** 3 * 0.5;
  ctx.save();
  ctx.translate(p.x, p.y + p.dip);
  ctx.scale(grow, grow);
  ctx.globalAlpha = p.gone ? max(0, 1 - p.gone * 3) : age;
  const a = ctx.globalAlpha;
  const light = theme.lit && NIGHT_LIGHT[p.type];
  const pulse = 0.75 + 0.2 * sin(time * 1.5 + p.ph);
  if (light) {
    ctx.globalAlpha = a * pulse;
    light.back(p);
    ctx.globalAlpha = a;
  }
  DRAW[p.type](p);
  if (light && light.front) { ctx.globalAlpha = a * pulse; light.front(p); }
  ctx.restore();
}

function drawBee(x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const flap = sin(time * 70) * 0.35;
  ctx.fillStyle = 'rgba(255,255,255,.78)';
  for (const k of [-1, 1]) { ellipse(k * 8 - 2, -14, 6.5, 12, k * (0.55 + flap)); ctx.fill(); }
  ctx.fillStyle = '#6B5344';
  ctx.beginPath(); ctx.moveTo(-17, -2); ctx.lineTo(-23, 1); ctx.lineTo(-17, 4); ctx.fill();
  ctx.save();
  ellipse(0, 0, 18, 13); ctx.fillStyle = '#F6D365'; ctx.fill(); ctx.clip();
  ctx.fillStyle = '#6B5344';
  ctx.fillRect(-11, -14, 5.5, 28); ctx.fillRect(-1, -14, 5.5, 28);
  ctx.fillStyle = 'rgba(255,255,255,.3)'; ellipse(0, -9, 15, 5); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#4B3A30'; circle(11, -2, 2); ctx.fill();
  ctx.fillStyle = 'rgba(232,140,120,.7)'; circle(10, 3.5, 2.4); ctx.fill();
  ctx.strokeStyle = '#6B5344'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(11, -10); ctx.quadraticCurveTo(14, -17, 18, -16); ctx.moveTo(8, -11); ctx.quadraticCurveTo(9, -18, 13, -19); ctx.stroke();
  ctx.restore();
}

/** Schmetterling von vorn, die Flügel klappen um die Körperachse; pace = Flügelschlag. */
function drawButterfly(x, y, s, pace) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  if (theme.lit) glowAt(LANTERN, 0, 0, 92 + 6 * sin(time * 2));
  ctx.lineCap = ctx.lineJoin = 'round';
  const open = 0.72 + 0.28 * sin(time * pace);
  for (const k of [-1, 1]) {
    ctx.save();
    ctx.scale(k * open, 1);
    ctx.strokeStyle = '#9A5A48'; ctx.lineWidth = 2.4;
    ctx.fillStyle = '#F0BE5E';                        // Hinterflügel
    ctx.beginPath(); ctx.moveTo(2, 4); ctx.bezierCurveTo(26, 0, 46, 14, 38, 32); ctx.bezierCurveTo(33, 43, 26, 34, 22, 40); ctx.bezierCurveTo(12, 40, 4, 22, 2, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#E58F6E';                        // Vorderflügel
    ctx.beginPath(); ctx.moveTo(2, 4); ctx.bezierCurveTo(6, -22, 34, -46, 54, -36); ctx.bezierCurveTo(66, -28, 54, 6, 34, 10); ctx.bezierCurveTo(20, 12, 8, 8, 2, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F9D3A8';
    ctx.beginPath(); ctx.moveTo(9, 1); ctx.bezierCurveTo(14, -15, 30, -29, 43, -25); ctx.bezierCurveTo(46, -13, 38, 2, 28, 4); ctx.bezierCurveTo(20, 5, 14, 4, 9, 1); ctx.fill();
    ctx.fillStyle = '#FAF5E8';
    for (const [px, py, pr] of [[50, -28, 3], [53, -18, 2.4], [48, -7, 2.2], [33, 27, 2.8], [26, 33, 2]]) { circle(px, py, pr); ctx.fill(); }
    ctx.fillStyle = '#C9705F'; ellipse(22, 20, 5, 6.5, -0.5); ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = '#6B5344'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-1, -14); ctx.quadraticCurveTo(-4, -28, -13, -31); ctx.moveTo(1, -14); ctx.quadraticCurveTo(4, -28, 13, -31); ctx.stroke();
  ctx.fillStyle = '#6B5344';
  for (const k of [-1, 1]) { circle(k * 13, -31, 2.2); ctx.fill(); }
  ellipse(0, 6, 4.6, 19); ctx.fill();
  circle(0, -13, 5.4); ctx.fill();
  ctx.restore();
}

function drawChute(x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#B79A70'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(0, 0); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 27, PI * 1.08, PI * 1.92); ctx.fill();
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = -6; i <= 6; i++) {
    const a = i * 0.21 + sin(time * 3 + i) * 0.02, tx = sin(a) * 27, ty = -cos(a) * 27;
    ctx.moveTo(0, 0); ctx.lineTo(tx, ty);
    for (const k of [-0.4, 0, 0.4]) { ctx.moveTo(tx, ty); ctx.lineTo(tx + sin(a + k) * 6, ty - cos(a + k) * 6); }
  }
  ctx.stroke();
  ctx.restore();
}

function drawItem(it) {
  const y = it.y + sin(time * 2.4 + it.ph) * 3;
  if (y < cam - 40) return;
  if (FLIGHTS[it.kind]) {
    ctx.fillStyle = 'rgba(255,248,220,.55)';
    circle(it.x, y, 27 + sin(time * 3) * 2); ctx.fill();
    if (it.kind === 'bee') drawBee(it.x, y + 2, 0.95);
    else if (it.kind === 'butterfly') drawButterfly(it.x, y, 0.62, 5);
    else drawChute(it.x, y + 4, 0.75);
  } else if (it.kind === 'dew') {
    const g = ctx.createLinearGradient(it.x - 5, y - 9, it.x + 5, y + 8);
    g.addColorStop(0, '#F2FCFD'); g.addColorStop(1, '#7FBFCF');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(90,150,165,.75)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(it.x, y - 11); ctx.bezierCurveTo(it.x + 3, y - 4, it.x + 7.5, y - 1, it.x + 7.5, y + 3); ctx.arc(it.x, y + 3, 7.5, 0, PI); ctx.bezierCurveTo(it.x - 7.5, y - 1, it.x - 3, y - 4, it.x, y - 11);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ellipse(it.x - 2.6, y + 1, 1.5, 2.6, 0.4); ctx.fill();
  } else {
    ctx.save();
    ctx.translate(it.x, y);
    ctx.fillStyle = 'rgba(246,211,101,.3)'; circle(0, 0, 17); ctx.fill();
    ctx.rotate(time * 0.8);
    ctx.fillStyle = '#EFB944';
    for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.beginPath(); ctx.moveTo(-2.7, -8.5); ctx.lineTo(0, -14.5); ctx.lineTo(2.7, -8.5); ctx.fill(); }
    ctx.fillStyle = '#F9DE86'; circle(0, 0, 8.3); ctx.fill();
    ctx.strokeStyle = '#E3A93B'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }
}

function drawHazard(z) {
  if (z.y < cam - 40) return;
  ctx.save();
  if (z.kind === 'bug') {
    const breathe = z.away ? 1 : 1 + sin(time * 2 + z.ph) * 0.035;
    ctx.translate(z.x, z.y);
    ctx.globalAlpha = clamp(2.5 - z.away, 0, 1);
    ctx.scale(z.side, 1);
    if (z.away) {
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (const k of [-1, 1]) { ellipse(k * 9, -20, 5, 12, k * (0.8 + sin(time * 60) * 0.4)); ctx.fill(); }
    }
    ctx.scale(1, breathe);
    ctx.fillStyle = '#5A4640'; circle(-12, -7, 6.5); ctx.fill();
    ctx.fillStyle = '#CF6A55';
    ctx.beginPath(); ctx.arc(1, 0, 14.5, PI, 0); ctx.quadraticCurveTo(1, 3, -13.5, 0); ctx.fill();
    ctx.fillStyle = '#5A4640';
    for (const [x, y, r] of [[-6, -6, 2.2], [1, -10, 2.4], [8, -6, 2.2], [2, -3.5, 1.7]]) { circle(x, y, r); ctx.fill(); }
    ctx.strokeStyle = '#FAF5E8'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-14, -7.5, 2.1, 0.2, PI - 0.2); ctx.stroke();
    if (!z.away) {
      ctx.scale(z.side, 1);
      ctx.fillStyle = '#5F5A6E'; ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const t = mod(time * 0.45 + i / 3, 1);
        ctx.globalAlpha = sin(t * PI) * 0.85;
        ctx.font = `700 ${7 + t * 6}px ${FONT}`;
        ctx.fillText('z', -z.side * 14 + sin(t * 6) * 3 - z.side * t * 6, -15 - t * 24);
      }
    }
  } else {
    ctx.translate(z.side > 0 ? W + 4 : -4, z.y + z.hit * sin(time * 40) * 1.5);
    ctx.scale(-z.side, 1);
    ctx.rotate(sin(time * 0.9 + z.ph) * 0.025);
    ctx.lineCap = 'round';
    const path = (o) => { ctx.beginPath(); ctx.moveTo(-6, o); ctx.bezierCurveTo(24, -13 + o, 44, 13 + o, 72, o); ctx.bezierCurveTo(98, -10 + o, 106, 8 + o, 94, 9 + o); };
    // Dornen
    ctx.fillStyle = z.worn ? '#D8402F' : '#B9604A';
    const spike = z.worn ? 15 : 12;
    for (const [x, y, d] of [[12, -4, -1], [25, -3, -1], [32, 5, 1], [44, 5, 1], [52, 0, -1], [62, 5, 1], [74, -3, -1], [86, -5, -1]]) {
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 1, y + d * spike); ctx.lineTo(x + 4, y); ctx.fill();
    }
    // Verbraucht: rötlich, längere Dornen, keine Blüte mehr
    ctx.strokeStyle = z.worn ? '#7A3B3A' : '#5F7F52'; ctx.lineWidth = 7; path(0); ctx.stroke();
    ctx.strokeStyle = z.worn ? '#B4645A' : '#86A874'; ctx.lineWidth = 2.4; path(-1.2); ctx.stroke();
    if (!z.worn) blossom(66, 1, 7.5, '#D98A6C', 0.3, '#F6D365', 5);
  }
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = min(1, (p.life / p.max) * 1.8);
    ctx.fillStyle = p.c;
    if (p.kind === 'seed') dandelionSeed(p.x, p.y, p.r, p.rot * 0.2, p.c);
    else if (p.kind === 'spore') { ctx.globalAlpha *= 0.6; circle(p.x, p.y, p.r * (1.6 - (p.life / p.max) * 0.6)); ctx.fill(); }
    else if (p.kind === 'haze') { ctx.globalAlpha *= 0.34; glowAt(POLLEN, p.x, p.y, p.r * 1.5); }   // Schimmer
    else if (p.kind === 'glint') {                    // funkelndes Sternchen mit hellem Kern
      const r = p.r * (0.35 + 0.85 * abs(sin(time * 5 + p.ph)));
      sparkle(p.x, p.y, r * 1.5);
      ctx.fillStyle = '#FFF8DC'; sparkle(p.x, p.y, r * 0.75);
    }
    else if (p.kind === 'star') { ctx.globalAlpha *= 0.55 + 0.45 * sin(time * 9 + p.ph); sparkle(p.x, p.y, p.r * 1.7); }
    else if (p.kind === 'petal') { ellipse(p.x, p.y, p.r, p.r * (0.35 + 0.3 * abs(sin(p.rot))), p.rot); ctx.fill(); }
    else if (p.kind === 'leaf') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); leafShape(p.r * 2.4, p.r * 1.1); ctx.fill(); ctx.restore(); }
    else { circle(p.x, p.y, p.r); ctx.fill(); }
  }
  ctx.textAlign = 'center';
  ctx.font = `800 17px ${FONT}`;
  ctx.lineWidth = 4; ctx.lineJoin = 'round';
  for (const f of floaters) {
    ctx.globalAlpha = min(1, (0.9 - f.t) * 3);
    ctx.strokeStyle = 'rgba(250,245,232,.95)'; ctx.fillStyle = '#A05B22';
    const x = clamp(f.x, 22, W - 22);
    ctx.strokeText(f.text, x, f.y); ctx.fillText(f.text, x, f.y);
  }
  ctx.globalAlpha = 1;
}

/* ───────────── 10 · Figur ───────────── */
const FONT = 'ui-rounded, "SF Pro Rounded", Nunito, Quicksand, "Segoe UI", system-ui, sans-serif';

function sparkle(x, y, r) {
  const c = r * 0.16;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + c, y - c, x + r, y); ctx.quadraticCurveTo(x + c, y + c, x, y + r);
  ctx.quadraticCurveTo(x - c, y + c, x - r, y); ctx.quadraticCurveTo(x - c, y - c, x, y - r);
  ctx.fill();
}

/** Richtet den Kopfschmuck am Scheitel aus, er schwingt der Bewegung nach. */
function onHead(p, y, draw) {
  ctx.save();
  ctx.translate(-p.look * 1.5, y);
  ctx.rotate(-p.lean * 1.6);
  draw();
  ctx.restore();
}

/* Zeichenhilfen für die Skins */
const paint = (fill, line, w = 1.4) => {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (line) { ctx.strokeStyle = line; ctx.lineWidth = w; ctx.stroke(); }
};
const at = (x, y, rot, draw) => { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); draw(); ctx.restore(); };
const curve = (...pts) => { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 4) ctx.quadraticCurveTo(...pts.slice(i, i + 4)); };
/** Glatter, runder Körper */
const smooth = (top = -40, w = 22.5) => {
  ctx.beginPath();
  ctx.moveTo(0, top);
  ctx.bezierCurveTo(w * 0.72, top, w, -30, w, -17);
  ctx.bezierCurveTo(w, -4, w * 0.6, 1, 0, 1);
  ctx.bezierCurveTo(-w * 0.6, 1, -w, -4, -w, -17);
  ctx.bezierCurveTo(-w, -30, -w * 0.72, top, 0, top);
  ctx.closePath();
};
/** Blüte mit Kontur, damit sie auch klein lesbar bleibt */
const flower = (x, y, r, petal, line, heart, n = 5, rot = 0) => at(x, y, rot, () => {
  for (let i = 0; i < n; i++) at(0, 0, (i / n) * TAU - PI / 2, () => { ellipse(r * 0.6, 0, r * 0.48, r * (n > 6 ? 0.25 : 0.4)); paint(petal, line, 1); });
  circle(0, 0, r * 0.32); paint(heart, line, 0.8);
});
const star5 = (x, y, r, rot = 0) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot - PI / 2 + (i * PI) / 5, q = i % 2 ? r * 0.48 : r; ctx.lineTo(x + cos(a) * q, y + sin(a) * q); }
  ctx.closePath();
};
/** Lavendelrispe, wächst vom Ursprung nach oben */
const spike = (len, s = 1, stem = 6) => {
  curve(0, 3, 0, -len / 2, 0, -len); paint(null, '#7E9A6C', 2.2);
  for (let y = stem; y <= len; y += 4.4 * s) {
    const w = lerp(5, 3, y / len) * s;
    for (const k of [-1, 1]) { ellipse(k * w * 0.7, -y, w * 0.85, 3 * s, k * -0.6); paint(k < 0 ? '#A98FDB' : '#8F74C6', '#6B5796', 0.9); }
  }
  ellipse(0, -len - 2, 2.6 * s, 3.4 * s); paint('#C3AEEB', '#6B5796', 0.9);
};

/*
 * Skins ändern nur Aussehen und Partikel, nie Körpermaße oder Physik.
 * body = Verlauf von hell nach dunkel, line = Kontur, Füße und Arme
 * back / front = Schmuck hinter bzw. vor dem Körper, burst = beim Absprung, trail = Schweif
 * Optional: shape = eigener Körperumriss, marks = Muster auf dem Körper, face = Gesichtsfarbe
 */
const SKINS = {
  moss: {
    name: 'Moos-Keimling', note: 'Frischer Spross mit Blättern', price: 0,
    body: ['#C5DFB4', '#98C08A', '#7BA772'], line: '#5F8258',
    back(p) {
      onHead(p, -36, () => {
        ctx.strokeStyle = '#5F8258'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, -6); ctx.stroke();
        ctx.translate(0, -5);
        for (const k of [-1, 1]) {
          ctx.save();
          ctx.scale(k, 1);
          ctx.rotate(-0.42 + p.leaf * 0.75 + sin(time * 3 + k) * 0.05);
          ctx.fillStyle = k < 0 ? '#C9D98B' : '#F6D365';
          leafShape(18, 9.5); ctx.fill();
          ctx.strokeStyle = '#6C8D5B'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(12, 0); ctx.stroke();
          ctx.restore();
        }
      });
    },
  },
  sunflower: {
    name: 'Sonnenblumen-Knirps', note: 'Verstreut warme Sonnenpollen', price: 300,
    body: ['#FFE9A8', '#F6CB5E', '#DFA53C'], line: '#A8732A',
    front(p) {
      onHead(p, -32, () => {
        ctx.rotate(p.leaf * 0.08);
        ellipse(0, 0, 29, 6.4); paint('#E9CB8B', '#9A6E34', 1.7);
        ellipse(0, -1, 22, 3.6); paint(null, '#C79F5C', 1);
        ctx.beginPath(); ctx.moveTo(-16, -1.5); ctx.bezierCurveTo(-16, -15, -11, -18, 0, -18); ctx.bezierCurveTo(11, -18, 16, -15, 16, -1.5); ctx.quadraticCurveTo(0, 3, -16, -1.5); ctx.closePath(); paint('#F3DBA0', '#9A6E34', 1.7);
        curve(-13, -11, 0, -8, 13, -11); paint(null, '#D3AE6C', 1.1);
        curve(-15.4, -4.5, 0, -0.5, 15.4, -4.5); paint(null, '#D98A6C', 4.4);
        flower(12, -6, 8.4, '#F9C93A', '#A8732A', '#7A4A2A', 9, p.leaf * 0.4);
      });
    },
    burst: (x, y) => spawn('dot', x, y, 14, { colors: ['#F6C945', '#FFE48A', '#EDA63A'], angle: -PI / 2, spread: 1.5, v0: 40, v1: 150, r0: 1.4, r1: 3.4, g: 40, w: 18 }),
  },
  fern: {
    name: 'Farnkringel', note: 'Wirbelt kleine Farnblättchen auf', price: 450,
    body: ['#A5CC9A', '#6FA274', '#4C7D58'], line: '#365E45',
    back(p) {
      onHead(p, -36, () => {
        for (const [k, h, r] of [[-1, 11, 6], [1, 11, 6], [0, 19, 7]]) at(k * 5, 2, k * 0.55 + p.leaf * 0.35 + sin(time * 2 + k) * 0.05, () => {
          const d = k || 1;
          for (const [c, w] of [['#365E45', 5.6], ['#9CCB7C', 3]]) {
            ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, -h);
            for (let a = 0; a <= 4.9; a += 0.25) { const q = r * (1 - a / 6.4); ctx.lineTo(d * (r - cos(a) * q), -h - sin(a) * q); }
            ctx.lineJoin = 'round'; paint(null, c, w);
          }
        });
      });
    },
    burst: (x, y) => spawn('leaf', x, y, 6, { colors: ['#9CCB7C', '#6FA274', '#C5DFA0'], angle: -PI / 2, spread: 1.5, w: 18 }),
  },
  amanita: {
    name: 'Fliegenpilz-Wicht', note: 'Pustet kleine weiße Sporen', price: 600,
    body: ['#FFFBEF', '#F1E4CB', '#D9C4A2'], line: '#9A7B62',
    front(p) {
      onHead(p, -26, () => {
        ctx.rotate(p.leaf * 0.08);
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.bezierCurveTo(-26, -19, -13, -29, 0, -29);
        ctx.bezierCurveTo(13, -29, 26, -19, 26, 0);
        ctx.quadraticCurveTo(26, 3, 21, 2.4);
        ctx.quadraticCurveTo(0, -4, -21, 2.4);
        ctx.quadraticCurveTo(-26, 3, -26, 0);
        ctx.closePath();
        const g = ctx.createRadialGradient(-8, -20, 2, 0, -8, 30);
        g.addColorStop(0, '#EE7A62'); g.addColorStop(0.6, '#D4503F'); g.addColorStop(1, '#B23A33');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = '#8E2F2B'; ctx.lineWidth = 1.7; ctx.stroke();
        ctx.fillStyle = '#FFF9EC';
        for (const [x, y, rx, ry, rot] of [[-2, -20, 5, 3.8, 0], [-15, -10.5, 3.6, 4, 0.5], [12, -13, 4.2, 3.7, -0.4], [1, -8, 3.2, 2.5, 0], [20.5, -4.5, 2, 2.8, -0.3], [-22, -2.8, 1.6, 2, 0.3]]) { ellipse(x, y, rx, ry, rot); ctx.fill(); }
      });
    },
    burst: (x, y) => spawn('spore', x, y, 13, { colors: ['#FFFFFF', '#FFF9EC'], angle: -PI / 2, spread: 1.6, v0: 30, v1: 130, r0: 1.4, r1: 3.2, l0: 0.7, l1: 1.6, g: -8, w: 20 }),
  },
  dusk: {
    name: 'Abendsonne', note: 'Sprüht glühende Abendfunken', price: 800,
    body: ['#A8714C', '#7E4B34', '#5C3427'], line: '#43251D', face: '#FCEBCB',
    back(p) {
      at(-p.look, -20, p.leaf * 0.12 + sin(time * 1.6) * 0.02, () => {
        for (let i = 0; i < 11; i++) at(0, 0, PI * (0.84 + (1.32 * i) / 10), () => {
          ellipse(23.5, 0, 12, 6.8); paint('#F2B23E', '#7C2F22', 1.5);
          ellipse(20, 0, 10.5, 5); paint('#C9512F');
        });
      });
    },
    marks() { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 14 + (i / 26) * 9; circle(cos(a) * r, -20 + sin(a) * r * 0.92, 1.2); paint('#D39A5E'); } },
    burst: (x, y) => spawn('dot', x, y, 14, { colors: ['#C9512F', '#F2B23E', '#FFD98A'], angle: -PI / 2, spread: 1.5, v0: 40, v1: 150, r0: 1.4, r1: 3.4, g: 40, w: 18 }),
  },
  sakura: {
    name: 'Kirschblüten-Geist', note: 'Zieht einen Blütenschweif hinter sich her', price: 1000,
    body: ['#FFFFFF', '#FBEDEE', '#EBCBD1'], line: '#B98592',
    front(p) {
      onHead(p, -30, () => {
        curve(-19, 3, 0, -13, 19, 3); paint(null, '#8E6A5A', 2.6);
        for (const [x, y, a] of [[-14, -5, -2.4], [5, -8, -1.2], [15, -5, -0.6]]) at(x, y, a, () => { leafShape(9, 4); paint('#B4CC8E', '#7E9A62', 1); });
        for (const [x, y, r, c] of [[-18, 2, 6.4, '#F7B4C4'], [18, 2, 6.4, '#F7B4C4'], [10, -4.4, 7.2, '#FFD9E1'], [-10, -4.4, 7.2, '#FFD9E1'], [0, -6, 8.4, '#F59DB3']]) flower(x, y, r, c, '#B8607A', '#FFF1B8', 5, p.leaf * 0.4 + x * 0.05);
      });
    },
    burst: (x, y) => spawn('petal', x, y, 5, { colors: ['#F9C3CE', '#FFDDE3'], angle: -PI / 2, spread: 1.4, r0: 3, r1: 4.6, w: 18 }),
    trail: (x, y) => spawn('petal', x, y, 1, { colors: ['#F9C3CE', '#FFDDE3', '#F3AABA'], v0: 4, v1: 26, r0: 2.6, r1: 4.4, l0: 0.8, l1: 1.6, g: 26, w: 12 }),
  },
  bud: {
    name: 'Knospenkapuze', note: 'Schüttelt kräftig rosa Blütenblätter ab', price: 1200,
    body: ['#FFD3DB', '#F2A0B4', '#D4708C'], line: '#9A4562', shape: () => smooth(-40, 23),
    front(p) {
      // Blätterkapuze, das Gesicht bleibt frei
      const x = p.look * 2;
      for (const k of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(x, -47); ctx.bezierCurveTo(k * 17, -46, k * 29, -29, k * 24, -7); ctx.bezierCurveTo(k * 21, -17, k * 17 + x, -25, -k * 5 + x, -31); ctx.quadraticCurveTo(-k * 5 + x, -41, x, -47); ctx.closePath();
        ctx.lineJoin = 'round'; paint(k < 0 ? '#F48FAA' : '#F9B0C2', '#9A4562', 1.6);
      }
      onHead(p, -45, () => {
        curve(0, 0, 0, -6, 4 + p.leaf * 8, -11); paint(null, '#5F7A44', 3.6);
        ctx.beginPath(); ctx.moveTo(-11, 7); ctx.quadraticCurveTo(-8, -4, 0, -4); ctx.quadraticCurveTo(8, -4, 11, 7); ctx.quadraticCurveTo(5, 1, 0, 7); ctx.quadraticCurveTo(-5, 1, -11, 7); ctx.closePath(); paint('#A6C681', '#5F7A44', 1.4);
      });
    },
    burst: (x, y) => spawn('petal', x, y, 9, { colors: ['#F48FAA', '#F9B0C2', '#D4708C'], angle: -PI / 2, spread: 1.6, r0: 3, r1: 5, w: 20 }),
  },
  lavender: {
    name: 'Lavendel-Träumer', note: 'Hinterlässt funkelnden Sternenstaub', price: 1500,
    body: ['#FBF7FF', '#E2D6F5', '#BFAAE0'], line: '#7A66A6',
    back(p) {
      const f = 0.92 + sin(time * 4) * 0.08;
      for (const k of [-1, 1]) at(0, -20, 0, () => {
        ctx.scale(k * f, 1);
        ctx.beginPath(); ctx.moveTo(12, 6); ctx.bezierCurveTo(24, 2, 36, 8, 32, 15); ctx.bezierCurveTo(29, 21, 18, 18, 12, 10); ctx.closePath(); paint('#C5A8EE', '#6B5796', 1.5);
        ctx.beginPath(); ctx.moveTo(12, 4); ctx.bezierCurveTo(16, -20, 34, -26, 39, -17); ctx.bezierCurveTo(43, -6, 32, 6, 12, 7); ctx.closePath(); paint('#9A7FD6', '#5E4A9C', 1.5);
        ellipse(30, -12, 5.4, 4.2, -0.7); paint('#E9DCFF'); circle(30, -12, 1.9); paint('#F6D365'); ellipse(26, 11.5, 3.4, 2.4, 0.4); paint('#F1E6FF');
      });
      onHead(p, -37, () => { for (const k of [-1, 1]) at(k * 4, 2, k * 0.42 + p.leaf * 0.5 + sin(time * 2 + k) * 0.05, () => spike(18, 0.8, 10)); });
    },
    burst: (x, y) => spawn('star', x, y, 9, { colors: ['#FFF3B8', '#FFFFFF', '#CDB6F5'], angle: -PI / 2, spread: 1.5, v0: 40, v1: 150, r0: 2, r1: 3.8, g: 20, w: 18 }),
    trail: (x, y) => spawn('star', x, y, 1, { colors: ['#FFF3B8', '#FFFFFF', '#B79BEA'], v0: 4, v1: 24, r0: 1.6, r1: 3.2, l0: 0.7, l1: 1.4, g: 12, w: 14 }),
  },
  nightcap: {
    name: 'Schlafmütze', note: 'Lässt kleine Traumsterne aufsteigen', price: 1800,
    body: ['#F3ECFB', '#D5C5EC', '#B09AD4'], line: '#75609F',
    front(p) {
      onHead(p, -28, () => {
        ctx.rotate(p.leaf * 0.05);
        const s = p.leaf * 10;
        const hat = () => { ctx.beginPath(); ctx.moveTo(-21, 0); ctx.bezierCurveTo(-21, -20, -6, -28, 6, -25); ctx.bezierCurveTo(20, -23, 29 + s, -14, 29 + s, 1); ctx.bezierCurveTo(24 + s, -7, 20, -9, 18, -9); ctx.quadraticCurveTo(21, -5, 21, 0); ctx.quadraticCurveTo(0, -7, -21, 0); ctx.closePath(); };
        const g = ctx.createLinearGradient(-14, -24, 20, 2); g.addColorStop(0, '#8E76CC'); g.addColorStop(1, '#5E4A9C');
        ctx.lineJoin = 'round'; hat(); paint(g, '#45357A', 1.7);
        for (const [x, y, r] of [[-9, -13, 4], [4, -18, 3.2], [9, -9.5, 2.8], [20, -14, 2.4]]) { star5(x, y, r, x); paint('#FFE9A0'); }
        curve(-20, 1, 0, -6, 20, 1); paint(null, '#75609F', 7.4); curve(-20, 1, 0, -6, 20, 1); paint(null, '#F8F2FF', 4.8);
        circle(29 + s, 3, 4.8); paint('#F8F2FF', '#75609F', 1.4);
      });
    },
    burst: (x, y) => spawn('star', x, y, 7, { colors: ['#FFE9A0', '#F8F2FF', '#8E76CC'], angle: -PI / 2, spread: 1.2, v0: 20, v1: 80, r0: 2.4, r1: 4.4, l0: 1, l1: 1.9, g: -14, w: 22 }),
  },
};

function drawPlayer() {
  const p = player;
  const draw = (x) => {
    ctx.save();
    ctx.translate(x, p.y);
    if (combo > 1 && state !== 'over') {              // goldener Schein, wächst mit der Combo
      ctx.globalAlpha = 0.2 + comboFactor() * 0.13;
      glowAt(POLLEN, 0, -19, 40 + comboFactor() * 6);
      ctx.globalAlpha = 1;
    }
    if (p.safe > 0 && !p.boost) ctx.globalAlpha = 0.72 + 0.28 * sin(time * 24);
    drawSprite();
    ctx.restore();
  };
  draw(p.x);
  // Zweites Bild am gegenüberliegenden Rand, damit das Wrapping nahtlos wirkt
  if (p.x < 48) draw(p.x + W);
  if (p.x > W - 48) draw(p.x - W);
}

/** Flauschiger Körper, der Standardumriss */
function fluffyShape() {
  ctx.beginPath();
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU + PI / 2, b = a - TAU / n / 2;
    const px = cos(a) * 20, py = -19 + sin(a) * 18.5;
    if (!i) ctx.moveTo(px, py);
    else ctx.quadraticCurveTo(cos(b) * 23.6, -19 + sin(b) * 21.6, px, py);
  }
  ctx.closePath();
}

/** Waldgeist im gewählten Skin, Ursprung zwischen den Füßen. */
function drawSprite(p = player, skin = SKINS[garden.skin]) {
  const over = p === player && state === 'over';
  const chute = (p.boost && p.boost.kind === 'chute') || p.glide > 0 || over;
  const bee = p.boost && p.boost.kind === 'bee';
  const fly = p.boost && p.boost.kind === 'butterfly';
  ctx.rotate(p.lean);
  if (chute) drawChute(0, -72, 1.15);
  if (fly) drawButterfly(0, -22, 1.05, 17);
  if (bee) { ctx.save(); ctx.scale(p.look < 0 ? -1 : 1, 1); drawBee(0, 6, 1.5); ctx.restore(); ctx.translate(0, -8); }
  const sy = p.sq, sx = 1 / Math.sqrt(sy);
  ctx.scale(sx, sy);
  ctx.lineCap = 'round';

  skin.back?.(p);

  // Füße
  ctx.fillStyle = skin.line;
  const tuck = clamp(p.vy / 700, -1, 1) * 2;
  for (const k of [-1, 1]) { ellipse(k * 8 + p.look * 1.5, -2 - tuck * 0.5, 5.4, 3.4, k * tuck * 0.12); ctx.fill(); }

  (skin.shape || fluffyShape)();
  const g = ctx.createRadialGradient(-6, -29, 3, 0, -18, 25);
  skin.body.forEach((c, i) => g.addColorStop([0, 0.6, 1][i], c));
  ctx.fillStyle = g; ctx.fill();
  if (skin.marks) { ctx.save(); ctx.clip(); skin.marks(p); ctx.restore(); (skin.shape || fluffyShape)(); }
  ctx.strokeStyle = skin.line; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();

  // Gesicht wandert in Blickrichtung
  const fx = p.look * 5;
  ctx.fillStyle = skin.face || '#FAF5E8'; ellipse(fx * 0.8, -14.5, 13.5, 11); ctx.fill();
  ctx.fillStyle = 'rgba(232,150,135,.75)';
  ellipse(fx - 11, -13, 3.4, 2.4); ctx.fill(); ellipse(fx + 11, -13, 3.4, 2.4); ctx.fill();

  ctx.strokeStyle = ctx.fillStyle = '#39463A';
  ctx.lineWidth = 1.9;
  const happy = p.boost || over;
  for (const k of [-1, 1]) {
    const ex = fx + k * 6.6, ey = -19;
    if (p.stun > 0) {
      ctx.beginPath(); ctx.moveTo(ex - k * 2.8, ey - 2.5); ctx.lineTo(ex + k * -0.2 + k * 2, ey); ctx.lineTo(ex - k * 2.8, ey + 2.5); ctx.stroke();
    } else if (happy) {
      ctx.beginPath(); ctx.arc(ex, ey + 1.5, 3, PI + 0.2, -0.2); ctx.stroke();
    } else {
      const open = p.blink > 0 ? 0.12 : 1;
      const dy = clamp(p.vy / 800, -1, 1) * 1.2;
      ctx.fillStyle = '#39463A'; ellipse(ex, ey + dy, 3.1, 4.2 * open); ctx.fill();
      if (open === 1) { ctx.fillStyle = '#FFFFFF'; circle(ex + 1, ey + dy - 1.6, 1.25); ctx.fill(); circle(ex - 1.1, ey + dy + 1.6, 0.6); ctx.fill(); }
    }
  }
  ctx.strokeStyle = '#39463A'; ctx.lineWidth = 1.7;
  if (p.stun > 0) { ctx.beginPath(); ctx.moveTo(fx - 3, -11); ctx.quadraticCurveTo(fx - 1.5, -13, fx, -11); ctx.quadraticCurveTo(fx + 1.5, -9, fx + 3, -11); ctx.stroke(); }
  else if (p.vy > 420) { ctx.fillStyle = '#8E4B40'; ellipse(fx, -10.5, 2.1, 2.8); ctx.fill(); }
  else if (p.vy < -330 || happy) { ctx.fillStyle = '#8E4B40'; ctx.beginPath(); ctx.arc(fx, -12.5, 3.6, 0, PI); ctx.fill(); }
  else { ctx.beginPath(); ctx.arc(fx, -13.5, 3, 0.25, PI - 0.25); ctx.stroke(); }

  skin.front?.(p);

  if (bee || fly || chute) {                                 // Ärmchen
    ctx.strokeStyle = skin.line; ctx.lineWidth = 4;
    ctx.beginPath();
    if (chute) { ctx.moveTo(-15, -27); ctx.quadraticCurveTo(-12, -40, -2, -45); ctx.moveTo(15, -27); ctx.quadraticCurveTo(12, -40, 2, -45); }
    else { ctx.moveTo(-14, -9); ctx.lineTo(-18, -3); ctx.moveTo(14, -9); ctx.lineTo(18, -3); }
    ctx.stroke();
  }
}

/** Vorschaubild eines Skins auf einer eigenen kleinen Fläche. */
function drawSkinPreview(target, id, i) {
  const size = Math.round(target.clientWidth * min(window.devicePixelRatio || 1, 3));
  if (!size) return;
  if (target.width !== size) target.width = target.height = size;
  const game = ctx;
  ctx = target.getContext('2d');
  ctx.setTransform(size / 80, 0, 0, size / 80, 0, 0);
  ctx.clearRect(0, 0, 80, 80);
  ctx.translate(40, 72);
  const t = time * 2.2 + i;
  drawSprite({ look: sin(t * 0.3), lean: 0, vy: 0, sq: 1 + sin(t) * 0.03, leaf: sin(t) * 0.15, stun: 0, glide: 0, boost: null, blink: mod(t, 7) < 0.3 ? 1 : 0 }, SKINS[id]);
  ctx = game;
}

/** Kleine Landschaft im Licht einer Tageszeit. */
function drawThemePreview(target, id) {
  const w = Math.round(target.clientWidth * min(window.devicePixelRatio || 1, MAX_DPR));
  if (!w) return;
  const saved = [ctx, theme, H, cam];
  H = 300;
  target.width = w;
  target.height = Math.round((w * H) / W);
  ctx = target.getContext('2d');
  theme = THEMES[id];
  cam = restCam();
  ctx.setTransform(w / W, 0, 0, w / W, 0, 0);
  drawBackground();
  ctx.translate(0, -cam);
  drawMeadow(false);
  drawPlatform({ type: 'mushroom', x: 210, y: -70, w: 74, dip: 0, gone: 0, born: -9, ph: 1, flip: 1, r: [] });
  drawMeadow(true);
  [ctx, theme, H, cam] = saved;
}

/* ───────────── 9b · Wegmarken: Meilensteine und Rekordgirlande ───────────── */
/*
 * Reine Verzierung hinter den Plattformen, ohne Einfluss auf die Physik. Der Ursprung liegt auf der
 * markierten Höhe in der Bildmitte. Jede Marke wird einmal vorgezeichnet und danach nur noch als Bild
 * kopiert, live bewegen sich bloß Lampionschein und Funkeln.
 * lamps = [x, y] der Lampions, glints = Anzahl der Funken
 */
const MARK_TOP = -185, MARK_BOTTOM = 215;             // Ausdehnung des Bildes um die markierte Höhe
const archAt = (t, top = -34, bottom = 200, span = 214) => [-cos(t * PI) * span, bottom - sin(t * PI) ** 0.7 * (bottom - top)];

/** Zieht einen Strang entlang path(t), t = 0..1. */
function strand(path, color, width, wave = 0, phase = 0) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const [x, y] = path(i / 60), o = sin(i * 0.75 + phase) * wave;
    if (i) ctx.lineTo(x + o * 0.5, y + o); else ctx.moveTo(x, y);
  }
  ctx.stroke();
}
/** Verteilt n Elemente gleichmäßig entlang path; draw(x, y, Index). */
function along(path, n, draw) {
  for (let i = 0; i < n; i++) draw(...path((i + 0.5) / n), i);
}
function foliage(path, n, colors, size, seed = 0) {
  along(path, n, (x, y, i) => at(x, y, hash(i + seed) * TAU, () => { ctx.fillStyle = colors[i % colors.length]; leafShape(size * (0.75 + hash(i + seed + 50) * 0.5), size * 0.5); ctx.fill(); }));
}
function blossoms(path, n, colors, r, seed = 0, spread = 8, heart) {
  along(path, n, (x, y, i) => blossom(x + (hash(i + seed) - 0.5) * spread, y + (hash(i + seed + 9) - 0.5) * spread, r * (0.75 + hash(i + seed + 20) * 0.5), colors[i % colors.length], i, heart));
}
function rose(x, y, r, [dark, mid, light]) {
  ctx.fillStyle = dark; ctx.beginPath();
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + x; ctx.moveTo(x, y); ctx.arc(x + cos(a) * r * 0.45, y + sin(a) * r * 0.45, r * 0.62, 0, TAU); }
  ctx.fill();
  ctx.fillStyle = mid; circle(x, y, r * 0.68); ctx.fill();
  ctx.strokeStyle = light; ctx.lineWidth = r * 0.15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, r * 0.48, 0.4, 3.4); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.22, 3.2, 6.6); ctx.stroke();
}
function sunflower(x, y, r) {
  for (const [color, o, k] of [['#E0A03C', 0, 1], ['#F6D365', 0.22, 0.9]]) {
    ctx.fillStyle = color;
    for (let i = 0; i < 14; i++) at(x, y, o + (i / 14) * TAU, () => { leafShape(r * k, r * 0.3); ctx.fill(); });
  }
  ctx.fillStyle = '#8A5A3C'; circle(x, y, r * 0.4); ctx.fill();
  ctx.fillStyle = '#B57B4C'; circle(x, y, r * 0.22); ctx.fill();
}
function lampion(x, y, color = '#F2B277') {
  ctx.strokeStyle = '#A9785C'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(x, y - 44); ctx.lineTo(x, y - 11); ctx.stroke();
  ctx.fillStyle = color; ellipse(x, y, 11, 12.5); ctx.fill();
  ctx.fillStyle = 'rgba(255,246,208,.75)'; ellipse(x, y + 1, 5.5, 9); ctx.fill();
  ctx.fillStyle = '#A9785C';
  ctx.beginPath(); ctx.roundRect(x - 5.5, y - 14, 11, 3.6, 1.5); ctx.roundRect(x - 5.5, y + 10.5, 11, 3.6, 1.5); ctx.fill();
}
/** Traube aus kleinen Blüten, die nach unten schmaler und heller wird. */
function raceme(x, y, len, colors, seed) {
  for (let d = 0, i = 0; d < len; d += 4.6, i++) {
    const w = 10 * (1 - d / len) ** 0.7 + 1.5;
    ctx.fillStyle = colors[min(colors.length - 1, floor((d / len) * colors.length))];
    for (const k of [-1, 0, 1]) { ellipse(x + k * w * 0.62 + (hash(seed + i * 3 + k) - 0.5) * 4, y + d, 4.4, 3.6, k * 0.5); ctx.fill(); }
  }
}
function plaque(text, x, y, size, fill, line, color = '#7A4F35') {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + size * 1.5, h = size * 1.75;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  paint(fill, line, 2.5);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + size * 0.06);
  ctx.textBaseline = 'alphabetic';
  return w;
}

const GREENS = ['#8DB580', '#A8C69F', '#7FA374'];
const HONEY = ['#E3B04B', '#F6D365', '#F0C25A'];
const MILESTONES = [
  { m: 500, lamps: [], glints: 0, draw() {            // schlichter Blütenbogen
    strand(archAt, '#7F9F5F', 4, 3);
    foliage(archAt, 46, GREENS, 15);
    blossoms(archAt, 20, PETALS, 8.5);
    return ['#FAF5E8', '#A8C69F'];
  } },
  { m: 1000, lamps: [[-150, 62], [-88, 44], [88, 44], [150, 62]], glints: 3, draw() {   // Lampionbogen
    strand(archAt, '#A9785C', 4, 5); strand(archAt, '#7F9F5F', 4, 5, PI);
    foliage(archAt, 64, GREENS, 17);
    blossoms(archAt, 28, ['#E8A598', '#FAF5E8', '#F3C6BC'], 10);
    return ['#FFF3DC', '#D98A6C'];
  } },
  { m: 2000, lamps: [], glints: 6, draw() {           // Glyzinienlaube
    strand(archAt, '#8A6450', 9, 4); strand(archAt, '#B08468', 4, 6, 2);
    along((t) => archAt(0.12 + t * 0.76), 19, (x, y, i) => { if (abs(x) > 42) raceme(x, y + 4, 48 + hash(i + 3) * 62, ['#8F7BB8', '#A995CC', '#C7B6E2', '#E6DBF3'], i * 40); });
    foliage(archAt, 74, ['#8DB580', '#A8C69F', '#B9CF95'], 17);
    blossoms(archAt, 18, ['#C7B6E2', '#FAF5E8'], 9);
    return ['#F6F0FB', '#A995CC', '#5D4B86'];
  } },
  { m: 3000, lamps: [[-128, 66], [128, 66]], glints: 8, draw() {    // Rosentor mit Kranz
    strand(archAt, '#7F9F5F', 6, 7); strand(archAt, '#6C8D5B', 6, 7, PI);
    const ring = (t) => [cos(t * TAU) * 84, sin(t * TAU) * 56];
    foliage(archAt, 100, GREENS, 19); foliage(ring, 46, GREENS, 17, 200);
    const reds = ['#C9705F', '#E08F80', '#F7D0C6'], pinks = ['#E3A29A', '#F3C6BC', '#FFF3EE'], cream = ['#E9D3A6', '#FAF0D2', '#D9B77C'];
    along(archAt, 27, (x, y, i) => rose(x + (hash(i) - 0.5) * 12, y + (hash(i + 5) - 0.5) * 12, 9 + hash(i + 8) * 5, [reds, pinks, cream][i % 3]));
    along(ring, 15, (x, y, i) => rose(x, y, 8 + (i % 3) * 2, [reds, pinks, cream][i % 3]));
    return ['#FFF4EF', '#D98A6C'];
  } },
  { m: 5000, lamps: [[-164, 82], [-112, 62], [112, 62], [164, 82]], glints: 11, draw() {   // Sonnentor
    for (let i = 0; i < 32; i++) at(0, 0, (i / 32) * TAU, () => { ctx.fillStyle = i % 2 ? 'rgba(246,211,101,.75)' : 'rgba(255,240,184,.8)'; leafShape(i % 2 ? 142 : 108, 13); ctx.fill(); });
    const inner = (t) => archAt(t, -6, 200, 192);
    strand(archAt, '#D9A441', 7, 6); strand(archAt, '#F6D365', 4, 6, PI); strand(inner, '#E3B04B', 2.5, 3);
    foliage(archAt, 104, ['#C9BE6A', '#A8C69F', '#E3C766'], 19);
    blossoms(inner, 30, ['#FFF3C4', '#FAF5E8', '#F6D365'], 7, 60, 6, '#D98A6C');
    along(archAt, 17, (x, y, i) => sunflower(x, y, 15 + (i % 3) * 3.5));
    along((t) => [cos(t * TAU) * 78, sin(t * TAU) * 46], 18, (x, y, i) => blossom(x, y, 9.5, HONEY[i % 3], i, '#C9704F', 8));
    return ['#FFF6D8', '#E3A93B'];
  } },
  { m: 10000, lamps: [[-178, 104], [-142, 76], [-100, 98], [-62, 82], [62, 82], [100, 98], [142, 76], [178, 104]], glints: 16, draw() {   // leuchtende Baumkrone
    for (const k of [-1, 1]) {
      ctx.save(); ctx.scale(k, 1); ctx.strokeStyle = '#8A6450'; ctx.lineCap = 'round';
      for (const [w, ...p] of [[24, 222, 210, 196, 60, 150, -30], [14, 180, 30, 120, -40, 10, -78], [10, 160, -10, 150, -80, 92, -128], [8, 196, 90, 140, 40, 88, 30]]) { ctx.lineWidth = w; curve(...p); ctx.stroke(); }
      ctx.restore();
    }
    const crown = (o) => (t) => archAt(t, -96 + o, 120 + o * 0.5, 206 - o * 0.4);
    for (const [o, colors, r] of [[-26, ['#B98BAF', '#C99DB6'], 38], [6, ['#D98A6C', '#E8A598'], 33], [32, ['#EDB06B', '#F0C25A'], 25]]) {
      along(crown(o), 21, (x, y, i) => { ctx.fillStyle = colors[i % 2]; circle(x + (hash(i + o) - 0.5) * 14, y + (hash(i + o + 7) - 0.5) * 22, r * (0.8 + hash(i + 70) * 0.35)); ctx.fill(); });
    }
    for (const [o, n, r, s] of [[-52, 34, 8, 1], [-26, 38, 9.5, 2], [2, 36, 10, 3], [32, 34, 9, 4]]) blossoms(crown(o), n, ['#FAF5E8', '#F6D365', '#F3C6BC', '#FFE9A8', '#E8A598'], r, s * 100, 24, s % 2 ? '#D98A6C' : '#F6D365');
    foliage(crown(46), 70, ['#F6D365', '#E3B04B', '#A8C69F'], 17, 30);
    for (const x of [-124, -82, 82, 124]) raceme(x, 0, 62, ['#F0C25A', '#F6D365', '#FFE9A8', '#FFF6D8'], x + 300);
    along((t) => [cos(t * TAU) * 92, sin(t * TAU) * 44], 20, (x, y, i) => (i % 2 ? rose(x, y, 11, ['#D9A441', '#F6D365', '#FFF6D8']) : blossom(x, y, 11, '#FFFAF0', i, '#F6D365', 8)));
    at(0, -50, 0, () => {                             // Krone aus Blättern
      for (const a of [-1.05, -0.55, 0, 0.55, 1.05]) at(0, 6, a - PI / 2, () => { leafShape(a ? 40 : 50, 13); paint('#F6D365', '#C98F35', 1.8); });
      blossom(0, 2, 13, '#E8A598', 0, '#FFF6D8', 8);
    });
    return ['#FFF8DE', '#D9A441'];
  } },
];

/** Girlande auf der größten bisher erreichten Höhe. */
function drawRecordGarland(m) {
  const swag = (a, b) => (t) => [lerp(a, b, t), -26 + sin(t * PI) * 26];
  for (const [i, [a, b]] of [[-214, -2], [2, 214]].entries()) {
    const path = swag(a, b);
    strand(path, '#7F9F5F', 2.5);
    along(path, 9, (x, y, j) => {                     // Wimpel zwischen den Blüten
      ctx.fillStyle = ['#F6D365', '#E8A598', '#A8C69F'][j % 3];
      ctx.beginPath(); ctx.moveTo(x - 8, y + 1); ctx.lineTo(x + 8, y + 1); ctx.lineTo(x, y + 17); ctx.fill();
    });
    foliage(path, 26, GREENS, 11, i * 60);
    blossoms(path, 12, ['#FAF5E8', '#F6D365', '#E8A598', '#D98A6C'], 7, i * 30, 5);
  }
  rose(0, -26, 12, ['#D98A6C', '#E8A598', '#FAF5E8']);
  plaque(`Rekord ${m.toLocaleString('de-DE')} m`, -108, 25, 13, '#FAF5E8', '#F6D365');
}

let marks = [];
/** Legt die Marken für den Run fest; der Rekord bleibt dabei auf dem Stand vom Start. */
function placeMarks() {
  marks = MILESTONES.map((kind, tier) => ({ m: kind.m, kind, tier }));
  if (garden.top >= 50) marks.push({ m: garden.top, kind: null, tier: -1 });
  for (const mark of marks) { mark.y = FLOWER_Y - mark.m * PX_PER_M; mark.passed = false; mark.image = null; }
}

function markImage(mark, k) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * k);
  c.height = Math.round((MARK_BOTTOM - MARK_TOP) * k);
  const main = ctx;
  ctx = c.getContext('2d');
  ctx.setTransform(k, 0, 0, k, (W / 2) * k, -MARK_TOP * k);
  if (mark.kind) {
    const [fill, line, color] = mark.kind.draw();
    // Hauch der Himmelsfarbe: Die Blüten treten zurück, Plattformen davor bleiben gut erkennbar
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = css(skyAt(mark.m)[1], 0.08 + mark.tier * 0.016);
    ctx.fillRect(-W / 2, MARK_TOP, W, MARK_BOTTOM - MARK_TOP);
    ctx.globalCompositeOperation = 'source-over';
    const size = 21 + mark.tier * 1.6;
    const w = plaque(`${mark.m.toLocaleString('de-DE')} m`, 0, 0, size, fill, line, color);
    for (const s of [-1, 1]) blossom((s * w) / 2, 5, 8 + mark.tier, mark.tier > 3 ? '#FFFAF0' : '#E8A598', 0.3 * s);
    for (const [x, y] of mark.kind.lamps) lampion(x, y, mark.tier > 3 ? '#F6C765' : undefined);
  } else drawRecordGarland(mark.m);
  ctx = main;
  mark.image = c;
}

function drawMarks() {
  const k = canvas.width / W;
  for (const mark of marks) {
    if (mark.y + MARK_BOTTOM < cam || mark.y + MARK_TOP > cam + H) continue;
    if (!mark.image || mark.image.width !== Math.round(W * k)) markImage(mark, k);
    ctx.drawImage(mark.image, 0, mark.y + MARK_TOP, W, MARK_BOTTOM - MARK_TOP);
    if (!mark.kind) continue;
    mark.kind.lamps.forEach(([x, y], i) => {
      ctx.globalAlpha = (theme.lit ? 0.85 : 0.5) + 0.15 * sin(time * 1.7 + i * 1.9);
      glowAt(LANTERN, W / 2 + x, mark.y + y, 34);
    });
    ctx.fillStyle = '#FFF8DC';
    for (let i = 0; i < mark.kind.glints; i++) {
      const [x, y] = archAt(0.08 + 0.84 * hash(i + mark.m));
      const a = sin(time * 1.6 + i * 2.3);
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      sparkle(W / 2 + x + (hash(i + 31) - 0.5) * 34, mark.y + y + (hash(i + 47) - 0.5) * 50, 4 + a * 5);
    }
    ctx.globalAlpha = 1;
  }
}

/** Feiert jede Marke beim ersten Überqueren und gibt Bilder frei, die unten verschwunden sind. */
function passMarks() {
  for (const mark of marks) {
    if (mark.passed || maxClimb < mark.m * PX_PER_M) continue;
    mark.passed = true;
    const n = mark.kind ? 8 + mark.tier * 3 : 10;
    const colors = mark.tier > 3 ? ['#F6D365', '#FFE9A8', '#FAF5E8', '#E8A598'] : PETALS;
    for (const s of [0, 1]) spawn('petal', s * W, mark.y + 20, n, { colors, angle: s ? PI + 0.7 : -0.7, spread: 0.6, v0: 90, v1: 330, r0: 3, r1: 6, l0: 1.2, l1: 2.4, w: 10 });
    audio.mark(mark.tier);
  }
  marks = marks.filter((mark) => mark.y + MARK_TOP < cam + H + 70);
}

/* ───────────── 11 · Render ───────────── */
const stage = document.getElementById('stage');
const ambient = document.getElementById('ambient');
const ambientCtx = ambient.getContext('2d');
let unit = 1, ambientT = 0;
let stale = true;                                     // Standbild muss neu gezeichnet werden
const MAX_DPR = 2;                                    // schärfer sieht man kaum, kostet aber viel Akku
const touchDevice = matchMedia('(hover: none) and (pointer: coarse)');

/** Bühne einpassen und die Canvas-Auflösung an devicePixelRatio koppeln. */
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  let w = vw, h = vh;
  const framed = vw / vh > 0.64;
  if (framed) { h = min(vh - (vh > 560 ? 36 : 0), 980); w = Math.round(min(h * 0.6, vw)); }
  stage.classList.toggle('framed', framed && vh > 560);
  stage.style.width = w + 'px';
  stage.style.height = h + 'px';
  unit = w / W;
  document.documentElement.style.setProperty('--u', unit + 'px');
  const dpr = min(window.devicePixelRatio || 1, MAX_DPR);
  ambient.hidden = !framed;                           // sonst vollständig von der Bühne verdeckt
  stale = true;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const oldH = H;
  H = h / unit;
  cam += oldH - H;                                    // untere Kante bleibt stehen
  if (state === 'play' || state === 'pause') fillAhead();
}

function render() {
  const k = canvas.width / W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawBackground();
  ctx.save();
  ctx.translate(0, -cam);
  drawMeadow(false);
  drawMarks();
  const webs = platforms.filter((p) => p.type === 'web');
  for (const p of webs) drawPlatform(p);              // zuerst, damit Federn und Ranken nichts verdecken
  for (const p of platforms) if (p.type !== 'web') drawPlatform(p);
  for (const it of items) drawItem(it);
  for (const z of hazards) drawHazard(z);
  drawPlayer();
  if (webLook().front) webs.forEach(drawWebFront);
  drawParticles();
  drawMeadow(true);
  ctx.restore();
}

/* ───────────── 12 · Garten: Spielstand und Quests ───────────── */
const between = (a, b, t, unit = 1) => Math.round(lerp(a, b, clamp(t, 0, 1)) / unit) * unit;

/*
 * from   = ab welchem Höhenrekord (m) die Quest vergeben wird, damit sie auch schaffbar ist
 * single = zählt nur innerhalb eines Runs, sonst über mehrere Runs hinweg
 * goal   = Zielwert zum Können t (0..1) und Höhenrekord, reward = kleinste und größte Belohnung
 */
const QUESTS = {
  dew: { from: 0, single: true, range: [15, 60], reward: [15, 40], goal: (t) => between(15, 60, t + rand(-0.12, 0.12), 5), text: (n) => `Sammle ${n} Tautropfen in einem Run` },
  height: { from: 0, single: true, range: [200, 2000], reward: [15, 50], goal: (t, top) => between(200, 2000, (top * rand(0.7, 1.15) - 200) / 1800, 50), text: (n) => `Erreiche ${n.toLocaleString('de-DE')} m Höhe` },
  leaf: { from: 0, range: [5, 20], reward: [15, 30], goal: (t) => between(5, 20, t + rand(-0.15, 0.15)), text: (n) => `Lande ${n}-mal auf treibenden Blättern` },
  mushroom: { from: 400, range: [3, 15], reward: [15, 35], goal: (t) => between(3, 15, t + rand(-0.2, 0.1)), text: (n) => `Springe ${n}-mal von Pilzen ab` },
  bee: { from: 450, range: [1, 3], reward: [20, 40], goal: (t) => between(1, 3, t + rand(-0.4, 0.2)), text: (n) => (n === 1 ? 'Fliege einmal mit der Hummel' : `Fliege ${n}-mal mit der Hummel`) },
  bug: { from: 500, range: [3, 10], reward: [20, 40], goal: (t) => between(3, 10, t + rand(-0.3, 0.1)), text: (n) => `Weiche ${n} Marienkäfern aus oder springe auf sie` },
  chute: { from: 800, range: [1, 3], reward: [30, 50], goal: (t) => between(1, 3, t + rand(-0.6, 0.1)), text: (n) => (n === 1 ? 'Nutze einen Löwenzahn-Fallschirm' : `Nutze ${n} Löwenzahn-Fallschirme`) },
};
const QUEST_SLOTS = 3;

/** Neue Aufgabe, passend zum Können und verschieden von den Arten in taken. */
function makeQuest(taken, top, avoid) {
  const open = Object.keys(QUESTS).filter((k) => top >= QUESTS[k].from && !taken.includes(k));
  const fresh = open.filter((k) => k !== avoid);
  const kind = pick(fresh.length ? fresh : open);
  const { goal, range: [a, b], reward } = QUESTS[kind];
  const n = goal(top / 1500, top);
  return { kind, goal: n, have: 0, reward: between(...reward, (n - a) / (b - a), 5) };
}

/** Liest den Spielstand und ersetzt alles Unlesbare durch Startwerte. */
function loadGarden() {
  let raw = null;
  try { raw = JSON.parse(store.get('garden')); } catch { /* beschädigt */ }
  if (!raw || typeof raw !== 'object') raw = {};
  const count = (v) => (Number.isFinite(v) && v > 0 ? floor(v) : 0);
  const owned = (list, first, known) => [...new Set([first, ...(Array.isArray(list) ? list.filter((s) => typeof s === 'string' && Object.hasOwn(known, s)) : [])])];
  const g = {
    v: 1,
    dew: count(raw.dew),                              // Guthaben
    run: count(raw.run),                              // im laufenden Run gesammelt, noch nicht gutgeschrieben
    top: count(raw.top),                              // größte Höhe in m
    skins: owned(raw.skins, 'moss', SKINS), themes: owned(raw.themes, 'dawn', THEMES),
    skin: 'moss', theme: 'dawn', quests: [],
  };
  if (g.skins.includes(raw.skin)) g.skin = raw.skin;
  if (g.themes.includes(raw.theme)) g.theme = raw.theme;
  for (const q of Array.isArray(raw.quests) ? raw.quests : []) {
    if (!q || !Object.hasOwn(QUESTS, q.kind) || !count(q.goal) || g.quests.some((o) => o.kind === q.kind)) continue;
    const goal = count(q.goal);
    if (g.quests.length < QUEST_SLOTS) g.quests.push({ kind: q.kind, goal, have: min(count(q.have), goal), reward: count(q.reward) });
  }
  return g;
}

let garden = loadGarden();
let questDew = 0;                                     // Quest-Belohnungen des laufenden Runs

function saveGarden() {
  if (state === 'play' || state === 'pause') garden.top = max(garden.top, metres());
  store.set('garden', JSON.stringify(garden));
}

/** Schreibt den Run gut und tauscht erfüllte Quests aus. Läuft auch beim Laden, falls ein Run abgebrochen wurde. */
function settleRun() {
  garden.dew += garden.run;
  garden.run = 0;
  for (let i = 0; i < QUEST_SLOTS; i++) {
    const q = garden.quests[i];
    if (q && q.have < q.goal) continue;
    const others = garden.quests.filter((o) => o && o !== q).map((o) => o.kind);
    garden.quests[i] = makeQuest(others, garden.top, q?.kind);
  }
  saveGarden();
}

// Was sich freischalten lässt: Tabelle, Liste des Besitzes und Feld der Auswahl im Spielstand
const SHELVES = {
  skins: { table: SKINS, current: 'skin' },
  themes: { table: THEMES, current: 'theme' },
};
const canUnlock = (shelf, id) => !garden[shelf].includes(id) && garden.dew >= SHELVES[shelf].table[id].price;

/** Übernimmt die gespeicherte Tageszeit in Zeichnung und Oberfläche. */
function applyTheme() {
  theme = THEMES[garden.theme];
  stage.dataset.theme = garden.theme;
  document.body.style.background = theme.page;
  document.querySelector('meta[name="theme-color"]').content = theme.page;
  stale = true;
}

/** Rüstet etwas aus und schaltet es vorher frei, wenn das Guthaben reicht. */
function choose(shelf, id) {
  if (state !== 'menu' && state !== 'over') return;
  const buy = !garden[shelf].includes(id);
  if (buy) {
    if (!canUnlock(shelf, id)) return;
    garden.dew -= SHELVES[shelf].table[id].price;
    garden[shelf].push(id);
  }
  garden[SHELVES[shelf].current] = id;
  applyTheme();
  saveGarden();
  audio.unlock();
  if (buy) audio.quest(); else audio.jump();
  spawn('petal', player.x, player.y - 18, 12, { v1: 130 });
}

function beginQuests() {
  questDew = 0;
  for (const q of garden.quests) if (QUESTS[q.kind].single) q.have = 0;
}

/** Meldet ein Ereignis an die passende Quest; absolute setzt den Stand, statt ihn zu erhöhen. */
function track(kind, n = 1, absolute = false) {
  if (state !== 'play') return;
  const q = garden.quests.find((o) => o.kind === kind);
  if (!q || q.have >= q.goal) return;
  q.have = min(q.goal, absolute ? max(q.have, n) : q.have + n);
  if (q.have < q.goal) return;
  garden.run += q.reward;
  questDew += q.reward;
  audio.quest();
  showToast(QUESTS[kind].text(q.goal), q.reward);
  saveGarden();
}

/* ───────────── 13 · UI und Eingabe ───────────── */
const $ = (id) => document.getElementById(id);
const shown = {};
function setText(id, value) {
  if (shown[id] !== value) { shown[id] = value; $(id).textContent = value; }
}
function setState(s) {
  state = s;
  stale = true;
  stage.dataset.state = s;
  keepAwake(s === 'play');
}
function updateHud() {
  setText('score', points());
  setText('height', metres());
  setText('combo', combo > 1 ? factorText() : '');
  $('combo').classList.toggle('last', woodHit);
  setText('best', max(best, points()));
  setText('runDew', garden.run);
}

/* Hinweise erscheinen nacheinander und nur, solange gespielt wird. */
let toasts = [], toastT = 0;
function showToast(text, reward = 0) { toasts.push({ text, reward }); }
function clearToasts() {
  toasts = [];
  toastT = 0;
  $('toast').classList.remove('show');
}
function updateToasts(dt) {
  toastT -= dt;
  if (toastT < 0.4) $('toast').classList.remove('show');  // Zeit zum Ausblenden
  if (toastT > 0 || !toasts.length) return;
  const { text, reward } = toasts.shift();
  setText('toastTitle', reward ? `Quest geschafft! +${reward} Tautropfen` : '');
  setText('toastText', text);
  $('toast').classList.add('show');
  toastT = 3;
}

/*
 * 120-Hz-Modus: Touchgeräte mit schnellem Display zeichnen sonst nur jedes zweite Bild, das hält sie kühler.
 * Der Schalter erscheint, sobald ein solches Display erkannt ist.
 */
let fullRate = store.get('rate') === 'full', fastDisplay = false;
function showRate() {
  for (const b of document.querySelectorAll('.rate')) { b.hidden = !fastDisplay; b.setAttribute('aria-checked', fullRate); }
}
function toggleRate() {
  fullRate = !fullRate;
  store.set('rate', fullRate ? 'full' : 'half');
  showRate();
}

/* Tutorial-Hinweise lassen sich ausblenden, Quest-Meldungen erscheinen weiterhin. */
let hints = store.get('hints') !== '0';
function toggleHints() {
  hints = !hints;
  store.set('hints', hints ? '1' : '0');
  if (!hints) toasts = toasts.filter((t) => t.reward);
  $('hintsBtn').setAttribute('aria-checked', hints);
}

/* Neigungssteuerung */
const tilt = {
  chosen: store.get('control') === 'tilt',            // Auswahl der Spielerin oder des Spielers
  lean: 0,                                            // seitliche Neigung in Grad, rechts positiv
  target: 0,                                          // letzter Messwert, lean folgt ihm weich
  seen: -1e9,                                         // Zeitpunkt des letzten echten Messwerts
  busy: false,
  lock: null,
  get live() { return performance.now() - this.seen < 1000; },
  get active() { return this.chosen && this.live; },  // ohne Messwerte übernimmt wieder der Finger
};

/**
 * Seitliche Neigung aus der Schwerkraft, in jeder Haltung und Bildschirmdrehung.
 * Je aufrechter das Handy, desto weniger Schwerkraft wirkt quer zum Bildschirm. Der Seitenanteil
 * wird deshalb ins Verhältnis zum Anteil senkrecht zum Display gesetzt. TILT.upright begrenzt die
 * Verstärkung, damit die Steuerung bei exakt senkrechtem Handy nicht nervös wird.
 */
function leanAngle(beta, gamma, screenAngle) {
  const b = (beta * PI) / 180, g = (gamma * PI) / 180, a = (screenAngle * PI) / 180;
  const side = cos(b) * sin(g) * cos(a) + sin(b) * sin(a);
  const facing = cos(b) * cos(g);
  return (Math.atan2(side, Math.hypot(facing, TILT.upright)) * 180) / PI;
}
function tiltSpeed(lean) {
  const t = clamp((abs(lean) - TILT.dead) / (TILT.full - TILT.dead), 0, 1);
  return Math.sign(lean) * t ** TILT.curve * TILT.speed;
}
function onOrientation(e) {
  if (e.beta === null || e.gamma === null) return;    // Geräte ohne Sensor melden leere Werte
  const lean = leanAngle(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
  if (!tilt.live) tilt.lean = lean;
  tilt.target = lean;
  tilt.seen = performance.now();
}
/** Muss aus einem Tippen heraus aufgerufen werden, weil manche Browser (z. B. auf iOS) dabei um Erlaubnis fragen. */
async function startSensor() {
  if (tilt.live) return true;
  try {
    // Optionaler Haken für Seiten, die das Spiel einbetten und Sensoren erst freigeben müssen
    if (window.motionGate) await window.motionGate();
    const Sensor = window.DeviceOrientationEvent;
    if (!Sensor) return false;
    if (Sensor.requestPermission && (await Sensor.requestPermission()) !== 'granted') return false;
  } catch { return false; }
  addEventListener('deviceorientation', onOrientation);
  for (let i = 0; i < 20 && !tilt.live; i++) await new Promise((done) => setTimeout(done, 100));
  return tilt.live;
}

const NOTES = {
  touch: 'Finger nach links und rechts ziehen',
  tilt: 'Handy nach links und rechts neigen',
  wait: 'Sensor wird gestartet …',
  fail: 'Neigen ist hier nicht verfügbar. Erlaube den Bewegungssensor oder öffne das Spiel im Browser.',
};
function showControl(note) {
  for (const b of document.querySelectorAll('.choice button')) {
    b.setAttribute('aria-pressed', (b.dataset.control === 'tilt') === tilt.chosen);
  }
  for (const n of document.querySelectorAll('.control-note')) n.textContent = NOTES[note];
}
/** Wechselt die Steuerung; schlägt der Sensor fehl, bleibt es bei Touch. */
async function chooseControl(kind) {
  if (tilt.busy) return false;
  tilt.chosen = kind === 'tilt';
  store.set('control', kind);
  if (!tilt.chosen) { showControl('touch'); return true; }
  tilt.busy = true;
  showControl('wait');
  const ok = await startSensor();
  tilt.busy = false;
  if (!ok) { tilt.chosen = false; store.set('control', 'touch'); }
  showControl(ok ? 'tilt' : 'fail');
  return ok;
}
/** Beim Neigen tippt niemand auf den Bildschirm, also während des Spiels wach halten. */
async function keepAwake(on) {
  try {
    if (!on) { const lock = tilt.lock; tilt.lock = null; await lock?.release(); return; }
    if (!tilt.active || tilt.lock) return;
    const lock = await navigator.wakeLock?.request('screen');
    if (state === 'play') tilt.lock = lock; else await lock?.release();
  } catch { /* nur Komfort */ }
}

async function play() {
  if (state !== 'menu' && state !== 'over') return;
  if (state === 'over' && overT < 0.35) return;       // kein versehentlicher Sofortstart
  if (tilt.busy || $('greenhouse').open) return;
  audio.unlock();
  // Nach dem Neuladen braucht iOS die Freigabe erneut, dieses Tippen genügt dafür.
  if (tilt.chosen && !tilt.live && !(await chooseControl('tilt')) && state === 'menu') return;
  if (state === 'over') { particles = []; resetWorld(); }
  bestAtStart = best;
  releaseInput();
  clearToasts();
  beginQuests();
  setState('play');
  startRun();
}

function endRun(title = 'Sanft gelandet') {
  setText('overTitle', title);
  const total = points();
  const record = total > bestAtStart;
  best = max(best, total);
  if (record) store.set('best', best);
  const earned = garden.run;
  garden.top = max(garden.top, metres());
  settleRun();
  updateBadge();
  Object.assign(player, { boost: null, web: null, glide: 0, stun: 0, safe: 0 });
  audio.stopHum();
  audio.gameOver();
  overT = 0;
  setText('finalHeight', metres());
  setText('finalBonus', bonus);
  setText('finalScore', total);
  setText('finalDew', earned);
  setText('finalQuests', questDew ? `, davon ${questDew} aus Quests` : '');
  $('badge').textContent = record ? 'Neuer Highscore!' : `Highscore: ${best} Punkte`;
  $('badge').classList.toggle('new', record);
  releaseInput();
  setState('over');
}

function pause() {
  if (state !== 'play') return;
  releaseInput();
  audio.stopHum();
  setState('pause');
  saveGarden();
}
function resume() {
  if (state !== 'pause') return;
  audio.unlock();
  setState('play');
  if (player.boost && player.boost.kind === 'bee') audio.startHum();
}

/* Gewächshaus */
const greenhouse = $('greenhouse');
const tabs = [...greenhouse.querySelectorAll('[role="tab"]')];
let openedByPointer = false;

function selectTab(tab, focus) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) tab.focus();
  drawThemeCards();
}
/** Punkt am Knopf, sobald das Guthaben für eine Freischaltung reicht. */
function updateBadge() {
  const ready = Object.entries(SHELVES).some(([shelf, { table }]) => Object.keys(table).some((id) => canUnlock(shelf, id)));
  for (const b of document.querySelectorAll('.open-greenhouse')) {
    b.classList.toggle('ready', ready);
    b.setAttribute('aria-label', ready ? 'Gewächshaus, Freischaltung möglich' : 'Gewächshaus');
  }
}
const cards = Object.entries(SHELVES).flatMap(([shelf, { table }]) => Object.entries(table).map(([id, item]) => {
  const li = $('cardItem').content.firstElementChild.cloneNode(true);
  const button = li.querySelector('button');
  li.querySelector('b').textContent = item.name;
  li.querySelector('.card-note').textContent = item.note;
  // aria-disabled statt disabled, damit der Tastaturfokus nach dem Ausrüsten erhalten bleibt
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    choose(shelf, id);
    renderGreenhouse();
  });
  $(shelf + 'List').append(li);
  return { shelf, id, item, li, button, view: li.querySelector('canvas') };
}));
function renderCards() {
  for (const { shelf, id, item, li, button } of cards) {
    const owned = garden[shelf].includes(id), on = garden[SHELVES[shelf].current] === id;
    const missing = item.price - garden.dew;
    const label = on ? 'Ausgerüstet' : owned ? 'Ausrüsten' : missing > 0 ? `Noch ${missing.toLocaleString('de-DE')} Tropfen` : 'Freischalten';
    li.classList.toggle('on', on);
    li.querySelector('.price').hidden = owned;
    li.querySelector('.price span').textContent = item.price.toLocaleString('de-DE');
    button.textContent = label;
    button.className = on ? 'equipped' : owned ? 'equip' : 'unlock';
    button.setAttribute('aria-disabled', on || (!owned && missing > 0));
    button.setAttribute('aria-label', `${item.name}: ${owned || missing > 0 ? label : `Freischalten für ${item.price.toLocaleString('de-DE')} Tautropfen`}`);
  }
}
function animateSkins() {
  if (greenhouse.open && !$('panelSkins').hidden) cards.filter((c) => c.shelf === 'skins').forEach(({ view, id }, i) => drawSkinPreview(view, id, i));
}
/** Die Landschaften sind Standbilder und werden nur beim Öffnen des Tabs gezeichnet. */
function drawThemeCards() {
  if (greenhouse.open && !$('panelThemes').hidden) for (const { shelf, view, id } of cards) if (shelf === 'themes') drawThemePreview(view, id);
}
function renderGreenhouse() {
  setText('balance', garden.dew.toLocaleString('de-DE'));
  updateBadge();
  renderCards();
  $('questList').replaceChildren(...garden.quests.map((q) => {
    const li = $('questItem').content.firstElementChild.cloneNode(true);
    const text = QUESTS[q.kind].text(q.goal);
    li.querySelector('.quest-text').textContent = text;
    li.querySelector('.quest-reward span').textContent = `+${q.reward}`;
    li.querySelector('.quest-count').textContent = `${q.have.toLocaleString('de-DE')} / ${q.goal.toLocaleString('de-DE')}`;
    const bar = li.querySelector('progress');
    bar.max = q.goal;
    bar.value = q.have;
    bar.setAttribute('aria-label', text);
    return li;
  }));
}
function openGreenhouse(e) {
  if (greenhouse.open || (state !== 'menu' && state !== 'over')) return;
  openedByPointer = e.detail > 0;
  renderGreenhouse();
  greenhouse.showModal();
  drawThemeCards();
}
greenhouse.addEventListener('click', (e) => { if (e.target === greenhouse) greenhouse.close(); });
// Nach Maus oder Finger gehört die Leertaste wieder dem Spiel
greenhouse.addEventListener('close', () => { if (openedByPointer) document.activeElement?.blur(); });
for (const t of tabs) {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (dir) { e.preventDefault(); selectTab(tabs[mod(tabs.indexOf(t) + dir, tabs.length)], true); }
  });
}

function toggleMute() {
  audio.setMuted(!audio.muted);
  if (!audio.muted) audio.unlock();
  syncMute();
}
function syncMute() {
  $('muteBtn').setAttribute('aria-pressed', audio.muted);
  $('muteBtn').setAttribute('aria-label', audio.muted ? 'Ton einschalten' : 'Ton ausschalten');
}

function releaseInput() {
  input.left = input.right = false;
  input.pointer = null;
  input.pending = 0;
}

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || greenhouse.open) return;
  const dir = KEYS[e.code];
  if (dir) {
    e.preventDefault();
    if (state === 'play') { input[dir] = true; input.last = dir === 'left' ? -1 : 1; }
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (e.target.closest?.('button:not(.primary)')) return;  // andere fokussierte Knöpfe normal bedienen
    e.preventDefault();
    if (state === 'pause') resume(); else play();
  } else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'pause') resume(); else pause(); }
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) input[KEYS[e.code]] = false; });

stage.addEventListener('pointerdown', (e) => {
  if (state !== 'play' || e.button > 0 || e.target.closest('button') || input.pointer !== null) return;
  input.pointer = e.pointerId;
  input.px = e.clientX;
  input.pending = 0;
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerId !== input.pointer) return;
  input.pending = clamp(input.pending + ((e.clientX - input.px) / unit) * 1.35, -W * 0.6, W * 0.6);
  input.px = e.clientX;
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, (e) => { if (e.pointerId === input.pointer) { input.pointer = null; input.pending = 0; } });
}
stage.addEventListener('contextmenu', (e) => e.preventDefault());

for (const [id, action] of [['playBtn', play], ['againBtn', play], ['resumeBtn', resume], ['pauseBtn', pause], ['muteBtn', toggleMute]]) {
  $(id).addEventListener('click', (e) => {
    action();
    if (e.detail > 0) e.currentTarget.blur();         // nach Mausklick gehört die Leertaste wieder dem Spiel
  });
}
for (const b of document.querySelectorAll('.open-greenhouse')) b.addEventListener('click', openGreenhouse);
$('closeGreenhouse').addEventListener('click', () => greenhouse.close());
for (const b of document.querySelectorAll('.choice button')) {
  b.addEventListener('click', (e) => { chooseControl(b.dataset.control); if (e.detail > 0) b.blur(); });
}
for (const b of document.querySelectorAll('.switch')) {
  b.addEventListener('click', (e) => { if (b.id === 'hintsBtn') toggleHints(); else toggleRate(); if (e.detail > 0) b.blur(); });
}
$('hintsBtn').setAttribute('aria-checked', hints);
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// Wird die Seite mitten im Run geschlossen, bleibt das Gesammelte erhalten.
addEventListener('pagehide', () => { if (state === 'play' || state === 'pause') saveGarden(); });
addEventListener('storage', (e) => {                  // Spielstand aus einem anderen Tab übernehmen
  if (e.key !== 'naturejump.garden' || (state !== 'menu' && state !== 'over')) return;
  garden = loadGarden();
  if (garden.quests.length < QUEST_SLOTS) settleRun();
  applyTheme();
  renderGreenhouse();
});
addEventListener('resize', resize);

/* ───────────── 14 · Loop ───────────── */
/** Rückt die Simulation um dt Sekunden vor, aufgeteilt in gleich große Teilschritte. */
function advance(dt) {
  const n = max(1, Math.ceil(dt / MAX_STEP - 1e-6));
  for (let i = 0; i < n; i++) step(dt / n);
  updateParticles(dt);
}

let last = 0, previewT = 0, tick = 0, ticks = 0, interval = 16, odd = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (++ticks === 60) { interval = (now - tick) / ticks; tick = now; ticks = 0; }  // Schnitt über 60 Bilder
  const fast = interval < 9.5 && touchDevice.matches;
  if (fast && !fastDisplay) { fastDisplay = true; showRate(); }
  odd = !odd;
  if (odd && fast && !fullRate) return;
  const dt = min((now - last) / 1000, 0.05);          // nach Rucklern nicht durch Plattformen springen
  last = now;
  if (dt <= 0) return;
  // Pause und Gewächshaus zeigen ein Standbild
  const still = state === 'pause' || greenhouse.open;
  if (greenhouse.open) {
    time += dt;
    if ((previewT -= dt) <= 0) { previewT = 0.05; animateSkins(); }
  }
  if (still && !stale) return;
  stale = false;
  if (!still) advance(dt);
  if (state === 'play') updateToasts(dt);
  render();
  updateHud();
  ambientT -= dt;
  if (ambientT <= 0 && !ambient.hidden) { ambientT = 0.2; ambientCtx.drawImage(canvas, 0, 0, ambient.width, ambient.height); }
}

settleRun();
resetWorld();
resize();
cam = restCam();
syncMute();
applyTheme();
updateBadge();
showControl(tilt.chosen ? 'tilt' : 'touch');
// Wo keine Erlaubnis nötig ist, liefert der Sensor schon ab dem Startbildschirm Werte.
if (tilt.chosen) addEventListener('deviceorientation', onOrientation);
requestAnimationFrame((t) => { last = tick = t; frame(t); });
