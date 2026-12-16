// Der Food Builder als Echtzeit-Szene: Geometrie, Anordnung der Zutaten, Animation, Kamera, Rendern.

import { createContext, Program, Mesh, Target, MSTarget, FULLSCREEN_VS, drawFullscreen, texture } from './gl.js';
import { perspective, ortho, lookAt, mul, rollMatrix, quatLook, quatAxis, quatMul, rng, v3, identity } from './math.js';
import * as G from './geo.js';
import { loadGLB, loadTexture } from './glb.js';
import { MAIN_VS, MAIN_FS, SHADOW_FS, NOISE_FS, BG_FS, BRIGHT_FS, BLUR_FS, POST_FS, M, D } from './shaders.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };

/** Quaternion, das +y auf dir dreht */
function quatUp(dir, spin = 0) {
  const d = v3.norm(dir);
  const y = [0, 1, 0];
  const c = v3.dot(y, d);
  let q;
  if (c > 0.9999) q = [0, 0, 0, 1];
  else if (c < -0.9999) q = [1, 0, 0, 0];
  else q = quatAxis(v3.cross(y, d), Math.acos(c));
  return spin ? quatMul(q, quatAxis([0, 1, 0], spin)) : q;
}

// Soßen: Farbe (sRGB), Sprenkel, Menge Sprenkel
export const SAUCES = {
  knoblauch: { tint: [0.93, 0.91, 0.84], speck: [0.38, 0.52, 0.2], amt: 0.55 },
  joghurt: { tint: [0.95, 0.95, 0.9], speck: [0.25, 0.45, 0.16], amt: 1.0 },
  cocktail: { tint: [0.97, 0.62, 0.42], speck: [0.85, 0.3, 0.12], amt: 0.2 },
  scharf: { tint: [0.78, 0.14, 0.06], speck: [0.35, 0.05, 0.02], amt: 0.9 },
};
const SAUCE_ORDER = ['knoblauch', 'joghurt', 'cocktail', 'scharf'];

// Lage von Drehspieß und Grill hinter dem Brett (Weltkoordinaten, 1 = 10 cm)
// Maßstab: Spieß rund 35 cm Durchmesser, 60 cm hoch (Modell × SPIT_S)
const SPIT_S = 2.6;
// Dürüm: Lavash-Radius, Füllstreifen (Mitte z, von x0 bis x1), Rollenradius
const DUR = { R: 1.3, z0: 0.6, r0: 0.29, x0: -0.4, x1: 1.08 };
const SPIT = [5.2, -0.25, -7.2];
const HEATER = [5.2, -0.25, -9.4];


export class FoodScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.gl = createContext(canvas);
    if (!this.gl) throw new Error('webgl2');
    this.low = !!opts.low;
    this.reduced = !!opts.reduced;
    this.quality = 1;
    this.t0 = performance.now();
    this.time = 0;
    this.state = { base: 'doener', meat: 'hack', veg: new Set(), extras: new Set(), sauces: new Set() };
    this.groups = new Map();
    this.cam = { yaw: -0.42, pitch: 0.26, radius: 6.1, target: [0, 0.62, 0], fov: 30, vx: 0, vy: 0 };
    this.camGoal = { yaw: -0.42, pitch: 0.26, radius: 6.1 };
    this.userYaw = 0; this.userPitch = 0;
    this.scroll = 0;
    this.roll = { p: 0, target: 0, dur: 2.6 };
    this.finish = { p: 0, target: 0 };
    this.steam = 0.35;
    this.intro = 0;
    this.fade = 1;
    this.frameMs = 16;
    this.portrait = false;
    this.shift = [0, 0];
    this.introT = 0;
    this.focus = 0;
    this.assets = false;
    this.init();
    this.ready = this.loadAssets().catch((err) => { console.warn('[anadolu] 3D-Assets nicht geladen, prozedurale Darstellung.', err); });
  }

  /* ---------- GLB-Modelle und PBR-Texturen laden (assets/hero/) ---------- */
  async loadAssets() {
    const gl = this.gl;
    // Datensparmodus: bei der prozeduralen Darstellung bleiben
    if (navigator.connection?.saveData) throw new Error('Datensparmodus');
    const base = new URL('../../hero/', import.meta.url);
    const glbs = ['brot', 'spiess', 'stahl', 'heizung', 'papier'];
    const files = await Promise.all(glbs.map((f) => loadGLB(new URL(`models/${f}.glb`, base).href)));
    const A = Object.fromEntries(glbs.map((f, i) => [f, files[i]]));
    const T = (name, srgb) => loadTexture(gl, { url: new URL(`tex/${this.low ? 's/' : ''}${name}`, base).href }, { srgb });
    const set = async (name) => {
      const [albedo, normal, orm] = await Promise.all([T(`${name}-albedo.jpg`, true), T(`${name}-normal.jpg`), T(`${name}-orm.jpg`)]);
      return { albedo, normal, orm };
    };
    const names = ['falafel', 'spiess', 'spiess-haehnchen', 'yufka'];
    const sets = await Promise.all(names.map(set));
    const tex = Object.fromEntries(names.map((n, i) => [n, sets[i]]));
    tex.heizung = { emissive: await T('heizung-emissive.jpg', true) };
    this.tex = tex;
    const mk = (m) => new Mesh(gl, m.attrs, m.index);

    // Brot: Scan-fähiges Modell ersetzt den Generator
    const bread = this.groups.get('bread');
    this.meshes.bread = mk(A.brot.meshes.get('brot'));
    bread.ext = [[1, 0.1, 1, 2], [0, -0.05, 0, 0]];
    // Fleisch bleibt prozedural (dünne, gewürzte Scheiben mit krossem Rand)
    this.groups.get('falafel').maps = tex.falafel;
    const yuf = this.groups.get('yufka');
    yuf.maps = tex.yufka; yuf.mapScale = [1.4, 1.4];
    // Requisiten: Spieß, Stahl, Messer, Heizwand, Papier
    this.props = {
      spiess: mk(A.spiess.meshes.get('spiess')),
      stange: mk(A.stahl.meshes.get('stange')), teller: mk(A.stahl.meshes.get('teller')), kappe: mk(A.stahl.meshes.get('kappe')),
      heizung: mk(A.heizung.meshes.get('heizung')), manschette: mk(A.papier.meshes.get('manschette')),
    };
    this.assets = true;
    this.layout();
  }

  init() {
    const gl = this.gl;
    this.emptyVao = gl.createVertexArray();
    this.prog = new Program(gl, MAIN_VS, MAIN_FS, 'main');
    this.shadowProg = new Program(gl, MAIN_VS, SHADOW_FS, 'shadow');
    this.bgProg = new Program(gl, FULLSCREEN_VS, BG_FS, 'bg');
    this.brightProg = new Program(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright');
    this.blurProg = new Program(gl, FULLSCREEN_VS, BLUR_FS, 'blur');
    this.postProg = new Program(gl, FULLSCREEN_VS, POST_FS, 'post');

    // Rauschtextur einmal backen
    const noiseProg = new Program(gl, FULLSCREEN_VS, NOISE_FS, 'noise');
    const nt = new Target(gl, 256, 256, { repeat: true });
    nt.bind();
    noiseProg.use();
    drawFullscreen(gl, this.emptyVao);
    gl.bindTexture(gl.TEXTURE_2D, nt.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.noise = nt.tex;

    const SH = this.low ? 1024 : 1536;
    this.shadow = new Target(gl, SH, SH, { depthOnly: true });

    // Grundgeometrie
    const mk = (g) => new Mesh(gl, g.attrs, g.index);
    this.meshes = {
      bread: mk(G.bread(this.low ? 56 : 76, this.low ? 96 : 128)),
      yufka: mk(G.disc(1.3, this.low ? 30 : 44, this.low ? 72 : 110)),
      stone: mk(G.slab2(5.4, 0.16, 3.4)),
      floor: mk(G.plane(14)),
    };

    // Gruppen: Mesh-Typ, Material, Verformung
    const def = (id, mesh, mat, deform, extra = {}) => this.groups.set(id, { id, mesh, mat, deform, p: 0, target: 0, dir: 1, spread: 1.6, dur: 1.2, ...extra, fall: id === 'bread' || id === 'yufka' ? 0.25 : 0.32 });
    def('bread', null, M.BREAD, D.NONE, { fall: 1.4, spread: 0, dur: 0.9 });
    def('yufka', null, M.YUFKA, D.YUFKA, { fall: 0.9, spread: 0, dur: 0.9 });
    def('kalb', 'slab', M.BEEF, D.SLAB, { dur: 1.5 });
    def('hack', 'slab', M.MINCE, D.SLAB, { dur: 1.5 });
    def('haehnchen', 'slab', M.CHICKEN, D.SLAB, { dur: 1.5 });
    def('falafel', 'sphere', M.FALAFEL, D.SPHERE, { dur: 1.3 });
    def('salat', 'shred', M.CABBAGE, D.SLAB, { dur: 1.5 });
    def('tomate', 'cyl', M.TOMATO, D.RING, { dur: 1.4 });
    def('zwiebel', 'torus', M.ONION, D.NONE, { dur: 1.4 });
    def('rotkraut', 'shred', M.CABBAGE, D.SLAB, { dur: 1.5 });
    def('weisskraut', 'shred', M.CABBAGE, D.SLAB, { dur: 1.5 });
    def('kaese', 'shred', M.CHEESE, D.SLAB, { dur: 1.0, fall: 0.8 });
    def('peperoni', 'pepper', M.PEPERONI, D.NONE, { dur: 1.0 });
    for (const s of SAUCE_ORDER) def('sauce-' + s, null, M.SAUCE, D.SAUCE, { dur: 1.6, sauce: s, meshes: [] });
    // Welt → lokale Maße der Döner-Tasche (für die Soßenspuren)
    {
      const [x, y, z, w] = G.POCKET.q;
      const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
      // R spaltenweise (Welt = R·lokal); inverse = Rᵀ, also Zeilen von R als Spalten
      const t = G.POCKET.pos;
      const m = new Float32Array(16);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[j * 4 + i] = R[i * 3 + j];
      for (let i = 0; i < 3; i++) m[12 + i] = -(m[i] * t[0] + m[4 + i] * t[1] + m[8 + i] * t[2]);
      m[15] = 1;
      this.pocketInv = m;
    }
    this.layout();
    this.resize();
  }

  /* ---------- Anordnung der Zutaten je nach Basis ---------- */
  layout() {
    const base = this.state.base;
    const r = rng(base === 'doener' ? 7 : 19);
    const N = (a, b) => (this.low ? a : b);
    const inst = {};
    const put = (id, list) => { inst[id] = list; };
    const piece = (pos, q, scl, delay, ao, variant) => ({ pos, q, scl, seed: [r(), delay, ao, variant] });
    const meatTypes = ['kalb', 'hack', 'haehnchen'];

    if (base === 'doener') {
      // Lokale Maße der Tasche: x quer, y zur Öffnung (zur Kamera), z nach oben. Unten liegt die untere Brothälfte,
      // oben liegt die obere Hälfte auf der Füllung. Sichtbar ist vor allem die Öffnung.
      const P = G.POCKET;
      const B = G.BREAD;
      const W = (q) => P.toWorld(q);
      const look = (d, spin) => quatLook(P.dir(d), spin);
      const upq = (d, spin) => quatUp(P.dir(d), spin);
      const loc = {};
      const add = (id, q, rot, scl, delay, ao, variant) => {
        (inst[id] = inst[id] || []).push(piece(W(q), rot, scl, delay, ao, variant));
        (loc[id] = loc[id] || []).push(q);
      };
      const inner = (phi, rr, y) => {
        const S = G.section(y);
        const b = Math.sin(phi) > 0 ? S.bB : S.bF;
        return [S.a * rr * Math.cos(phi) * 0.84, y, -b * rr * Math.sin(phi) * 0.84];
      };
      const TWO = Math.PI * 2;
      const topAt = (phi) => G.wallTop(((phi % TWO) + TWO) % TWO);
      // Platz an der Öffnung: Winkel im Querschnitt, Abstand zur Mitte, Tiefe hinter dem Rand (negativ = steht heraus)
      const mouth = (phi, rr, back) => {
        const rim = Math.min(topAt(phi), topAt(phi + Math.PI)) ;
        return inner(phi, rr, rim - back);
      };
      const meatAdd = (q, rot, scl, delay, ao) => { for (const m of meatTypes) add(m, q, rot, scl, delay, ao, 0); };
      const strip = () => [0.12 + r() * 0.08, 0.28 + r() * 0.3, 0.012 + r() * 0.006];
      // ---- Fleisch: dünne Streifen, unterschiedlich lang, leicht gefaltet ----
      for (let i = 0; i < N(16, 24); i++) {
        // liegen unter der oberen Brothälfte an (Kontakt)
        const psi = Math.PI + 0.25 + r() * (B.psi1 - Math.PI - 0.4);
        const y = B.y0 + 0.75 + r() * (G.wallTop(psi) - B.y0 - 0.85);
        const n = G.wallAt(psi, y).n;
        meatAdd(G.pocketPoint(psi, y, 0.1), look([-n[0], (r() - 0.5) * 0.4, -n[2]], r() * 6), strip(), 0.6 + r() * 0.3, 0.55);
      }
      for (let i = 0; i < N(12, 18); i++) {
        // liegen auf der unteren Hälfte
        const psi = 0.35 + r() * (Math.PI - 0.7);
        const y = B.y0 + 0.65 + r() * (G.wallTop(psi) - B.y0 - 0.75);
        const n = G.wallAt(psi, y).n;
        meatAdd(G.pocketPoint(psi, y, 0.1), look([-n[0], (r() - 0.5) * 0.4, -n[2]], r() * 6), strip(), 0.1 + r() * 0.2, 0.6);
      }
      for (let i = 0; i < N(16, 22); i++) {
        // bis an den unteren Rand: keine leere Krume zwischen Füllung und Schnittkante
        const psi = 0.4 + r() * (Math.PI - 0.8);
        const y = G.wallTop(psi) - 0.04 - r() * 0.24;
        const n = G.wallAt(psi, y).n;
        const q = G.pocketPoint(psi, y, 0.08 + r() * 0.06);
        if (i % 3 === 2) add('salat', q, look([-n[0] + (r() - 0.5) * 0.6, 0.3, -n[2]], r() * 6), [0.06 + r() * 0.04, 0.13 + r() * 0.1, 0.008], r(), 0.85, 4);
        else meatAdd(q, look([-n[0] + (r() - 0.5) * 0.4, 0.2 + r() * 0.3, -n[2]], r() * 6), strip(), 0.3 + r() * 0.3, 0.8);
      }
      for (let i = 0; i < N(18, 26); i++) {
        // Füllung innen (durch die Seite sichtbar)
        meatAdd(inner(r() * TWO, Math.sqrt(r()) * 0.7, B.y0 + 0.6 + r() * 0.8), look([r() - 0.5, r() - 0.5, 1], r() * 6), strip(), 0.3 + r() * 0.3, 0.5);
      }
      for (let i = 0; i < N(30, 44); i++) {
        // an der Öffnung: hängen gefaltet heraus, zeigen ihre Röstkanten zur Kamera
        const phi = r() * TWO;
        const q = mouth(phi, 0.15 + r() * 0.7, 0.32 - r() * 0.4);
        meatAdd(q, look([(r() - 0.5) * 0.9, 0.25 + r() * 0.6, 0.5 + r() * 0.6], r() * 6), strip(), 0.4 + r() * 0.4, clamp(0.55 + (q[1] - 1.3) * 0.9, 0.5, 1));
      }
      // Falafel statt Fleisch
      for (let i = 0; i < 26; i++) {
        const sz = 0.15 + r() * 0.03;
        const q = i < 14 ? mouth(i * 2.4, 0.2 + r() * 0.55, 0.18 - (i % 3) * 0.08) : inner(i * 2.4, 0.3 + r() * 0.45, B.y0 + 0.6 + r() * 0.8);
        add('falafel', q, quatAxis([r(), r(), r()], r() * 6), [sz, sz * 0.88, sz], (q[1] - B.y0) * 0.5, i < 14 ? 0.9 : 0.6, 0);
      }
      // ---- Salat locker zwischen dem Fleisch ----
      for (let i = 0; i < N(50, 75); i++) {
        const lid = i % 3 === 0;
        let q, d;
        if (lid) { const psi = Math.PI + 0.3 + r() * 1.7; const y = G.wallTop(psi) - 0.1 - r() * 0.3; const n = G.wallAt(psi, y).n; q = G.pocketPoint(psi, y, 0.16); d = [-n[0] + (r() - 0.5), r() - 0.5, -n[2]]; }
        else { q = mouth(r() * TWO, 0.2 + r() * 0.7, 0.3 - r() * 0.36); d = [(r() - 0.5) * 1.4, 0.4 + r() * 0.8, (r() - 0.3) * 1.2]; }
        add('salat', q, look(d, r() * 6), [0.06 + r() * 0.04, 0.13 + r() * 0.1, 0.008], r(), clamp(0.5 + (q[1] - 1.3) * 0.9, 0.45, 1), 4);
      }
      for (let i = 0; i < N(55, 85); i++) {
        const q = mouth(r() * TWO, 0.2 + r() * 0.72, 0.28 - r() * 0.34);
        add('rotkraut', q, look([(r() - 0.5) * 1.2, 0.5 + r() * 0.8, (r() - 0.2) * 1.2], r() * 6), [0.026 + r() * 0.01, 0.2 + r() * 0.2, 0.01], r(), clamp(0.5 + (q[1] - 1.3) * 0.9, 0.45, 1), 2);
      }
      for (let i = 0; i < N(45, 70); i++) {
        const q = mouth(r() * TWO, 0.2 + r() * 0.72, 0.28 - r() * 0.34);
        add('weisskraut', q, look([(r() - 0.5) * 1.2, 0.5 + r() * 0.8, (r() - 0.2) * 1.2], r() * 6), [0.026 + r() * 0.01, 0.18 + r() * 0.18, 0.01], r(), clamp(0.5 + (q[1] - 1.3) * 0.9, 0.45, 1), 3);
      }
      // Tomaten: halbe Scheiben, die feuchte Schnittfläche zur Kamera
      const nt = N(5, 7);
      for (let i = 0; i < nt; i++) {
        const phi = -0.9 + (i / (nt - 1)) * (Math.PI + 1.8) + (r() - 0.5) * 0.2;
        const q = mouth(phi, 0.35 + r() * 0.35, 0.06 - r() * 0.1);
        add('tomate', q, upq([(r() - 0.5) * 0.6, 1.0, 0.55 + r() * 0.3], (r() - 0.5) * 1.2), [0.16 + r() * 0.02, 0.042, 0.16 + r() * 0.02], i / nt, 0.9, 0);
      }
      // Zwiebelringe: ganze Ringe, überlappen sich in einer Reihe oben an der Öffnung
      const no = N(6, 8);
      for (let i = 0; i < no; i++) {
        const phi = Math.PI * 1.08 + (i / (no - 1)) * Math.PI * 0.84;
        const q = mouth(phi, 0.4 + (i % 2) * 0.14, 0.06 - (i % 2) * 0.06 + r() * 0.04);
        q[2] += (i % 2) * 0.02;
        const sz = 0.1 + r() * 0.04;
        add('zwiebel', q, upq([(r() - 0.5) * 1.0, 0.4 + r() * 0.5, 1.0], r() * 6), [sz, sz * 0.5, sz * (0.75 + r() * 0.3)], i / no, 0.9, 0);
      }
      for (let i = 0; i < N(40, 60); i++) {
        const q = mouth(Math.PI * (1.0 + r()), 0.3 + r() * 0.5, 0.1 - r() * 0.14);
        add('kaese', q, look([r() - 0.5, 0.6, 1], r() * 6), [0.022, 0.12 + r() * 0.08, 0.014], r(), 1, 2);
      }
      for (let i = 0; i < 3; i++) {
        const q = mouth(Math.PI * (1.25 + i * 0.25), 0.5, -0.02);
        add('peperoni', q, look([(i - 1) * 0.5, 1, 0.4], 0.4 + i), [1, 1, 1], i / 3, 1, 0);
      }
      this.local = loc;
    } else {
      // Dürüm: Füllung als schmaler Streifen im vorderen Drittel des Lavash (z um Z0), passt in die Rolle (Radius R0)
      const Z0 = DUR.z0, R0 = DUR.r0;
      const band = (n, f) => Array.from({ length: n }, (_, i) => f(i, n));
      const X = () => DUR.x0 + r() * (DUR.x1 - DUR.x0);
      const fit = (z, h) => Math.max(0.03, Math.min(h, R0 + Math.sqrt(Math.max(0, 0.24 * 0.24 - (z - Z0) * (z - Z0))) - 0.04));
      const Zs = (w) => Z0 + (r() - 0.5) * w;
      const meat = band(N(34, 50), () => {
        const z = Zs(0.26);
        const y = fit(z, 0.05 + r() * 0.26);
        return piece([X(), y, z], quatLook([(r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6], Math.PI / 2 + (r() - 0.5) * 0.8), [0.12 + r() * 0.05, 0.22 + r() * 0.12, 0.013], y * 2.2 + r() * 0.2, 0.85, 0);
      });
      for (const m of meatTypes) put(m, meat);
      put('falafel', band(9, (i) => { const s = 0.11 + r() * 0.02; return piece([DUR.x0 + 0.1 + (i / 8) * (DUR.x1 - DUR.x0 - 0.2), 0.13 + (i % 3) * 0.12, Zs(0.1)], quatAxis([r(), r(), r()], r() * 6), [s, s * 0.9, s], i / 10, 0.9, 0); }));
      put('salat', band(N(50, 76), () => { const z = Zs(0.28); return piece([X(), fit(z, 0.22 + r() * 0.24), z], quatLook([(r() - 0.5) * 0.8, 1, (r() - 0.5) * 0.8], r() * 6), [0.07 + r() * 0.05, 0.14 + r() * 0.12, 0.008], r(), 0.9, 4); }));
      put('tomate', band(N(7, 9), (i, n) => piece([DUR.x0 + 0.08 + (i / (n - 1)) * (DUR.x1 - DUR.x0 - 0.16), fit(Z0, 0.3 + r() * 0.12), Zs(0.1)], quatUp([(r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6], r() * 6), [0.12 + r() * 0.02, 0.035, 0.12 + r() * 0.02], i / n, 1, 0)));
      put('zwiebel', band(N(8, 11), () => { const sz = 0.09 + r() * 0.04; return piece([X(), fit(Z0, 0.36 + r() * 0.1), Zs(0.16)], quatUp([(r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7], r() * 6), [sz, sz * 0.5, sz * 0.8], r(), 1, 1); }));
      const shred = (n, variant) => band(n, () => { const z = Zs(0.26); return piece([X(), fit(z, 0.24 + r() * 0.22), z], quatLook([r() - 0.5, 0.9, (r() - 0.5)], r() * 6), [0.026 + r() * 0.01, 0.16 + r() * 0.12, 0.008], r(), 0.95, variant); });
      put('rotkraut', shred(N(40, 60), 2));
      put('weisskraut', shred(N(36, 54), 3));
      put('kaese', band(N(40, 60), () => { const z = Zs(0.2); return piece([X(), fit(z, 0.48), z], quatLook([r() - 0.5, 1, r() - 0.5], r() * 6), [0.022, 0.1 + r() * 0.06, 0.014], r(), 1, 2); }));
      put('peperoni', band(3, (i) => piece([DUR.x0 + 0.3 + i * 0.4, fit(Z0, 0.32), Z0 + (i - 1) * 0.04], quatLook([1, 0.05, (i - 1) * 0.3], i), [0.8, 0.8, 0.8], i / 3, 1, 0)));
      this.local = null;
    }
    for (const [id, list] of Object.entries(inst)) this.upload(id, list);
    this.buildSauces();
  }

  upload(id, list) {
    const g = this.groups.get(id);
    const pack = (items) => {
      const n = items.length;
      const iPos = new Float32Array(n * 3), iRot = new Float32Array(n * 4), iScl = new Float32Array(n * 3), iSeed = new Float32Array(n * 4);
      items.forEach((it, k) => {
        iPos.set(it.pos, k * 3); iRot.set(it.q, k * 4);
        // Modelle haben eigene Größe: einheitlich skalieren statt verzerren
        const sc = g.uniform ? it.scl[0] / g.uniform : 0;
        iScl.set(g.uniform ? [sc, sc, sc] : it.scl, k * 3);
        iSeed.set(it.seed, k * 4);
      });
      return { iPos, iRot, iScl, iSeed };
    };
    if (g.variants) {
      // Instanzen auf die Modellvarianten verteilen
      const V = g.variants.length;
      const parts = Array.from({ length: V }, () => []);
      list.forEach((it, k) => parts[(k * 7 + Math.floor(it.seed[0] * 97)) % V].push(it));
      if (!g.insts) g.insts = g.variants.map((src) => new Mesh(this.gl, src.attrs, src.index));
      parts.forEach((pl, v) => g.insts[v].setInstances(pack(pl), pl.length));
      return;
    }
    const n = list.length;
    const { iPos, iRot, iScl, iSeed } = pack(list);
    // eigenes VAO je Gruppe (gleiche Grundgeometrie, andere Instanzen)
    if (!g.inst) {
      const src = this.meshSource(g.mesh);
      g.inst = new Mesh(this.gl, src.attrs, src.index);
    }
    g.inst.setInstances({ iPos, iRot, iScl, iSeed }, n);
  }

  meshSource(name) {
    this._src = this._src || {};
    if (!this._src[name]) {
      const map = {
        slab: () => G.slab(this.low ? 10 : 14, this.low ? 8 : 10),
        leaf: () => G.slab(this.low ? 16 : 26, this.low ? 12 : 18),
        shred: () => G.slab(2, 10),
        cyl: () => G.cylinder(36, 5),
        torus: () => G.torus(40, 8, 0.11),
        sphere: () => G.sphere(28, 18),
        pepper: () => G.tube(Array.from({ length: 18 }, (_, i) => { const t = i / 17; return [0, Math.sin(t * 1.2) * 0.15, (t - 0.5) * 0.7]; }), (t) => { const r = 0.065 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.45) + 0.004; return [r, r]; }, 12),
      };
      this._src[name] = map[name]();
    }
    return this._src[name];
  }

  /* ---------- Soßen: keine eigene Geometrie mehr, sie haften als Spuren auf den Zutaten (Shader) ---------- */
  buildSauces() {}

  /** Uniforms der Soßen: Fortschritt je gewählter Soße, Farbe, Lage der Spuren */
  sauceUniforms(p) {
    const prog = [0, 0, 0, 0], col = [], spk = [];
    let k = 0;
    for (const s of SAUCE_ORDER) {
      const g = this.groups.get('sauce-' + s);
      if (g.p <= 0 || k > 3) continue;
      prog[k] = g.p;
      col.push(...SAUCES[s].tint); spk.push(...SAUCES[s].speck);
      k++;
    }
    while (col.length < 12) { col.push(1, 1, 1); spk.push(0, 0, 0); }
    p.set('uSauceP', prog).set('uSauceC', col).set('uSauceSp', spk);
    if (this.state.base === 'doener') {
      p.set('uSauceM', this.pocketInv).set('uSauceArea', [G.BREAD.y0 + 1.5, 0.12, 6.5, 0.04]).set('uSauceU', [-0.9, 0.9]);
    } else {
      // Welt (x, y, z) → (x, z, y): Spuren laufen entlang des Streifens
      p.set('uSauceM', new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1])).set('uSauceArea', [DUR.z0, 0.08, 8.0, 0.05]).set('uSauceU', [DUR.x0, DUR.x1]);
    }
  }

  /* ---------- Zustand vom Bedienfeld ---------- */
  apply(state, { instant = false, quiet = false } = {}) {
    const prevBase = this.state.base;
    this.state = { base: state.base, meat: state.meat, veg: new Set(state.veg), extras: new Set(state.extras), sauces: new Set(state.sauces) };
    if (prevBase !== state.base && !this._switching) {
      this.switchBase(state.base, instant);
      return;
    }
    if (this.roll.p > 0.01 && !instant) {
      // Dürüm wieder aufrollen, bevor sich etwas ändert
      this.roll.target = 0;
      this.finish.target = 0;
    }
    if (this.finish.target && !instant) this.finish.target = 0;
    // Kamera geht kurz näher ran
    // Kamera bleibt bei der Zutatenwahl ruhig
    this.targets(instant);
  }

  targets(instant) {
    const s = this.state;
    const want = new Set();
    want.add(s.base === 'doener' ? 'bread' : 'yufka');
    if (s.meat) want.add(s.meat);
    s.veg.forEach((v) => want.add(v));
    s.extras.forEach((v) => want.add(v));
    s.sauces.forEach((v) => want.add('sauce-' + v));
    for (const g of this.groups.values()) this.setTarget(g, want.has(g.id) ? 1 : 0, instant);
  }

  setTarget(g, t, instant) {
    if (g.target === t && !instant) return;
    g.target = t;
    g.dir = t > g.p ? 1 : -1;
    if (instant || this.reduced) { g.p = t; g.dir = 1; }
  }

  switchBase(base, instant) {
    if (instant || this.reduced) {
      this.state.base = base;
      this.roll.p = this.roll.target = 0;
      this.finish.p = this.finish.target = 0;
      this.layout();
      this.targets(true);
      return;
    }
    // alles raus, neu anordnen, wieder rein
    this._switching = true;
    this.roll.target = 0;
    this.finish.target = 0;
    for (const g of this.groups.values()) this.setTarget(g, 0, false);
    this.camKick = 1;
    clearTimeout(this._swT);
    this._swT = setTimeout(() => {
      this.roll.p = 0;
      this.layout();
      this._switching = false;
      this.targets(false);
    }, 650);
  }

  /** Fertigstellen: Döner andrücken und toasten, Dürüm rollen und grillen */
  complete(on = true) {
    if (this.state.base === 'duerum') {
      this.roll.target = on ? 1 : 0;
    }
    this.finish.target = on ? 1 : 0;
    if (this.reduced) { this.roll.p = this.roll.target; this.finish.p = this.finish.target; }
  }

  /* ---------- Größe, Qualität ---------- */
  resize() {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, this.low ? 1.5 : 2);
    const scale = dpr * this.quality;
    const w = Math.max(2, Math.round(c.clientWidth * scale));
    const h = Math.max(2, Math.round(c.clientHeight * scale));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    c.width = w; c.height = h;
    this.portrait = c.clientHeight > c.clientWidth * 1.05;
    const gl = this.gl;
    if (!this.ms) {
      this.ms = new MSTarget(gl, w, h, this.low ? 2 : 4);
      this.bloomA = new Target(gl, Math.max(1, w >> 2), Math.max(1, h >> 2));
      this.bloomB = new Target(gl, Math.max(1, w >> 2), Math.max(1, h >> 2));
    } else {
      this.ms.resize(w, h);
      this.bloomA.resize(Math.max(1, w >> 2), Math.max(1, h >> 2));
      this.bloomB.resize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    }
  }

  /* ---------- Bedienung: Drehen ---------- */
  drag(dx, dy) {
    this.userYaw = clamp(this.userYaw + dx * 0.006, -1.35, 1.35);
    this.userPitch = clamp(this.userPitch + dy * 0.004, -0.2, 0.55);
    this.lastTouch = this.time;
  }

  /* ---------- Animation ---------- */
  update(dt) {
    this.time += dt;
    const t = this.time;
    for (const g of this.groups.values()) {
      if (g.p === g.target) continue;
      const speed = g.dir > 0 ? 1 / g.dur : 1 / 0.12;
      g.p = g.target > g.p ? Math.min(g.target, g.p + dt * speed) : Math.max(g.target, g.p - dt * speed);
    }
    // Rollen und Fertigstellen
    const R = this.roll;
    if (R.p !== R.target) {
      const sp = dt / (R.target ? R.dur : 1.0);
      R.p = R.target > R.p ? Math.min(1, R.p + sp) : Math.max(0, R.p - sp);
    }
    const F = this.finish;
    const ready = this.state.base === 'doener' || R.p > 0.995;
    const ft = F.target && ready ? 1 : 0;
    if (F.p !== ft) F.p = ft > F.p ? Math.min(1, F.p + dt / 1.4) : Math.max(0, F.p - dt / 0.5);
    if (F.p > 0 && F.target && !this._steamed) { this._steamed = true; this.steamKick = 1; }
    if (!F.target) this._steamed = false;
    this.steamKick = Math.max(0, (this.steamKick || 0) - dt * 0.35);
    this.steam = 0.32 + this.steamKick * 0.9;
    this.camKick = Math.max(0, (this.camKick || 0) - dt * 0.9);
    // Einstieg: 0–2,3 s am drehenden Spieß, danach Fahrt zum Brett (insgesamt 5,6 s)
    const INTRO = this.reduced || this.skipSpit ? 0.01 : 5.6;
    this.introT += dt;
    this.intro = Math.min(1, this.introT / INTRO);
    this.focus = Math.max(0, this.focus - dt * 0.55);
    this.spin = (this.spin || 0) + dt * (this.reduced ? 0 : 0.32);

    // Kamera: Einstellung am Spieß → Fahrt zum Gericht; danach Orbit, Nähe bei Auswahl, Inszenierung beim Fertigstellen
    const C = this.cam;
    const portrait = this.portrait;
    const idle = this.lastTouch == null || t - this.lastTouch > 5 ? 1 : 0;
    this.idleMix = lerp(this.idleMix || 0, idle, dt * 0.6);
    const fin = easeInOut(F.p);
    const rollP = this.state.base === 'duerum' ? R.p : 0;
    const rollMid = Math.sin(Math.PI * clamp(rollP)) * (R.target ? 1 : 0.4);
    const sc = easeInOut(clamp(this.scroll));
    // Grundeinstellung: ruhig, keine Bewegung bei der Zutatenwahl; nur Ziehen dreht
    const isD = this.state.base === 'doener';
    let yaw, pitch, radius, target;
    if (isD) {
      // leichte Dreiviertelansicht in die Öffnung
      const c = G.POCKET.toWorld([0.0, G.BREAD.y0 + 1.3, 0.05]);
      yaw = 0.02 + fin * 0.1;
      pitch = 0.4 - fin * 0.04;
      radius = (portrait ? 5.6 : 4.1) - fin * 0.2;
      target = [c[0], c[1] - 0.05, c[2]];
    } else {
      // flach liegender Lavash von schräg oben, beim Rollen etwas näher, am Schluss auf das offene Ende
      const c0 = [0.25, 0.05, 0.15], c1 = [0.3, DUR.r0 * 0.9, DUR.z0];
      yaw = -0.12 + rollMid * 0.06;
      pitch = 0.62 - rollMid * 0.08 - fin * 0.26;
      radius = (portrait ? 8.0 : 6.3) - rollMid * 0.7 - fin * 1.5;
      const e = easeInOut(clamp(rollP * 1.2));
      target = c0.map((v, i) => lerp(v, c1[i], e));
    }
    yaw += this.userYaw + this.camKick * 0.25 * Math.sin(this.camKick * 3.1);
    pitch += this.userPitch + sc * 0.45;
    radius += sc * 1.2;
    target[1] -= sc * 0.2;
    radius /= Math.pow(this.zoom || 1, 0.85);
    // Einstellung am Spieß, weich überblendet
    const shot = 1 - smooth(0.36, 1, this.intro);
    if (shot > 0) {
      const yS = -0.95 + this.introT * 0.05, pS = 0.06, rS = (portrait ? 9.5 : 6.6) - this.introT * 0.35;
      const tS = [SPIT[0] - 0.2, SPIT[1] + 3.4 - this.introT * 0.2, SPIT[2]];
      const e = easeInOut(shot);
      yaw = lerp(yaw, yS, e); pitch = lerp(pitch, pS, e); radius = lerp(radius, rS, e);
      target = target.map((v, i) => lerp(v, tS[i], e));
    }
    const k = this.snap ? 1 : 1 - Math.exp(-dt * (shot > 0.01 ? 30 : 5));
    C.yaw = lerp(C.yaw, yaw, k);
    C.pitch = lerp(C.pitch, pitch, k);
    C.radius = lerp(C.radius, radius, k);
    C.target = C.target.map((v, i) => lerp(v, target[i], k));
    // Feuer flackern
    this.fire = 0.85 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1.0) + 0.06 * Math.sin(t * 17.0);
    if (this.reduced) this.fire = 0.9;
  }

  isAnimating() {
    for (const g of this.groups.values()) if (g.p !== g.target) return true;
    return this.roll.p !== this.roll.target || this.intro < 1 || this.finish.p !== (this.finish.target ? 1 : 0) || this.steamKick > 0 || this.focus > 0;
  }

  /* ---------- Rendern ---------- */
  render() {
    const gl = this.gl;
    const C = this.cam;
    const eye = [
      C.target[0] + Math.sin(C.yaw) * Math.cos(C.pitch) * C.radius,
      C.target[1] + Math.sin(C.pitch) * C.radius,
      C.target[2] + Math.cos(C.yaw) * Math.cos(C.pitch) * C.radius,
    ];
    const aspect = this.w / this.h;
    const fov = (this.portrait ? 38 : C.fov) * Math.PI / 180;
    const proj = perspective(fov, aspect, 0.1, 60);
    // Bildausschnitt verschieben (Platz für Text und Bedienfeld)
    proj[8] = -this.shift[0];
    proj[9] = -this.shift[1];
    this.eye = eye;
    const view = lookAt(eye, C.target);
    const vp = mul(proj, view);
    this.vp = vp;
    const keyDir = v3.norm([-0.8, 1.0, 0.15]);
    const rimDir = v3.norm([HEATER[0], HEATER[1] + 1.3 - 0.6, HEATER[2]]);
    const lview = lookAt(v3.add([0, 0.5, 0], v3.mul(keyDir, 7)), [0, 0.5, 0]);
    const lproj = ortho(-2.8, 2.8, -2.4, 2.4, 1, 14);
    const lvp = mul(lproj, lview);

    // Dürüm: Ende einschlagen (0–0,25), vordere Kante über die Füllung (0,25–0,55), eng aufrollen (0,55–1)
    const R = this.roll;
    const rp = this.state.base === 'duerum' ? R.p : 0;
    const r0 = DUR.r0;
    const tuck = easeInOut(clamp(rp / 0.25));
    const pA = easeInOut(clamp((rp - 0.25) / 0.3));
    const pB = easeInOut(clamp((rp - 0.55) / 0.45));
    let zc = DUR.z0, W = 0, slide = 0, angle = 0;
    W = pA * (DUR.R - DUR.z0 + 0.06);
    const rolling = rp > 0.55;
    if (rolling) { W = 50; const L = pB * (DUR.z0 + DUR.R + 0.04); zc = DUR.z0 - L; slide = L; angle = -L / (r0 + 0.02); }
    const rollM = rollMatrix(angle, r0, DUR.z0, 0);
    const yufka = [zc, W, r0, slide];
    // Endlage: liegt auf der Naht, offenes Ende zur Kamera gedreht
    const fe = this.state.base === 'duerum' ? easeInOut(this.finish.p) : 0;
    const fa = -0.85 * fe;
    const cs = Math.cos(fa), sn = Math.sin(fa), px = 0.3, pz = DUR.z0;
    const finalM = new Float32Array([cs, 0, -sn, 0, 0, 1, 0, 0, sn, 0, cs, 0, px - cs * px - sn * pz, 0, pz + sn * px - cs * pz, 1]);

    const fin = easeInOut(this.finish.p);
    const common = (p) => {
      p.set('uViewProj', vp).set('uLightVP', lvp).set('uCam', eye).set('uTime', this.time)
        .set('uRoll', rollM).set('uRollMix', rolling ? 1 : 0).set('uYufka', yufka).set('uTuck', tuck).set('uFinal', finalM)
        .set('uSquash', this.state.base === 'doener' ? fin : 0)
        .tex('uNoise', this.noise);
    };

    const drawGroup = (p, g, shadowPass) => {
      if (g.p <= 0 && g.target === 0) return;
      p.set('uP', g.p).set('uDir', g.dir).set('uFall', g.fall).set('uSpread', g.spread).set('uDeform', g.deform);
      if (!shadowPass) { p.set('uMat', g.mat); this.bindMaterial(p, g); }
      if (g.id === 'bread') { p.set('uRollMix', 0); this.meshes.bread.draw(); }
      else if (g.id === 'yufka') { p.set('uRollMix', 0); this.meshes.yufka.draw(); }
      else if (g.deform === D.SAUCE && g.meshes?.length) {
        const s = SAUCES[g.sauce];
        if (!shadowPass) p.set('uTint', s.tint).set('uSpeck', s.speck).set('uSpeckAmt', s.amt);
        for (const it of g.meshes) {
          // Hauptspur wächst zuerst, Tropfen laufen danach herunter
          p.set('uP', it.delay ? clamp((g.p - 0.55 - it.delay * 0.25) / 0.3) : clamp(g.p / 0.85));
          it.mesh.draw();
        }
      } else if (g.insts) { for (const m of g.insts) m.draw(); }
      else g.inst?.draw();
      if (g.id === 'bread' || g.id === 'yufka') p.set('uRollMix', rolling ? 1 : 0);
    };

    // Schatten
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    this.shadow.bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const sp = this.shadowProg.use();
    common(sp);
    sp.set('uViewProj', lvp);
    for (const g of this.groups.values()) drawGroup(sp, g, true);
    this.drawProps(sp, true, fin);

    // Hauptbild
    this.ms.bind();
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Hintergrund
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const fp = this.project(vp, [HEATER[0] + 0.2, HEATER[1] + 0.9, HEATER[2] - 1.5, 1]);
    const bg = this.bgProg.use();
    const fpos = this.props ? [fp[0], fp[1]] : (this.portrait ? [0.82, 0.78] : [0.93, 0.6]);
    bg.set('uRes', [this.w, this.h]).set('uTime', this.time).set('uFirePos', fpos).set('uFire', this.fire * (this.props ? 0.55 : 1)).set('uFade', this.fade).set('uIntro', 0.25 + 0.75 * easeOut(this.intro)).tex('uNoise', this.noise);
    drawFullscreen(gl, this.emptyVao);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    const p = this.prog.use();
    common(p);
    p.tex('uShadow', this.shadow.depth);
    const fire = this.fire * (0.4 + 0.6 * easeOut(this.intro));
    p.set('uKeyDir', keyDir).set('uKeyCol', [1.3, 1.25, 1.16].map((x) => x * (0.3 + 0.7 * easeOut(this.intro))))
      .set('uRimDir', rimDir).set('uRimCol', [1.7 * fire, 0.66 * fire, 0.22 * fire])
      .set('uExposure', 1.0).set('uFade', this.fade).set('uGrill', this.state.base === 'duerum' ? fin : 0).set('uToast', fin);
    // Boden und Brett
    p.set('uP', 1).set('uDir', 1).set('uFall', 0).set('uSpread', 0).set('uDeform', 0).set('uRollMix', 0).set('uSquash', 0);
    this.bindMaterial(p, null);
    // weicher Kontaktschatten: Döner länglich, Dürüm erst rund (flach), dann schmal (gerollt)
    const rolled = this.state.base === 'duerum' ? easeInOut(clamp((rp - 0.3) / 0.7)) : 0;
    const pc = G.POCKET.toWorld([0, G.BREAD.y0 + 1.0, -0.1]);
    const contact = this.state.base === 'doener' ? [pc[0], pc[2], 1.1, 0.9] : [0.3, lerp(0, DUR.z0, rolled), lerp(1.3, 1.25, rolled), lerp(1.3, 0.34, rolled)];
    p.set('uContact', contact);
    p.set('uMat', M.FLOOR);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawAt(p, this.meshes.floor, -0.16);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    p.set('uMat', M.STONE);
    this.drawAt(p, this.meshes.stone, -0.08);
    this.bindMaterial(p, null);
    this.drawProps(p, false, fin);
    p.set('uP', 1).set('uDir', 1).set('uFall', 0).set('uSpread', 0).set('uDeform', 0).set('uRollMix', 0);
    p.set('uSquash', this.state.base === 'doener' ? fin : 0);
    this.sauceUniforms(p);
    for (const g of this.groups.values()) drawGroup(p, g, false);
    this.bindMaterial(p, null);

    const sceneTex = this.ms.blit();

    // Glanzlichter
    gl.disable(gl.DEPTH_TEST);
    this.bloomA.bind();
    this.brightProg.use().tex('uTex', sceneTex).set('uTexel', [1 / this.w, 1 / this.h]);
    drawFullscreen(gl, this.emptyVao);
    for (let i = 0; i < 2; i++) {
      this.bloomB.bind();
      this.blurProg.use().tex('uTex', this.bloomA.tex).set('uDir', [(1.5 + i) / this.bloomA.w, 0]);
      drawFullscreen(gl, this.emptyVao);
      this.bloomA.bind();
      this.blurProg.use().tex('uTex', this.bloomB.tex).set('uDir', [0, (1.5 + i) / this.bloomA.h]);
      drawFullscreen(gl, this.emptyVao);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const food = this.project(vp, [0, 1.25, 0.2, 1]);
    // Schärfe liegt auf dem Gericht, Spieß und Bretträder verschwimmen
    const ref = this.h / 900;
    this.postProg.use().tex('uScene', sceneTex).tex('uBloom', this.bloomA.tex).tex('uNoise', this.noise).tex('uDepth', this.ms.resolve.depth)
      .set('uDof', [this.cam.radius, 34 * ref, (this.low ? 9 : 14) * ref, this.state.base === 'duerum' ? 0.9 : 1.1]).set('uClip', [0.1, 60]).set('uDofTaps', this.low ? 12 : 24)
      .set('uRes', [this.w, this.h]).set('uTime', this.time).set('uSteam', this.reduced ? 0.15 : this.steam).set('uSteamPos', [food[0], food[1]])
      .set('uBloomAmt', 0.22).set('uGrainAmt', this.reduced ? 0.015 : 0.025).set('uAo', [this.low ? 0.55 : 0.7, 0.32 * this.h / (2 * Math.tan(fov / 2))]);
    drawFullscreen(gl, this.emptyVao);
  }

  /** Material-Texturen und -Werte setzen (feste Texturplätze 2–5) */
  bindMaterial(p, g) {
    const m = g?.maps;
    p.set('uUseMap', m ? 1 : 0).set('uMapScale', g?.mapScale || [1, 1]).set('uTintMul', g?.tint || [1, 1, 1])
      .set('uRoughMul', g?.rough ?? 1).set('uMetal', g?.metal ?? 0).set('uSssAmt', g?.sss ?? 0).set('uEmit', g?.emit ?? 0)
      .set('uSeedOff', g?.seedOff ?? 0).set('uExtScale', g?.ext?.[0] || [1, 1, 1, 1]).set('uExtOff', g?.ext?.[1] || [0, 0, 0, 0]);
    if (m) {
      if (m.albedo) p.texAt('uMapA', m.albedo, 2);
      if (m.normal) p.texAt('uMapN', m.normal, 3);
      if (m.orm) p.texAt('uMapO', m.orm, 4);
      if (m.emissive) p.texAt('uMapE', m.emissive, 5);
    }
  }

  /** Spieß vor der Heizwand, Papier um den fertigen Dürüm */
  drawProps(p, shadowPass, fin) {
    const P = this.props;
    if (!P) return;
    p.set('uP', 1).set('uDir', 1).set('uFall', 0).set('uSpread', 0).set('uDeform', 0).set('uRollMix', 0).set('uSquash', 0);
    const spin = quatAxis([0, 1, 0], this.spin || 0);
    const meatTex = this.state.meat === 'haehnchen' ? this.tex['spiess-haehnchen'] : this.tex.spiess;
    const mat = (id, g) => { if (!shadowPass) { p.set('uMat', id); this.bindMaterial(p, g); } };
    mat(M.TEX, { maps: meatTex, mapScale: [1, 1], rough: 0.9, sss: 0.2 });
    const S3 = [SPIT_S, SPIT_S, SPIT_S];
    this.drawModel(p, P.spiess, SPIT, spin, S3);
    const steel = { tint: [0.62, 0.6, 0.57], metal: 1, rough: 0.3 };
    mat(M.SOLID, steel);
    this.drawModel(p, P.stange, SPIT, spin, S3);
    this.drawModel(p, P.kappe, SPIT, spin, S3);
    mat(M.SOLID, { tint: [0.3, 0.29, 0.27], metal: 1, rough: 0.45 });
    this.drawModel(p, P.teller, SPIT, [0, 0, 0, 1], S3);
    if (!shadowPass) {
      mat(M.HEATER, { maps: this.tex.heizung, emit: 0.55 + (this.fire - 0.85) * 1.2 });
      this.drawModel(p, P.heizung, HEATER, [0, 0, 0, 1], [SPIT_S * 1.6, SPIT_S * 1.05, 1]);
    }
  }

  drawModel(p, mesh, pos, q = [0, 0, 0, 1], s = [1, 1, 1]) {
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    for (const loc of mesh.missing) gl.vertexAttrib4f(loc, 1, 1, 1, 1);
    gl.vertexAttrib3f(4, pos[0], pos[1], pos[2]);
    gl.vertexAttrib4f(5, q[0], q[1], q[2], q[3]);
    gl.vertexAttrib3f(6, s[0], s[1], s[2]);
    gl.vertexAttrib4f(7, 0.5, 0, 1, 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, mesh.type, 0);
    gl.bindVertexArray(null);
  }

  drawAt(p, mesh, y) {
    // einfache Verschiebung über die Instanz-Konstante
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    for (const loc of mesh.missing) gl.vertexAttrib4f(loc, 0, 0, 0, 0);
    gl.vertexAttrib3f(4, 0, y, 0);
    gl.vertexAttrib4f(5, 0, 0, 0, 1);
    gl.vertexAttrib3f(6, 1, 1, 1);
    gl.vertexAttrib4f(7, 0.5, 0, 1, 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, mesh.type, 0);
    gl.bindVertexArray(null);
  }

  project(vp, p) {
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    return [(x / w) * 0.5 + 0.5, (y / w) * 0.5 + 0.5];
  }

  /** Bildschirmpunkt (0…1) eines Weltpunkts, z. B. für Beschriftungen */
  screen(p) { return this.vp ? this.project(this.vp, [...p, 1]) : [0.5, 0.5]; }

  destroy() {
    const ext = this.gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }
}

export { identity };
