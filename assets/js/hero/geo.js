// Prozedurale Geometrie für den Food Builder. Alle Maße in Dezimetern (1 = 10 cm).

const TAU = Math.PI * 2;

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.e = []; this.i = []; }
  v(p, n, uv, e = [0, 0, 0, 0]) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.e.push(e[0], e[1], e[2], e[3]);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Gitter nu × nv aus fn(u, v) → { p, n, uv, e } */
  grid(nu, nv, fn, flip = false, wrapV = false) {
    const base = this.p.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const r = fn(i / nu, j / nv);
        this.v(r.p, r.n || [0, 1, 0], r.uv || [i / nu, j / nv], r.e);
      }
    }
    const row = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * row + i, b = a + 1, c = a + row + 1, d = a + row;
        if (flip) this.quad(a, d, c, b); else this.quad(a, b, c, d);
      }
    }
    return base;
  }
  /** Normalen aus den Flächen neu berechnen (glatt) */
  smoothNormals() {
    const n = new Float32Array(this.p.length);
    const P = this.p;
    for (let k = 0; k < this.i.length; k += 3) {
      const a = this.i[k] * 3, b = this.i[k + 1] * 3, c = this.i[k + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) { n[o] += nx; n[o + 1] += ny; n[o + 2] += nz; }
    }
    for (let k = 0; k < n.length; k += 3) {
      const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
      n[k] /= l; n[k + 1] /= l; n[k + 2] /= l;
    }
    this.n = Array.from(n);
  }
  build() {
    const big = this.p.length / 3 > 65535;
    return {
      attrs: { aPos: new Float32Array(this.p), aNor: new Float32Array(this.n), aUv: new Float32Array(this.uv), aExt: new Float32Array(this.e) },
      index: big ? new Uint32Array(this.i) : new Uint16Array(this.i),
    };
  }
}

/* ---------- Platte mit Dicke, wird im Vertex-Shader verformt (Fleisch, Blätter, Streifen) ---------- */
export function slab(nu, nv) {
  const b = new Builder();
  // Oberseite (side +1) und Unterseite (side −1)
  for (const side of [1, -1]) {
    b.grid(nu, nv, (u, v) => ({ p: [u, v, side], n: [0, 0, side], uv: [u, v], e: [0, 0, 0, 0] }), side < 0);
  }
  // Rand: Streifen aus Paaren (side −1, +1)
  const edge = (pts, dir) => {
    let prev = null;
    for (const [u, v] of pts) {
      const a = b.v([u, v, -1], [0, 0, 0], [u, v], [dir[0], dir[1], 1, 0]);
      const c = b.v([u, v, 1], [0, 0, 0], [u, v], [dir[0], dir[1], 1, 0]);
      if (prev) b.quad(prev[0], a, c, prev[1]);
      prev = [a, c];
    }
  };
  const line = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k / n));
  edge(line(nu, (t) => [t, 0]), [0, -1]);
  edge(line(nv, (t) => [1, t]), [1, 0]);
  edge(line(nu, (t) => [1 - t, 1]), [0, 1]);
  edge(line(nv, (t) => [0, 1 - t]), [-1, 0]);
  return b.build();
}

/* ---------- Zylinder (Tomatenscheibe, Gurkenscheibe): r = 1, Höhe −0.5…0.5 ---------- */
export function cylinder(seg = 40, rings = 6) {
  const b = new Builder();
  for (const top of [1, -1]) {
    const c = b.v([0, 0.5 * top, 0], [0, top, 0], [0.5, 0.5], [top > 0 ? 0 : 1, 0, 0, 0]);
    let prevRing = [c];
    for (let r = 1; r <= rings; r++) {
      const rr = r / rings;
      const ring = [];
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        ring.push(b.v([x, 0.5 * top, z], [0, top, 0], [x * 0.5 + 0.5, z * 0.5 + 0.5], [top > 0 ? 0 : 1, 0, 0, 0]));
      }
      if (prevRing.length === 1) {
        for (let s = 0; s < seg; s++) top > 0 ? b.tri(c, ring[s + 1], ring[s]) : b.tri(c, ring[s], ring[s + 1]);
      } else {
        for (let s = 0; s < seg; s++) {
          if (top > 0) b.quad(prevRing[s], prevRing[s + 1], ring[s + 1], ring[s]);
          else b.quad(prevRing[s], ring[s], ring[s + 1], prevRing[s + 1]);
        }
      }
      prevRing = ring;
    }
  }
  b.grid(seg, 1, (u, v) => {
    const a = u * TAU;
    return { p: [Math.cos(a), v - 0.5, Math.sin(a)], n: [Math.cos(a), 0, Math.sin(a)], uv: [u, v], e: [2, 0, 0, 0] };
  }, true);
  return b.build();
}

/* ---------- Torus (Zwiebelring): großer Radius 1, Rohr r ---------- */
export function torus(seg = 48, tube = 10, r = 0.09) {
  const b = new Builder();
  b.grid(seg, tube, (u, v) => {
    const a = u * TAU, t = v * TAU;
    const cx = Math.cos(a), cz = Math.sin(a);
    const n = [cx * Math.cos(t), Math.sin(t), cz * Math.cos(t)];
    return { p: [cx * (1 + r * Math.cos(t)), r * Math.sin(t) * 0.7, cz * (1 + r * Math.cos(t))], n, uv: [u, v], e: [Math.cos(t), 0, 0, 0] };
  });
  return b.build();
}

/* ---------- Kugel (Falafel) ---------- */
export function sphere(nu = 32, nv = 20) {
  const b = new Builder();
  b.grid(nu, nv, (u, v) => {
    const a = u * TAU, t = v * Math.PI;
    const n = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
    return { p: n, n, uv: [u, v] };
  }, true);
  return b.build();
}

/* ---------- Röhre entlang eines Pfades (Soße, Peperoni) ----------
   pts: [[x,y,z],…], radius(t) → [breite, höhe]; up: Bezug für die Abflachung */
export function tube(pts, radius, around = 10, opts = {}) {
  const b = new Builder();
  const n = pts.length;
  const T = [], len = [0];
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)], c = pts[Math.min(n - 1, k + 1)];
    const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const l = Math.hypot(...d) || 1;
    T.push([d[0] / l, d[1] / l, d[2] / l]);
    if (k) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
  }
  const total = len[n - 1] || 1;
  // Rahmen: "oben" möglichst Welt-oben
  const up0 = opts.up || [0, 1, 0];
  for (let k = 0; k < n; k++) {
    const t = T[k];
    let side = [t[1] * up0[2] - t[2] * up0[1], t[2] * up0[0] - t[0] * up0[2], t[0] * up0[1] - t[1] * up0[0]];
    let sl = Math.hypot(...side);
    if (sl < 1e-3) { side = [1, 0, 0]; sl = 1; }
    side = side.map((x) => x / sl);
    const up = [side[1] * t[2] - side[2] * t[1], side[2] * t[0] - side[0] * t[2], side[0] * t[1] - side[1] * t[0]];
    const tt = len[k] / total;
    const [w, h] = radius(tt, k);
    for (let s = 0; s <= around; s++) {
      const a = (s / around) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      // flache Unterseite: Soße liegt auf
      const sy = sa < 0 ? sa * (opts.flat ?? 1) : sa;
      const p = [0, 1, 2].map((i) => pts[k][i] + side[i] * ca * w + up[i] * sy * h);
      const nn = [0, 1, 2].map((i) => side[i] * ca * h + up[i] * sa * w);
      const nl = Math.hypot(...nn) || 1;
      b.v(p, nn.map((x) => x / nl), [tt, s / around], [tt, pts[k][0], pts[k][1], pts[k][2]]);
    }
  }
  const row = around + 1;
  for (let k = 0; k < n - 1; k++) {
    for (let s = 0; s < around; s++) {
      const a = k * row + s;
      b.quad(a, a + row, a + row + 1, a + 1);
    }
  }
  // Endkappen
  for (const [k, dir] of [[0, -1], [n - 1, 1]]) {
    const c = b.v(pts[k], T[k].map((x) => x * dir), [k ? 1 : 0, 0.5], [k ? 1 : 0, pts[k][0], pts[k][1], pts[k][2]]);
    for (let s = 0; s < around; s++) {
      const a = k * row + s;
      dir > 0 ? b.tri(c, a, a + 1) : b.tri(c, a + 1, a);
    }
  }
  return b.build();
}

/* ---------- Scheibe (Yufka) in flachen Koordinaten, Rollen im Shader ----------
   Zwei Lagen (aExt.y = +1 oben, −1 unten) und eine Randkante (aExt.z = 1): der Fladen hat echte Dicke. */
export function disc(R, rings = 40, seg = 96) {
  const b = new Builder();
  const wob = (a, k) => 1 + k * (0.025 * Math.sin(a * 5 + 1.3) + 0.018 * Math.sin(a * 11 + 0.4));
  const outer = { 1: [], '-1': [] };
  for (const side of [1, -1]) {
    const c = b.v([0, 0, 0], [0, side, 0], [0.5, 0.5], [0, side, 0, 0]);
    let prev = null;
    for (let r = 1; r <= rings; r++) {
      const rr = (r / rings) * R;
      const ring = [];
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU;
        const w = wob(a, r === rings ? 1 : (r / rings) ** 4);
        const x = Math.cos(a) * rr * w, z = Math.sin(a) * rr * w;
        ring.push(b.v([x, 0, z], [0, side, 0], [x / R * 0.5 + 0.5, z / R * 0.5 + 0.5], [r / rings, side, 0, 0]));
      }
      const tri = (p, q, t) => (side > 0 ? b.tri(p, q, t) : b.tri(p, t, q));
      if (!prev) for (let s = 0; s < seg; s++) tri(c, ring[s + 1], ring[s]);
      else for (let s = 0; s < seg; s++) { tri(prev[s], prev[s + 1], ring[s + 1]); tri(prev[s], ring[s + 1], ring[s]); }
      prev = ring;
    }
    outer[side] = prev;
  }
  // Randkante
  const top = [], bot = [];
  for (let s = 0; s <= seg; s++) {
    const a = (s / seg) * TAU;
    const w = wob(a, 1);
    const x = Math.cos(a) * R * w, z = Math.sin(a) * R * w;
    top.push(b.v([x, 0, z], [Math.cos(a), 0, Math.sin(a)], [x / R * 0.5 + 0.5, z / R * 0.5 + 0.5], [1, 1, 1, 0]));
    bot.push(b.v([x, 0, z], [Math.cos(a), 0, Math.sin(a)], [x / R * 0.5 + 0.5, z / R * 0.5 + 0.5], [1, -1, 1, 0]));
  }
  for (let s = 0; s < seg; s++) b.quad(top[s], bot[s], bot[s + 1], top[s + 1]);
  return b.build();
}

/* ---------- abgerundeter Quader (Holzbrett) ---------- */
export function roundedBox(w, h, d, r, n = 10) {
  const b = new Builder();
  const half = [w / 2, h / 2, d / 2];
  const e = half.map((x) => x - r);
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  // Raster dichter an den Kanten
  const g = (t) => { const s = t * 2 - 1; return Math.sign(s) * Math.pow(Math.abs(s), 0.6); };
  for (const [nn, uu, vv] of faces) {
    b.grid(n, n, (u, v) => {
      const su = g(u), sv = g(v);
      const s = [0, 1, 2].map((i) => (nn[i] + uu[i] * su + vv[i] * sv) * half[i]);
      const c = s.map((x, i) => Math.max(-e[i], Math.min(e[i], x)));
      let dv = s.map((x, i) => x - c[i]);
      const l = Math.hypot(...dv) || 1;
      dv = dv.map((x) => x / l);
      const p = c.map((x, i) => x + dv[i] * r);
      return { p, n: dv, uv: [p[0], p[2]], e: [p[1], 0, 0, 0] };
    });
  }
  return b.build();
}

export function plane(size) {
  const b = new Builder();
  b.grid(1, 1, (u, v) => ({ p: [(u - 0.5) * size, 0, (v - 0.5) * size], n: [0, 1, 0], uv: [(u - 0.5) * size, (v - 0.5) * size] }), true);
  return b.build();
}

/* ---------- Döner: Fladenbrot-Tasche, aufrecht im Papier ----------
   Ein Viertel vom runden Fladenbrot, aufgeschnitten und hochkant gehalten: hinten eine hohe Wand mit dem runden,
   dicken Rand als Bogen oben, links die Falte, vorn eine niedrige Wand. Rechts vorn ist die Tasche offen, dort quillt
   die Füllung heraus. Lokale Maße: y nach oben, z zur Kamera. Danach leicht nach hinten und links gekippt (POCKET.q).
   aExt: x = Kruste (1) / Krume (0), y = Wölbung, z = Verdeckung, w = 0. */
export const BREAD = { H: 1.72, y0: 0.1, psi0: 0.2, psi1: Math.PI * 2 - 0.98 };

// kleines Rauschen für die Teigoberfläche
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Ausrichtung der Tasche in der Welt: etwas nach hinten und nach links gelehnt, leicht zur Kamera gedreht
function qAxis(ax, a) { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; }
function qMul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function qRot(q, v) {
  const [x, y, z, w] = q;
  const cx = y * v[2] - z * v[1] + w * v[0], cy = z * v[0] - x * v[2] + w * v[1], cz = x * v[1] - y * v[0] + w * v[2];
  return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)];
}
// Liegend: die hohe Rückwand liegt auf dem Teller, die Öffnung zeigt zur Kamera, die niedrige Vorderwand ist oben.
// Etwas schräg zur Kamera gedreht, die Öffnung leicht angehoben.
export const POCKET = {
  q: qMul(qAxis([0, 1, 0], Math.PI - 0.42), qMul(qAxis([0, 0, 1], 0.06), qAxis([1, 0, 0], -Math.PI / 2 + 0.12))),
  pos: [0, 0, 0],
  toWorld(p) { const r = qRot(this.q, p); return [r[0] + this.pos[0], r[1] + this.pos[1], r[2] + this.pos[2]]; },
  dir(d) { return qRot(this.q, d); },
};

/** Halbachsen des Querschnitts in Höhe y: Breite a, Tiefe hinten bB, Tiefe vorn bF */
export function section(y) {
  const t = Math.max(0, Math.min(1.15, (y - BREAD.y0) / BREAD.H));
  const s = Math.sqrt(t);
  return { a: 0.3 + 0.78 * s, bB: 0.1 + 0.24 * s, bF: 0.12 + 0.36 * Math.pow(t, 0.85) };
}
/** Punkt auf der Mittelfläche der Wand bei Winkel psi (0 rechts, π/2 hinten, π links, 3π/2 vorn) und Höhe y */
export function wallAt(psi, y) {
  const S = section(y);
  const sn = Math.sin(psi), cs = Math.cos(psi);
  const b = sn > 0 ? S.bB : S.bF;
  const p = [S.a * cs, y, -b * sn];
  const n = [cs / S.a, 0, -sn / b];
  const l = Math.hypot(n[0], n[2]);
  return { p, n: [n[0] / l, 0, n[2] / l] };
}
/** Höhe der Wandoberkante: hinten Bogen, links abfallend, vorn niedrig */
export function wallTop(psi) {
  const B = BREAD;
  // hinten ein runder Bogen, der zu beiden Enden abfällt; vorn eine niedrige Wand
  if (psi <= Math.PI) {
    const u = (psi - B.psi0) / (Math.PI - B.psi0);
    return B.y0 + B.H * (0.36 + 0.64 * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * u)), 0.75)) + 0.02 * Math.sin(psi * 7.0);
  }
  // Oberhälfte: gleicher Bogen, etwas kürzer, liegt auf der Füllung
  const v = (psi - Math.PI) / (B.psi1 - Math.PI);
  return B.y0 + B.H * (0.36 + 0.64 * Math.pow(Math.sin(Math.PI * (0.94 - 0.6 * v)), 0.75)) - B.H * 0.1 * sstep(0.0, 0.35, v) + 0.02 * Math.sin(psi * 5.0);
}
const wallTh = (psi, w) => 0.085 + 0.02 * Math.sin(psi * 3 + 1) + 0.05 * sstep(0.85, 1.0, w);

export function bread(nPsi = 120, nY = 44) {
  const B = BREAD;
  const b = new Builder();
  const psiAt = (u) => B.psi0 + (B.psi1 - B.psi0) * u;
  // Arbeitsflächen in lokalen Maßen; Teigdellen außen
  const dent = (psi, y) => (vnoise(psi * 5.0, y * 4.0) - 0.5) * 0.025 + (vnoise(psi * 14.0, y * 11.0) - 0.5) * 0.008;
  const W = (p) => POCKET.toWorld(p);
  const arcLen = (psi) => psi * 0.75;
  // Außen (Kruste) und innen (Krume)
  for (const side of [1, -1]) {
    b.grid(nPsi, nY, (u, w) => {
      const psi = psiAt(u);
      const top = wallTop(psi);
      const y = B.y0 + (top - B.y0) * w;
      const { p, n } = wallAt(psi, y);
      const th = wallTh(psi, w) * 0.5;
      const d = side > 0 ? dent(psi, y) : 0;
      const q = [p[0] + n[0] * (th + d) * side, y, p[2] + n[2] * (th + d) * side];
      const ao = side > 0 ? 1 : 0.35 + 0.65 * sstep(0.0, 0.9, w);
      return { p: W(q), uv: [arcLen(psi) * 2.0, y * 2.0], e: [side > 0 ? 1 : 0, side > 0 ? d : 0, ao, side > 0 ? 1 : 0] };
    }, side < 0);
  }
  // runder, dicker Rand oben: von außen über die Kante nach innen
  b.grid(nPsi, 10, (u, k) => {
    const psi = psiAt(u);
    const top = wallTop(psi);
    const { p, n } = wallAt(psi, top);
    const th = wallTh(psi, 1) * 0.5;
    const a = k * Math.PI;
    // Schnittkante: fast flach, unregelmäßig gerissen, Kruste nur als dünne Linie außen
    const r = th * (0.35 + 0.25 * vnoise(psi * 9, 3.1) + 0.12 * vnoise(psi * 31, k * 4));
    const q = [p[0] + n[0] * th * Math.cos(a), top + r * Math.sin(a), p[2] + n[2] * th * Math.cos(a)];
    return { p: W(q), uv: [arcLen(psi) * 2.0, top * 2.0 + k * 0.3], e: [sstep(0.14, 0.02, k), 0, 1, 2] };
  });
  // Schnittflächen an beiden Enden: Krume mit Krustenlinie außen
  for (const [psi, flip] of [[B.psi0, true], [B.psi1, false]]) {
    const top = wallTop(psi);
    b.grid(nY, 6, (w, k) => {
      const y = B.y0 + (top - B.y0) * w;
      const { p, n } = wallAt(psi, y);
      const th = wallTh(psi, w) * 0.5;
      const o = th * (1 - 2 * k);
      const q = [p[0] + n[0] * o, y, p[2] + n[2] * o];
      return { p: W(q), uv: [k * 0.4 + psi, y * 2.0], e: [sstep(0.12, 0.0, k), 0, 0.9, 0] };
    }, flip);
  }
  // Boden (steckt im Papier)
  b.grid(nPsi, 4, (u, k) => {
    const psi = psiAt(u);
    const { p } = wallAt(psi, B.y0);
    const q = [p[0] * (1 - k), B.y0 - 0.02, p[2] * (1 - k)];
    return { p: W(q), uv: [u, k], e: [1, 0, 0.6, 0] };
  }, true);
  b.smoothNormals();
  return b.build();
}

/** Platz in der Tasche: Punkt bei Winkel psi, Höhe y, Anteil f von der Wand (0) zur Mitte (1), lokal → Welt */
export function pocketPoint(psi, y, f = 0, out = 0) {
  const { p, n } = wallAt(psi, y);
  const th = wallTh(psi, (y - BREAD.y0) / Math.max(0.1, wallTop(psi) - BREAD.y0)) * 0.5;
  return [p[0] * (1 - f) - n[0] * (th + 0.02) * (1 - f) + n[0] * out, y, p[2] * (1 - f) - n[2] * (th + 0.02) * (1 - f) + n[2] * out];
}

/* ---------- Pergamentpapier um die Tasche (zerknittert, oben unregelmäßig eingerissen) ---------- */
export function wrapPaper(nPsi = 110, nY = 26) {
  const B = BREAD;
  const b = new Builder();
  const p0 = 0.7, p1 = B.psi1 + 0.42;
  const topY = (psi) => {
    const v = (psi - p0) / (p1 - p0);
    const base = 0.36 + 0.2 * Math.sin(Math.PI * Math.min(1, v * 1.2)) - 0.12 * sstep(0.6, 1.0, v);
    return B.y0 + base + (vnoise(psi * 6, 1.3) - 0.5) * 0.08 + (vnoise(psi * 19, 4.1) - 0.5) * 0.025;
  };
  b.grid(nPsi, nY, (u, w) => {
    const psi = p0 + (p1 - p0) * u;
    const top = topY(psi);
    const y = B.y0 - 0.07 + (top - B.y0 + 0.07) * w;
    const yy = Math.max(B.y0, y);
    const { p, n } = wallAt(Math.min(psi, B.psi1 + 0.4), yy);
    const th = wallTh(psi, 0.2) * 0.5;
    // Falten: längs laufende Knicke, dazu kleine Knitter
    const fold = Math.abs(Math.sin(psi * 9.0 + vnoise(psi * 3, y * 2) * 3.0)) * 0.025;
    const crinkle = (vnoise(psi * 16, y * 14) - 0.5) * 0.016 + (vnoise(psi * 40, y * 34) - 0.5) * 0.006;
    const flare = 0.05 * sstep(0.6, 1.0, w) + 0.04 * (1 - sstep(0.0, 0.3, w));
    const off = th + 0.025 + fold + crinkle + flare;
    const shrink = y < B.y0 ? 1 - (B.y0 - y) * 4 : 1;
    const q = [(p[0] + n[0] * off) * shrink, y, (p[2] + n[2] * off) * shrink];
    return { p: POCKET.toWorld(q), uv: [psi * 0.9, y * 1.6], e: [fold * 30.0, crinkle * 40.0, 0.85 + 0.15 * w, 0] };
  });
  b.smoothNormals();
  return b.build();
}

/** Papierbogen auf dem Teller, unter dem Döner, nach vorn rechts herausstehend */
export function paperSheet(n = 48) {
  const b = new Builder();
  const cs = Math.cos(0.5), sn = Math.sin(0.5);
  b.grid(n, n, (u, v) => {
    const x = (u - 0.5) * 1.7, z = (v - 0.5) * 1.4;
    const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    const lift = Math.pow(sstep(0.6, 1.0, edge), 1.6) * 0.05;
    const h = 0.012 + lift + (vnoise(u * 9, v * 9) - 0.5) * 0.03 * (0.3 + edge) + (vnoise(u * 30, v * 30) - 0.5) * 0.006;
    const px = x * cs - z * sn + 0.2, pz = x * sn + z * cs + 0.25;
    // in der Tellermulde bleiben: zum Rand hin anheben
    const rr = Math.hypot(px, pz);
    const y = h + Math.max(0, rr - 1.3) * 0.32;
    return { p: [px, y, pz], uv: [u * 2.3, v * 2.0], e: [0, (vnoise(u * 30, v * 30) - 0.5) * 0.5, 1, 0] };
  });
  b.smoothNormals();
  return b.build();
}

/* ---------- weißer Teller (Drehkörper) ---------- */
export function plate(seg = 96) {
  const b = new Builder();
  // Profil von der Mitte nach außen und unten zurück: [r, y]
  const prof = [[0, 0], [0.6, 0], [1.2, 0.004], [1.38, 0.02], [1.55, 0.07], [1.72, 0.13], [1.86, 0.165], [1.93, 0.17], [1.97, 0.158], [1.95, 0.135], [1.8, 0.1], [1.55, 0.03], [1.25, -0.05], [1.15, -0.1], [1.05, -0.115], [0.9, -0.1], [0, -0.09]];
  const nP = prof.length;
  const base = b.p.length / 3;
  for (let j = 0; j < nP; j++) {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const [r, y] = prof[j];
      b.v([Math.cos(a) * r, y, Math.sin(a) * r], [0, 1, 0], [i / seg, j / (nP - 1)], [r, 0, 0, 0]);
    }
  }
  const row = seg + 1;
  for (let j = 0; j < nP - 1; j++) for (let i = 0; i < seg; i++) { const a = base + j * row + i; b.quad(a, a + row, a + row + 1, a + 1); }
  b.smoothNormals();
  return b.build();
}

// Auf den Teller setzen: tiefster Punkt der Außenwand auf die Tellermulde, Mitte über die Tellermitte
(function settle() {
  let minY = 1e9, sx = 0, sz = 0, n = 0;
  for (let i = 0; i <= 60; i++) {
    const psi = BREAD.psi0 + (BREAD.psi1 - BREAD.psi0) * (i / 60);
    const top = wallTop(psi);
    for (let j = 0; j <= 20; j++) {
      const y = BREAD.y0 + (top - BREAD.y0) * (j / 20);
      const { p, n: nn } = wallAt(psi, y);
      const th = wallTh(psi, j / 20) * 0.5 + 0.01;
      const r = qRot(POCKET.q, [p[0] + nn[0] * th, y, p[2] + nn[2] * th]);
      minY = Math.min(minY, r[1]); sx += r[0]; sz += r[2]; n++;
    }
  }
  POCKET.pos = [-sx / n + 0.05, -minY + 0.004, -sz / n - 0.05];
})();

/** Steinplatte: flacher Quader mit gebrochenen Kanten */
export function slab2(w, h, d) { return roundedBox(w, h, d, 0.03, 12); }
