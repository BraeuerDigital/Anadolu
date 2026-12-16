// Baut die 3D-Modelle des Food Builders als GLB (glTF 2.0, binär) mit eingebetteten PBR-Texturen.
// Aufruf (im Repo-Ordner):  node tools/hero/models.mjs      (vorher: python3 tools/hero/textures.py)
//
// Alle Modelle sind prozedural modelliert (keine Scans). Jede Datei lässt sich in Blender öffnen und durch einen
// Scan oder ein professionell modelliertes Asset mit gleichem Mesh-Namen ersetzen; die Szene lädt dann automatisch das neue.
// Einheiten: 1 = 10 cm. Ausrichtung: y oben, z zur Kamera.

import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bread } from '../../assets/js/hero/geo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'assets', 'hero', 'models');
const TEX = join(ROOT, 'assets', 'hero', 'tex');
mkdirSync(OUT, { recursive: true });
const TAU = Math.PI * 2;

/* ---------- Hilfen ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15;

class Mesh {
  constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
  v(p, uv, c = [1, 1, 1, 1]) { this.p.push(...p); this.uv.push(...uv); this.c.push(...c); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  tri(a, b, c) { this.i.push(a, b, c); }
  normals() {
    const n = new Float32Array(this.p.length), P = this.p;
    for (let k = 0; k < this.i.length; k += 3) {
      const a = this.i[k] * 3, b = this.i[k + 1] * 3, c = this.i[k + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) { n[o] += nx; n[o + 1] += ny; n[o + 2] += nz; }
    }
    for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
    this.n = Array.from(n);
    return this;
  }
}

/* ---------- GLB schreiben ---------- */
function glb(file, meshes, material) {
  const json = { asset: { version: '2.0', generator: 'Anadolu Food Builder (tools/hero/models.mjs)' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] };
  const chunks = [];
  let off = 0;
  const view = (buf, target) => {
    const pad = (4 - (buf.byteLength % 4)) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.byteLength, ...(target ? { target } : {}) });
    chunks.push(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
    if (pad) chunks.push(Buffer.alloc(pad));
    off += buf.byteLength + pad;
    return json.bufferViews.length - 1;
  };
  const acc = (arr, type, comp, target, minmax) => {
    const bv = view(arr, target);
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
    const a = { bufferView: bv, componentType: comp, count: arr.length / n, type, ...(comp === 5121 ? { normalized: true } : {}) };
    if (minmax) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < arr.length; k += 3) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], arr[k + j]); mx[j] = Math.max(mx[j], arr[k + j]); }
      a.min = mn; a.max = mx;
    }
    json.accessors.push(a);
    return json.accessors.length - 1;
  };
  // Material mit Texturen
  const texIdx = {};
  // Texturen liegen außerhalb (../tex/), damit mehrere Modelle sie teilen und Fleischsorten sie tauschen können
  for (const [slot, path] of Object.entries(material.maps || {})) {
    readFileSync(join(TEX, path)); // muss existieren
    json.images.push({ uri: `../tex/${path}`, mimeType: 'image/jpeg', name: path });
    json.textures.push({ source: json.images.length - 1, sampler: 0 });
    texIdx[slot] = json.textures.length - 1;
  }
  const mat = { name: material.name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: material.metal ?? 0, roughnessFactor: 1 }, doubleSided: !!material.doubleSided };
  if (texIdx.albedo != null) mat.pbrMetallicRoughness.baseColorTexture = { index: texIdx.albedo };
  if (texIdx.orm != null) { mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: texIdx.orm }; mat.occlusionTexture = { index: texIdx.orm }; }
  if (texIdx.normal != null) mat.normalTexture = { index: texIdx.normal, scale: 1 };
  if (texIdx.emissive != null) { mat.emissiveTexture = { index: texIdx.emissive }; mat.emissiveFactor = [1, 1, 1]; }
  if (!texIdx.albedo && material.color) mat.pbrMetallicRoughness.baseColorFactor = material.color;
  if (material.rough != null) mat.pbrMetallicRoughness.roughnessFactor = material.rough;
  json.materials.push(mat);
  for (const [name, m] of meshes) {
    if (!m.n) m.normals();
    const big = m.p.length / 3 > 65535;
    const attributes = {
      POSITION: acc(new Float32Array(m.p), 'VEC3', 5126, 34962, true),
      NORMAL: acc(new Float32Array(m.n), 'VEC3', 5126, 34962),
      TEXCOORD_0: acc(new Float32Array(m.uv), 'VEC2', 5126, 34962),
      COLOR_0: acc(new Uint8Array(m.c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255))), 'VEC4', 5121, 34962),
    };
    const indices = acc(big ? new Uint32Array(m.i) : new Uint16Array(m.i), 'SCALAR', big ? 5125 : 5123, 34963);
    json.meshes.push({ name, primitives: [{ attributes, indices, material: 0 }] });
    json.nodes.push({ name, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  const bin = Buffer.concat(chunks);
  json.buffers.push({ byteLength: bin.length });
  let js = Buffer.from(JSON.stringify(json));
  const jpad = (4 - (js.length % 4)) % 4;
  js = Buffer.concat([js, Buffer.alloc(jpad, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([header, jh, js, bh, bin]);
  writeFileSync(join(OUT, file), out);
  console.log(file, (out.length / 1024).toFixed(0) + ' KB', meshes.map(([n, m]) => `${n}:${m.i.length / 3}△`).join(' '));
}

const maps = (name) => ({ albedo: `${name}-albedo.jpg`, normal: `${name}-normal.jpg`, orm: `${name}-orm.jpg` });

/* ---------- Fleischscheibe vom Spieß: dünn, unregelmäßig, mit Falten und eingerollten Rändern ---------- */
function shaving(seed, cell) {
  const r = rng(seed);
  const m = new Mesh();
  const nu = 22, nv = 16;
  const W = 0.44 + r() * 0.14, H = 0.3 + r() * 0.1;
  const h = [r(), r(), r(), r(), r(), r()];
  // Falten: zwei Linien, über die das Blatt knickt
  const folds = Array.from({ length: 2 + (r() > 0.5 ? 1 : 0) }, () => {
    const a = r() * Math.PI; return { n: [Math.cos(a), Math.sin(a)], d: (r() - 0.5) * 0.5, k: (r() - 0.5) * 0.12, w: 0.06 + r() * 0.08 };
  });
  const curl = (r() - 0.3) * 0.5;
  const shape = (u, v) => {
    let x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    const dx = x * Math.sqrt(1 - y * y / 2), dy = y * Math.sqrt(1 - x * x / 2);
    const a = Math.atan2(dy, dx), rad = Math.hypot(dx, dy);
    const rr = 1 + 0.16 * Math.sin(a * 2 + h[0] * 6) + 0.1 * Math.sin(a * 3 + h[1] * 6) + 0.05 * Math.sin(a * 7 + h[2] * 6) + 0.03 * Math.sin(a * 13 + h[3] * 6);
    const px = dx * rr * W / 2, py = dy * rr * H / 2;
    let z = 0;
    for (const f of folds) {
      const sd = (px / W * 2) * f.n[0] + (py / H * 2) * f.n[1] - f.d;
      z += f.k * Math.sqrt(sd * sd + f.w * f.w);
    }
    z += curl * Math.pow(rad, 3) * 0.12;
    z += (fbm(px * 9 + seed, py * 9) - 0.5) * 0.025;
    // dünner Rand, wellig
    const edge = Math.pow(Math.min(1, rad), 4);
    z += Math.sin(a * (9 + h[4] * 6) + h[5] * 6) * edge * 0.018;
    const thick = 0.006 + 0.018 * Math.sqrt(Math.max(0, 1 - Math.min(1, rad * rr) ** 2)) * (0.7 + 0.6 * fbm(px * 6, py * 6 + seed));
    return { p: [px, py, z], t: thick, uv: [cell[0] + (u * 0.9 + 0.05) * 0.5, cell[1] + (v * 0.9 + 0.05) * 0.5] };
  };
  const grid = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(shape(i / nu, j / nv));
  // Mittelfläche → Normalen schätzen
  const mid = new Mesh();
  grid.forEach((g) => mid.v(g.p, g.uv));
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i; mid.quad(a, a + 1, a + row + 1, a + row); }
  mid.normals();
  const base = (side) => {
    const o = m.p.length / 3;
    grid.forEach((g, k) => {
      const n = mid.n.slice(k * 3, k * 3 + 3);
      m.v([g.p[0] + n[0] * g.t * 0.5 * side, g.p[1] + n[1] * g.t * 0.5 * side, g.p[2] + n[2] * g.t * 0.5 * side], g.uv, [1, side > 0 ? 1 : 0.8, 1, 1]);
    });
    return o;
  };
  const top = base(1), bot = base(-1);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i;
    m.quad(top + a, top + a + 1, top + a + row + 1, top + a + row);
    m.quad(bot + a, bot + a + row, bot + a + row + 1, bot + a + 1);
  }
  // Rand schließen (dunkler: Kruste)
  const ring = [];
  for (let i = 0; i < nu; i++) ring.push(i);
  for (let j = 0; j < nv; j++) ring.push(j * row + nu);
  for (let i = nu; i > 0; i--) ring.push(nv * row + i);
  for (let j = nv; j > 0; j--) ring.push(j * row);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    m.quad(top + b, top + a, bot + a, bot + b);
  }
  m.normals();
  return m;
}

/* ---------- Salatblatt (Lollo/Blattsalat): gewölbt, krause Ränder, Mittelrippe ---------- */
function leaf(seed) {
  const r = rng(seed);
  const m = new Mesh();
  const nu = 30, nv = 26;
  const W = 0.5 + r() * 0.2, H = 0.42 + r() * 0.16;
  const h = [r(), r(), r(), r()];
  const cup = 0.12 + r() * 0.12;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    let x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    const dx = x * Math.sqrt(1 - y * y / 2), dy = y * Math.sqrt(1 - x * x / 2);
    const a = Math.atan2(dy, dx), rad = Math.hypot(dx, dy);
    const rr = 1 + 0.08 * Math.sin(a * 2 + h[0] * 6) + 0.05 * Math.sin(a * 5 + h[1] * 6) + 0.025 * Math.sin(a * 9 + h[2] * 6);
    const px = dx * rr * W / 2, py = dy * rr * H / 2;
    let z = cup * (1 - Math.cos(dx * 1.3)) * 0.6 + cup * 0.3 * dy * dy;
    // Krause: hochfrequente Wellen, nur am Rand
    const fr = Math.pow(rad, 3.2);
    z += (Math.sin(a * 11 + h[3] * 6) * 0.6 + Math.sin(a * 17) * 0.4) * fr * 0.03;
    z += (fbm(px * 6 + seed, py * 6) - 0.5) * 0.04 * fr;
    // Mittelrippe als leichte Kante
    z -= 0.012 * Math.exp(-Math.pow(dx * 6, 2)) * (1 - Math.abs(dy) * 0.5);
    m.v([px, py, z], [u, v]);
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i; m.quad(a, a + 1, a + row + 1, a + row); }
  return m.normals();
}

/* ---------- Drehspieß: Fleischkegel mit Lagen, Spießstange, Teller ---------- */
function spit() {
  const m = new Mesh();
  const rings = 70, seg = 96, HGT = 2.4;
  const R = (t) => 0.4 + 0.2 * Math.pow(t, 0.9) - 0.07 * Math.pow(Math.max(0, (t - 0.9) / 0.1), 2);
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      // Lagen (waagerecht gestapelt), Brocken, frisch geschnittene Seite glatter
      const layer = Math.sin(t * HGT * 38 + fbm(a * 2, t * 6) * 4) * 0.012;
      const chunk = (fbm(Math.cos(a) * 3 + 7, t * 12) - 0.5) * 0.045 + (fbm(Math.cos(a) * 9, t * 30 + Math.sin(a) * 5) - 0.5) * 0.02;
      const cut = Math.exp(-Math.pow(((a - Math.PI * 0.5 + TAU) % TAU - Math.PI) / 0.7, 2)) * 0.03;
      const rr = R(t) + layer + chunk - cut;
      // Kappe oben und unten abrunden
      const capT = t > 0.96 ? (t - 0.96) / 0.04 : 0, capB = t < 0.03 ? (0.03 - t) / 0.03 : 0;
      const k = Math.sqrt(Math.max(0, 1 - Math.max(capT, capB) ** 2));
      m.v([Math.cos(a) * rr * k, t * HGT, Math.sin(a) * rr * k], [(s / seg) * 4, t * 4.2]);
    }
  }
  const row = seg + 1;
  for (let j = 0; j < rings; j++) for (let s = 0; s < seg; s++) { const a = j * row + s; m.quad(a, a + row, a + row + 1, a + 1); }
  return m.normals();
}
function cylinderMesh(r0, r1, y0, y1, seg = 32, cap = true) {
  const m = new Mesh();
  for (let j = 0; j <= 1; j++) for (let s = 0; s <= seg; s++) {
    const a = (s / seg) * TAU, rr = j ? r1 : r0;
    m.v([Math.cos(a) * rr, j ? y1 : y0, Math.sin(a) * rr], [s / seg, j]);
  }
  const row = seg + 1;
  for (let s = 0; s < seg; s++) m.quad(s, s + row, s + row + 1, s + 1);
  if (cap) for (const [y, rr, up] of [[y0, r0, -1], [y1, r1, 1]]) {
    const c = m.v([0, y, 0], [0.5, 0.5]);
    const o = m.p.length / 3;
    for (let s = 0; s <= seg; s++) { const a = (s / seg) * TAU; m.v([Math.cos(a) * rr, y, Math.sin(a) * rr], [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5]); }
    for (let s = 0; s < seg; s++) up > 0 ? m.tri(c, o + s + 1, o + s) : m.tri(c, o + s, o + s + 1);
  }
  return m.normals();
}
function merge(...ms) {
  const m = new Mesh();
  for (const a of ms) {
    const o = m.p.length / 3;
    m.p.push(...a.p); m.uv.push(...a.uv); m.c.push(...a.c); if (a.n) (m.n = m.n || []).push(...a.n);
    m.i.push(...a.i.map((x) => x + o));
  }
  return m;
}

/* ---------- Grill-Heizwand hinter dem Spieß ---------- */
function heater() {
  const m = new Mesh();
  const W = 0.9, H = 2.3;
  const a = m.v([-W / 2, 0.15, 0], [0, 1]), b = m.v([W / 2, 0.15, 0], [1, 1]), c = m.v([W / 2, 0.15 + H, 0], [1, 0]), d = m.v([-W / 2, 0.15 + H, 0], [0, 0]);
  m.quad(a, b, c, d);
  return m.normals();
}

/* ---------- Papiermanschette für den Dürüm: zerknittert, oben gezackt ---------- */
function sleeve() {
  const m = new Mesh();
  const nu = 40, nv = 64;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, a = (j / nv) * TAU;
    const edge = 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(a * 9)) * 0.6 + (fbm(a * 2, 3) - 0.5) * 0.15;
    const x = u * edge; // 0 … ca. 1 entlang der Rolle
    const crinkle = (fbm(a * 3 + 1, u * 8) - 0.5) * 0.08 + Math.sin(a * 14 + u * 9) * 0.015;
    const rr = 1 + crinkle + u * 0.03;
    m.v([x, Math.cos(a) * rr, Math.sin(a) * rr], [u, (1 - j / nv) * 2]);
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i; m.quad(a, a + row, a + row + 1, a + 1); }
  return m.normals();
}

/* ---------- Brot aus dem bestehenden Generator übernehmen ---------- */
function breadMesh() {
  const g = bread(110, 40);
  const m = new Mesh();
  const P = g.attrs.aPos, N = g.attrs.aNor, U = g.attrs.aUv, E = g.attrs.aExt;
  for (let k = 0; k < P.length / 3; k++) {
    // UV = Oberflächenmaß (Länge, Bogen) in Dezimetern; der Shader skaliert. COLOR_0: Kruste, Wölbung (×10 + 0.5), Verdeckung
    m.v([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]], [U[k * 2], U[k * 2 + 1]], [E[k * 4], E[k * 4 + 1] * 10 + 0.5, E[k * 4 + 2], E[k * 4 + 3] * 0.5]);
  }
  m.n = Array.from(N);
  m.i = Array.from(g.index);
  return m;
}

glb('brot.glb', [['brot', breadMesh()]], { name: 'brot', maps: maps('brot') });
const cells = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]];
glb('fleisch.glb', Array.from({ length: 8 }, (_, k) => [`scheibe-${k}`, shaving(11 + k * 7, cells[k % 4])]), { name: 'fleisch', maps: maps('fleisch'), doubleSided: true });
glb('salat.glb', Array.from({ length: 6 }, (_, k) => [`blatt-${k}`, leaf(5 + k * 13)]), { name: 'salat', color: [0.55, 0.78, 0.28, 1], rough: 0.36, doubleSided: true });
const sp = spit();
glb('spiess.glb', [['spiess', sp]], { name: 'spiess', maps: maps('spiess') });
glb('stahl.glb', [['stange', cylinderMesh(0.024, 0.024, -0.35, 2.75, 16)], ['teller', cylinderMesh(0.62, 0.66, -0.4, -0.34, 48)], ['kappe', cylinderMesh(0.14, 0.05, 2.45, 2.55, 32)]], { name: 'stahl', color: [0.92, 0.92, 0.9, 1], metal: 1, rough: 0.28 });
glb('heizung.glb', [['heizung', heater()]], { name: 'heizung', maps: { emissive: 'heizung-emissive.jpg' }, color: [0.02, 0.015, 0.01, 1] });
glb('papier.glb', [['manschette', sleeve()]], { name: 'papier', maps: maps('papier'), doubleSided: true });
