// Shader des Food Builders: Material-Uber-Shader (physikalisch angelehnt), Schatten, Hintergrund, Nachbearbeitung.

export const M = {
  BREAD: 1, BEEF: 2, CHICKEN: 3, LEAF: 4, TOMATO: 5, ONION: 6, CABBAGE: 7, CHEESE: 8, PEPERONI: 9,
  FALAFEL: 10, SAUCE: 11, YUFKA: 12, WOOD: 13, FLOOR: 14, MINCE: 15, TEX: 16, SOLID: 18, HEATER: 19, FOIL: 20, PAPER: 21, PLATE: 22, STONE: 23,
};
export const D = { NONE: 0, SLAB: 1, YUFKA: 2, SAUCE: 3, SPHERE: 4, RING: 5 }; // RING = halbe Tomatenscheibe

const COMMON = `
uniform mat4 uViewProj;
uniform mat4 uLightVP;
uniform vec3 uCam;
uniform float uTime;
uniform sampler2D uNoise;
// Erscheinen / Entfernen einer Gruppe
uniform float uP;      // 0 … 1
uniform float uDir;    // +1 hinzufügen, −1 entfernen
uniform float uFall;   // Fallhöhe
uniform float uSpread; // Staffelung
uniform int uDeform;
// Rollen (Dürüm)
uniform mat4 uRoll;
uniform float uRollMix;
uniform vec4 uYufka;   // x: Kontaktpunkt z, y: Wickellänge vorne, z: Radius, w: Verschiebung z
uniform float uSquash; // Fertigstellen: leichtes Andrücken
uniform float uTuck;   // Dürüm: ein Ende einschlagen (0 … 1)
uniform mat4 uFinal;   // Dürüm: Endlage (auf der Naht, offenes Ende zur Kamera)
uniform mat4 uSauceM;  // Welt → Soßenebene (xy = Fläche, auf der die Soße liegt)

vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float hash1(float n){ return fract(sin(n) * 43758.5453123); }
vec3 hash3(float n){ return fract(sin(vec3(n, n + 1.7, n + 3.1)) * vec3(43758.5453, 22578.1459, 19642.3490)); }
vec4 nz(vec2 p){ return texture(uNoise, p); }
`;

export const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aExt;
layout(location=4) in vec3 iPos;
layout(location=5) in vec4 iRot;
layout(location=6) in vec3 iScl;
layout(location=7) in vec4 iSeed;
${COMMON}
uniform int uShadowPass;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec4 vExt;
out vec4 vSeed;
out vec4 vShadow;
out float vVis;
out vec3 vSauce;

// Platte verformen: Wölbung, Krause, Verdrillung (Fleisch, Blätter, Streifen)
vec3 slabShape(vec2 uv, vec4 sd, vec3 scl){
  float seed = sd.x * 97.0;
  vec3 h = hash3(seed);
  vec2 c = uv - 0.5;
  // Quadrat → unregelmäßig rundliche Form (Fleischlappen, Blatt)
  if (sd.w < 1.5){
    vec2 q2 = c * 2.0;
    q2 = vec2(q2.x * sqrt(1.0 - q2.y * q2.y * 0.5), q2.y * sqrt(1.0 - q2.x * q2.x * 0.5));
    float ang0 = atan(q2.y, q2.x);
    float rr = 1.0 + 0.13 * sin(ang0 * 3.0 + h.x * 6.28) + 0.06 * sin(ang0 * 5.0 + h.y * 6.28) + (sd.w > 0.5 ? 0.06 * sin(ang0 * 9.0 + h.z * 6.0) + 0.035 * sin(ang0 * 16.0 + h.x * 4.0) : 0.025 * sin(ang0 * 11.0 + h.z * 6.0));
    c = q2 * 0.5 * rr;
  }
  vec3 p = vec3(c.x * scl.x, c.y * scl.y, 0.0);
  // Krause am Rand (Fleisch, Salat)
  float edge = pow(clamp(max(abs(c.x), abs(c.y)) * 2.0, 0.0, 1.0), 2.0);
  float fr = mix(9.0, 17.0, h.x);
  float ruffle = sin(uv.x * fr + h.y * 6.28) * 0.6 + sin(uv.y * fr * 0.8 + h.z * 6.28) * 0.4;
  float amp = sd.w < 0.5 ? 0.03 : (sd.w < 1.5 ? 0.045 : 0.006);
  p.z += ruffle * amp * (0.35 + edge) * min(scl.x, scl.y) * 3.0;
  // Wölbung quer und längs
  float curl = mix(-1.4, 3.2, h.y) * (sd.w < 1.5 ? 1.0 : 0.25);
  float ang = c.x * curl;
  if (abs(curl) > 1e-3){
    float k = curl / scl.x;
    p.x = sin(ang) / k;
    p.z += (1.0 - cos(ang)) / k;
  }
  float curl2 = mix(-0.9, 1.2, h.z);
  float a2 = c.y * curl2;
  if (abs(curl2) > 1e-3){
    float k2 = curl2 / scl.y;
    float y0 = p.y;
    p.y = sin(a2) / k2;
    p.z += (1.0 - cos(a2)) / k2;
  }
  // Fleischstreifen: verdreht und leicht gefaltet
  if (sd.w < 0.5 && scl.y > scl.x * 1.6){
    float tw = (h.x - 0.5) * 2.6 * c.y;
    float cs = cos(tw), sn = sin(tw);
    p.xz = mat2(cs, sn, -sn, cs) * p.xz;
    p.z += sin(c.y * 4.7 + h.z * 6.28) * 0.035 * scl.y + abs(c.y) * (h.y - 0.4) * 0.12 * scl.y;
  }
  // Verdrillung (Streifen)
  if (sd.w > 1.5){
    float tw = (h.x - 0.5) * (sd.w > 3.5 ? 9.0 : 5.0) * c.y;
    float cs = cos(tw), sn = sin(tw);
    p.xz = mat2(cs, sn, -sn, cs) * p.xz;
    p.z += sin(c.y * 6.0 + h.y * 6.0) * 0.03 + (sd.w > 3.5 ? sin(c.y * 21.0 + h.z * 6.0) * 0.012 + c.x * c.x * 0.6 * scl.x : 0.0);
  }
  return p;
}

// Yufka rollen: flach (x, z) → gerollt
vec3 rollYufka(vec3 f, out vec3 n){
  float zc = uYufka.x;      // Kontaktpunkt (Rollenmitte über z)
  float W = uYufka.y;       // gewickelte Länge vor dem Kontakt (Phase Umschlagen)
  float r0 = uYufka.z;
  float slide = uYufka.w;
  float d = f.z - zc;       // Abstand vor dem Kontakt
  vec3 p = f;
  n = vec3(0.0, 1.0, 0.0);
  if (d > 0.0){
    float th = 0.02;
    float dw = min(d, W);
    float r = r0 + th * (dw / (6.2831 * r0));
    float a = dw / r;
    // leichte Unregelmäßigkeit erst, wenn der Teig sich hebt (nie unter die Platte)
    r += (0.012 * sin(f.x * 2.3 + 1.0) + 0.007 * sin(f.x * 5.7)) * clamp(a * 1.5, 0.0, 1.0);
    vec2 cyl = vec2(zc + r * sin(a), r0 - r * cos(a));
    vec2 nn = vec2(-sin(a), cos(a));
    if (d > W){
      vec2 t = vec2(cos(a), sin(a));
      cyl += t * (d - W);
    }
    p = vec3(f.x, cyl.y, cyl.x);
    n = vec3(0.0, nn.y, nn.x);
  }
  p.z += slide;
  return p;
}

void main(){
  vSeed = iSeed;
  vUv = aUv;
  vExt = aExt;
  vec3 pos = aPos;
  vec3 nor = aNor;

  if (uDeform == 1){
    // Platte: Normale aus Nachbarpunkten
    vec2 uv = aPos.xy;
    float e = 0.01;
    vec3 p0 = slabShape(uv, iSeed, iScl);
    vec3 pu = slabShape(uv + vec2(e, 0.0), iSeed, iScl) - slabShape(uv - vec2(e, 0.0), iSeed, iScl);
    vec3 pv = slabShape(uv + vec2(0.0, e), iSeed, iScl) - slabShape(uv - vec2(0.0, e), iSeed, iScl);
    vec3 n = normalize(cross(pu, pv));
    float side = aPos.z;
    float thick = iScl.z;
    if (aExt.z > 0.5){
      // Randstreifen: Normale in der Ebene nach außen
      nor = normalize(normalize(pu) * aExt.x + normalize(pv) * aExt.y);
    } else nor = n * side;
    pos = p0 + n * side * thick * 0.5;
    vUv = uv;
  } else if (uDeform == 2){
    vec3 n;
    // ein Ende einschlagen: Lappen links klappt über eine Linie parallel zur Rolle nach innen
    vec3 f = aPos;
    float xf = -0.86;
    float at = 3.08 * uTuck;
    float fy = 0.0;
    vec2 tn = vec2(0.0, 1.0);
    if (f.x < xf){
      float d = xf - f.x;
      // weicher Knick statt scharfer Kante
      float bend = smoothstep(0.0, 0.12, d);
      float a = at * bend;
      f.x = xf - d * cos(a);
      fy = d * sin(a) + 0.016 * sin(at * 0.5) * bend;
      tn = vec2(sin(a), cos(a));
    }
    pos = rollYufka(f, n);
    vec3 nf = normalize(vec3(tn.x, 0.0, 0.0) + n * tn.y);
    // Dicke: Ober- und Unterseite auseinander, Rand bleibt dazwischen; Lappen liegt obendrauf (innen)
    pos += n * fy + nf * aExt.y * 0.0085;
    pos.y += 0.012;
    nor = aExt.z > 0.5 ? normalize(n * 0.3 + vec3(aNor.x, 0.0, aNor.z) * (1.0 - uRollMix)) : nf * aExt.y;
    // leichte Wellen im flachen Teil
    float wav = (nz(aUv * 1.7).r - 0.5) * 0.03 * (1.0 - uRollMix);
    pos.y += wav * step(aPos.z - uYufka.x, 0.0);
  } else if (uDeform == 3){
    // Soße wächst entlang des Pfades
    float grow = uP * 1.08;
    float r = smoothstep(grow + 0.005, grow - 0.05, aExt.x);
    pos = aExt.yzw + (aPos - aExt.yzw) * r;
  } else if (uDeform == 4){
    float d = nz(aUv * vec2(2.0, 1.0) + iSeed.x).r;
    float d2 = nz(aUv * vec2(6.0, 3.0) + iSeed.x * 3.0).b;
    pos = aPos * (1.0 + (d - 0.5) * 0.16 + (d2 - 0.5) * 0.06);
  }

  if (uDeform == 5){
    // Tomate als Halbmond: hintere Hälfte auf die Schnittkante falten, Rand unregelmäßig
    if (aPos.z < 0.0){ pos.z = 0.0; if (aExt.x > 1.5) nor = vec3(0.0, 0.0, -1.0); }
    float wob = 1.0 + 0.06 * sin(atan(aPos.z, aPos.x) * 3.0 + iSeed.x * 20.0);
    pos.xz *= wob;
    pos.y *= 1.0 + 0.25 * (aPos.x * 0.5 + 0.5) * (hash1(iSeed.x * 7.0) - 0.5);
  }
  if (uDeform == 0 || uDeform == 4 || uDeform == 5){ pos *= iScl; nor = normalize(nor / iScl); }
  // Instanz: Erscheinen (Fallen mit Aufprall) oder Entfernen (Schrumpfen)
  float delay = iSeed.y;
  float local = clamp((uP * (1.0 + uSpread) - delay * uSpread), 0.0, 1.0);
  vec3 off = vec3(0.0);
  float scl = 1.0;
  vec4 q = iRot;
  if (uDeform == 3){ local = 1.0; }
  if (uDir > 0.0){
    float fall = clamp(local / 0.72, 0.0, 1.0);
    float b = clamp((local - 0.72) / 0.28, 0.0, 1.0);
    float ef = 1.0 - pow(1.0 - fall, 3.0);
    off.y = uFall * (1.0 - ef) + uFall * 0.02 * sin(b * 3.14159) * (1.0 - b);
    vec3 hs = hash3(iSeed.x * 13.0) - 0.5;
    off.xz = hs.xz * uFall * 0.2 * (1.0 - ef);
    float spin = (1.0 - smoothstep(0.0, 0.72, local)) * 0.5;
    vec3 ax = normalize(hs + vec3(0.001, 0.3, 0.0));
    vec4 sq = vec4(ax * sin(spin * 0.5), cos(spin * 0.5));
    q = vec4(sq.w * q.xyz + q.w * sq.xyz + cross(sq.xyz, q.xyz), sq.w * q.w - dot(sq.xyz, q.xyz));
    // Aufprall: kurz platt drücken
    float imp = sin(b * 3.14159) * (1.0 - b) * 0.03;
    pos.y *= 1.0 - imp;
    scl = local > 0.0 ? mix(0.9, 1.0, smoothstep(0.0, 0.6, local)) : 0.0;
  } else {
    off.y = (1.0 - local) * 0.35;
    scl = smoothstep(0.0, 1.0, local);
  }
  vVis = local;

  vec3 w = qrot(q, pos * scl) + iPos + off;
  vec3 wn = qrot(q, nor);
  vSauce = (uSauceM * vec4(w, 1.0)).xyz;
  // Andrücken beim Fertigstellen (Döner)
  w.y *= 1.0 - uSquash * smoothstep(0.2, 1.6, w.y) * 0.08;
  // Füllung rollt mit (Dürüm)
  if (uRollMix > 0.0){
    vec3 wr = (uRoll * vec4(w, 1.0)).xyz;
    vec3 nr = mat3(uRoll) * wn;
    w = mix(w, wr, uRollMix);
    wn = normalize(mix(wn, nr, uRollMix));
  }
  w = (uFinal * vec4(w, 1.0)).xyz;
  wn = mat3(uFinal) * wn;
  vWorld = w;
  vNormal = wn;
  vShadow = uLightVP * vec4(w + wn * 0.01, 1.0);
  gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const MAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${COMMON}
uniform int uMat;
uniform sampler2DShadow uShadow;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uRimDir;
uniform vec3 uRimCol;
uniform vec3 uTint;      // Soßenfarbe (sRGB)
uniform vec3 uSpeck;     // Kräuter / Chili
uniform float uSpeckAmt;
uniform float uGrill;    // Grillstreifen (Dürüm)
uniform float uToast;    // Bräunung beim Fertigstellen
uniform float uExposure;
uniform float uFade;
// Texturen aus den GLB-Assets
uniform int uUseMap;
uniform sampler2D uMapA;   // Albedo (sRGB-Textur, liefert linear)
uniform sampler2D uMapN;   // Normalen
uniform sampler2D uMapO;   // R Verdeckung, G Rauheit
uniform sampler2D uMapE;   // Emission
uniform vec2 uMapScale;
uniform vec3 uTintMul;
uniform float uRoughMul;
uniform float uMetal;
uniform float uSssAmt;
uniform float uEmit;
uniform float uSeedOff;
uniform vec4 uExtScale;
uniform vec4 uExtOff;
uniform vec4 uContact;     // weicher Kontaktschatten auf dem Brett: Mitte xz, Radien xz
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec4 vExt;
in vec4 vSeed;
in vec4 vShadow;
in float vVis;
in vec3 vSauce;
out vec4 outColor;
// Soßen als Spuren auf den Zutaten
uniform vec4 uSauceP;      // Fortschritt je Soße (0 = keine)
uniform vec3 uSauceC[4];   // Farbe (sRGB)
uniform vec3 uSauceSp[4];  // Kräuter / Chili
uniform vec4 uSauceArea;   // Linie: Mitte v, Ausschlag, Frequenz, Breite
uniform vec2 uSauceU;      // Bereich entlang u

vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float sat(float x){ return clamp(x, 0.0, 1.0); }

// Worley-Zellen (aus Rauschtextur Kanal a)
float cells(vec2 p){ return nz(p).a; }

float fbm2(vec2 p){ return nz(p).r * 0.65 + nz(p * 3.7).g * 0.35; }

// Bump über Bildschirm-Ableitungen
vec3 bump(vec3 N, vec3 P, float h, float s){
  vec3 dpx = dFdx(P), dpy = dFdy(P);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  if (abs(det) < 1e-8) return N;
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - g * s);
}

// Normal-Map ohne Tangenten: Kotangenten-Rahmen aus Bildschirm-Ableitungen
vec3 nmap(vec3 N, vec3 P, vec2 uv, vec3 t, float strength){
  vec3 dp1 = dFdx(P), dp2 = dFdy(P);
  vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1);
  vec3 T = dp2p * du1.x + dp1p * du2.x;
  vec3 B = dp2p * du1.y + dp1p * du2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  vec3 n = t * 2.0 - 1.0;
  n.xy *= strength;
  return normalize(mat3(T * im, -B * im, N) * n);
}

float D_GGX(float NoH, float a){ float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
float G_S(float NoV, float NoL, float a){ float k = (a + 1.0) * (a + 1.0) / 8.0; return NoV / (NoV * (1.0 - k) + k) * NoL / (NoL * (1.0 - k) + k); }

float shadow(){
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float s = 0.0;
  vec2 t = vec2(1.0 / 1536.0);
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) s += texture(uShadow, vec3(p.xy + vec2(i, j) * t * 1.8, p.z - 0.0018));
  return s / 25.0;
}

// Studio-Umgebung für Spiegelungen: Softbox oben links, Feuer hinten rechts
vec3 env(vec3 R, float rough){
  float sharp = mix(80.0, 4.0, rough);
  float g = (1.0 - rough) * (1.0 - rough);
  vec3 c = vec3(0.006, 0.005, 0.0045);
  c += uKeyCol * 0.12 * pow(sat(dot(R, uKeyDir)), sharp) * (sharp * 0.06 + 0.2) * g;
  c += uRimCol * 0.1 * pow(sat(dot(R, uRimDir)), sharp * 0.7) * (sharp * 0.04 + 0.2) * g;
  c += vec3(0.02, 0.015, 0.011) * sat(R.y * 0.5 + 0.5);
  return c;
}

struct S { vec3 alb; float rough; float f0; float sss; vec3 sssCol; float ao; vec3 N; vec3 emit; float metal; };

void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vWorld);
  vec3 P = vWorld;
  S m;
  m.rough = 0.6; m.f0 = 0.04; m.sss = 0.0; m.sssCol = vec3(0.0); m.ao = 1.0; m.emit = vec3(0.0); m.metal = 0.0;
  float seed = vSeed.x;
  vec4 ext = vExt * uExtScale + uExtOff;
  vec2 tuv = vUv * uMapScale;
  vec3 hs = hash3(seed * 31.0);

  if (uMat == 1){
    // ---------- Fladenbrot ----------
    float crust = ext.x;
    vec2 q = vUv * 0.42;
    float n1 = fbm2(q * 1.3);
    float n2 = nz(q * 5.0).b;
    float bumpH = ext.y * 20.0 + n1 * 0.6;
    // Bräunung: erhabene Stellen dunkler, dazu Flecken
    float brown = sat(0.42 + ext.y * 14.0 + (n1 - 0.5) * 1.4 + (nz(q * 2.6 + 0.4).g - 0.5) * 0.7 + uToast * 0.25);
    float charSpot = smoothstep(0.72, 0.9, nz(q * 2.3 + 0.37).r + n2 * 0.25) * sat(ext.y * 30.0 + 0.6) * 0.6;
    vec3 cLight = vec3(0.86, 0.68, 0.45);
    vec3 cGold = vec3(0.76, 0.5, 0.25);
    vec3 cDeep = vec3(0.52, 0.29, 0.12);
    vec3 crustC = mix(cLight, cGold, smoothstep(0.1, 0.55, brown));
    crustC = mix(crustC, cDeep, smoothstep(0.55, 0.95, brown));
    crustC = mix(crustC, vec3(0.17, 0.09, 0.045), charSpot * 0.85);
    // Mehlstaub
    crustC = mix(crustC, vec3(0.95, 0.9, 0.82), smoothstep(0.62, 0.9, nz(q * 0.8 + 0.6).g) * 0.45 * (1.0 - charSpot));
    crustC = mix(crustC, vec3(0.96, 0.93, 0.86), smoothstep(0.8, 0.95, nz(q * 9.0).b) * 0.3);
    vec4 orm = vec4(1.0, 0.6, 0.0, 1.0);
    if (uUseMap == 1){
      // Kruste vom Foto, an erhabenen Stellen etwas dunkler, beim Fertigstellen nachgebräunt
      // Foto nur als Feinstruktur (Helligkeit), Farbe bleibt die gebackene Kruste
      vec3 ph = pow(texture(uMapA, tuv).rgb, vec3(1.0 / 2.2));
      float pl = dot(ph, vec3(0.3, 0.59, 0.11));
      float pm = dot(pow(textureLod(uMapA, tuv, 5.0).rgb, vec3(1.0 / 2.2)), vec3(0.3, 0.59, 0.11));
      orm = texture(uMapO, tuv);
      crustC *= clamp(1.0 + (pl - pm) * 0.6, 0.8, 1.15) * mix(1.0, 0.88, uToast);
    }
    // Sesam und Schwarzkümmel oben
    float top = sat(N.y * 2.0 - 0.2);
    vec2 sq = vUv * 3.5;
    vec2 id = floor(sq); vec2 f = fract(sq) - 0.5;
    float hh = hash1(dot(id, vec2(12.9898, 78.233)));
    vec2 jit = (vec2(hash1(hh * 91.0), hash1(hh * 37.0)) - 0.5) * 0.5;
    float ang = hh * 6.28; mat2 rm = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
    vec2 e = rm * (f - jit);
    float seedShape = 1.0 - smoothstep(0.7, 1.0, length(e * vec2(1.0 / 0.16, 1.0 / 0.075)));
    float isSeed = step(0.84, hh) * top * crust * step(0.5, ext.w) * step(ext.w, 1.5);
    vec3 seedC = hh > 0.78 ? vec3(0.05, 0.04, 0.035) : vec3(0.94, 0.86, 0.66);
    crustC = mix(crustC, seedC, seedShape * isSeed);
    // Krume: hell, Poren
    float airy = step(1.5, ext.w);
    vec2 wv = vUv + (vec2(nz(vUv * 0.7).r, nz(vUv * 0.7 + 0.5).g) - 0.5) * 0.25;
    float pore = min(cells(wv * mix(2.2, 1.5, airy) + 0.1), cells(wv * mix(4.3, 3.0, airy) + 0.37) * 1.3);
    vec3 crumbC = mix(vec3(0.88, 0.76, 0.58), vec3(0.82, 0.67, 0.47), smoothstep(0.5, 0.85, nz(vUv * 0.5 + 0.2).r));
    crumbC *= mix(mix(0.5, 0.58, airy), 1.0, smoothstep(0.02, mix(0.3, 0.36, airy), pore)) * mix(0.93, 1.04, nz(vUv * 4.0).b);
    // zur Kruste hin getoastet
    crumbC = mix(crumbC, vec3(0.78, 0.55, 0.32), sat(crust * 2.2) * 0.6);
    m.alb = lin(mix(crumbC, crustC, smoothstep(0.45, 0.8, crust)));
    m.rough = mix(0.9, 0.62 - charSpot * 0.1, crust);
    m.ao = mix(ext.z, orm.r, crust);
    m.sss = 0.2; m.sssCol = lin(vec3(0.9, 0.6, 0.3)) * 0.3;
    float h = mix(1.0 - pore * 1.2, bumpH + seedShape * isSeed * 0.8, crust) + n2 * 0.2;
    if (uUseMap == 1){
      m.rough = mix(0.88, orm.g, crust);
      N = bump(N, P, mix(1.0 - pore * 1.2, ext.y * 12.0 + seedShape * isSeed * 0.8, crust), mix(0.007, 0.012, crust));
      if (crust > 0.5) N = nmap(N, P, tuv, texture(uMapN, tuv).xyz, 1.2);
    } else N = bump(N, P, mix(nz(vUv * 1.2).r * 0.6, h + n1 * 0.8, crust), mix(0.004, 0.02, crust));
  } else if (uMat == 2 || uMat == 3 || uMat == 15){
    // ---------- Fleisch (Kalb/Rind, Hähnchen, Hackfleisch) ----------
    vec2 uv = vUv;
    float ed = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float rim = 1.0 - smoothstep(0.0, 0.2, ed + (nz(uv * 2.0 + seed).r - 0.5) * 0.16);
    float fib = nz(vec2(uv.x * 4.0, uv.y * 0.6) + seed * 0.37).b;
    float fib2 = nz(vec2(uv.x * 9.0, uv.y * 1.2) + seed).g;
    float grain = nz(uv * 3.5 + seed * 1.3).b;
    float blot = nz(uv * 0.9 + seed * 0.7).r;
    float sear = sat(rim * 0.75 + smoothstep(0.5, 0.85, blot) * 0.7 + (hs.x - 0.5) * 0.5);
    vec3 inner, seared, charc;
    if (uMat == 3){
      inner = vec3(0.88, 0.6, 0.36); seared = vec3(0.82, 0.42, 0.16); charc = vec3(0.42, 0.17, 0.06);
      inner = mix(inner, vec3(0.86, 0.46, 0.2), smoothstep(0.35, 0.8, blot) * 0.7); // Marinade
    } else if (uMat == 15){
      inner = vec3(0.7, 0.44, 0.28); seared = vec3(0.6, 0.3, 0.13); charc = vec3(0.28, 0.12, 0.05);
    } else {
      inner = vec3(0.76, 0.47, 0.29); seared = vec3(0.64, 0.32, 0.13); charc = vec3(0.3, 0.13, 0.05);
    }
    float fibers = uMat == 15 ? grain : fib * 0.7 + fib2 * 0.3;
    vec3 c = mix(inner, seared, sat(sear * 1.1));
    c = mix(c, charc, smoothstep(0.6, 1.0, sear + fibers * 0.25) * 0.9);
    c *= mix(0.82, 1.08, fibers);
    c *= mix(0.88, 1.06, hs.y);
    // Gewürz (Paprika) Pünktchen
    float sp = smoothstep(0.88, 0.95, nz(uv * 7.0 + seed * 2.0).b);
    c = mix(c, vec3(0.55, 0.12, 0.05), sp * 0.5);
    // Randstreifen dunkler
    if (vExt.z > 0.5) c = mix(c, seared, 0.6);
    m.alb = lin(c);
    // Fett glänzt
    float juice = smoothstep(0.45, 0.75, nz(uv * 2.2 + seed * 0.4).g);
    m.rough = mix(0.42, 0.16, juice) - rim * 0.06;
    m.f0 = 0.035;
    m.sss = 0.35; m.sssCol = lin(vec3(0.8, 0.3, 0.12)) * 0.5;
    m.ao = vSeed.z;
    N = bump(N, P, fibers * 1.3 + grain * 0.6 + rim * 0.5, 0.012);
  } else if (uMat == 4){
    // ---------- Eisbergsalat / Blattsalat ----------
    vec2 uv = vUv;
    float mid = abs(uv.x - 0.5);
    float rib = 1.0 - smoothstep(0.0, 0.06, mid);
    float veins = 1.0 - smoothstep(0.0, 0.05, abs(fract((uv.y - mid * 1.3) * 7.0 + hs.x) - 0.5));
    veins *= smoothstep(0.03, 0.12, mid);
    float edge = smoothstep(0.15, 0.5, mid) * (0.6 + 0.4 * uv.y);
    vec3 pale = vec3(0.70, 0.80, 0.42);
    vec3 green = mix(vec3(0.22, 0.46, 0.08), vec3(0.34, 0.58, 0.12), hs.y);
    vec3 c = mix(pale, green, sat(edge + (nz(uv * 2.0 + seed).r - 0.5) * 0.4));
    c = mix(c, pale * 1.05, rib * 0.9 + veins * 0.35);
    m.alb = lin(c);
    m.rough = 0.38; m.f0 = 0.035;
    m.sss = 0.45; m.sssCol = lin(vec3(0.45, 0.7, 0.12)) * 0.45;
    // Falten und Blattmitte liegen tiefer im Schatten
    m.ao = vSeed.z * mix(0.55, 1.0, smoothstep(0.0, 0.45, mid + abs(uv.y - 0.5) * 0.4));
    N = bump(N, P, veins * 0.6 + rib + nz(uv * 5.0 + seed).b * 0.4, 0.01);
  } else if (uMat == 5){
    // ---------- Tomatenscheibe ----------
    float part = vExt.x;
    vec3 c; float wet = 0.18;
    if (part < 1.5){
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float a = atan(p.y, p.x) + seed * 6.28;
      float lobes = 3.0 + floor(hs.x * 2.0);
      float sector = abs(fract(a / 6.2831 * lobes) - 0.5) * 2.0; // 0 an Trennwand
      float wall = smoothstep(0.1, 0.18, sector);
      float loc = (1.0 - smoothstep(0.62, 0.7, r)) * smoothstep(0.22, 0.3, r) * wall;
      vec3 flesh = vec3(0.74, 0.13, 0.07);
      vec3 jelly = vec3(0.9, 0.48, 0.2);
      c = flesh;
      c = mix(c, vec3(0.92, 0.36, 0.28), 1.0 - smoothstep(0.12, 0.28, r)); // Mitte heller
      c = mix(c, jelly, loc * 0.85);
      // Kerne
      vec2 sp = vec2(a * 2.2, r * 9.0);
      float seedDot = 1.0 - smoothstep(0.25, 0.45, length(fract(sp) - 0.5));
      c = mix(c, vec3(0.96, 0.82, 0.45), seedDot * loc * step(0.5, hash1(floor(sp.x) * 7.1 + floor(sp.y))));
      c = mix(c, vec3(0.6, 0.04, 0.03), smoothstep(0.9, 0.97, r)); // Haut
      m.sss = 0.7; m.sssCol = lin(vec3(0.9, 0.2, 0.08)) * 0.7;
      wet = mix(0.24, 0.3, loc);
      N = bump(N, P, loc * 0.8 + seedDot * loc * 0.4, 0.008);
    } else {
      c = vec3(0.68, 0.06, 0.03);
      wet = 0.22; m.sss = 0.6; m.sssCol = lin(vec3(0.9, 0.15, 0.05));
    }
    m.alb = lin(c); m.rough = wet; m.f0 = 0.04; m.ao = vSeed.z;
  } else if (uMat == 6){
    // ---------- Rote Zwiebel ----------
    if (vSeed.w > 0.5 && fract(vUv.x + seed * 3.0) > 0.55) discard;
    float outer = smoothstep(-0.2, 0.6, vExt.x);
    vec3 c = mix(vec3(0.9, 0.84, 0.86), vec3(0.46, 0.15, 0.32), outer * 0.95);
    c = mix(c, vec3(0.78, 0.6, 0.72), smoothstep(0.3, 0.0, abs(vExt.x - 0.2)) * 0.4);
    m.alb = lin(c) * 0.9; m.rough = 0.28; m.sss = 0.5; m.sssCol = lin(vec3(0.85, 0.65, 0.8)) * 0.6; m.ao = vSeed.z;
  } else if (uMat == 7){
    // ---------- Rotkraut / Weißkraut ----------
    float kind = vSeed.w; // 2 Rotkraut, 3 Weißkraut, 4 Eisbergsalat
    float streak = nz(vec2(vUv.x * 2.0, vUv.y * 0.3) + seed).b;
    float vein = smoothstep(0.75, 0.95, nz(vec2(vUv.x * 0.8, vUv.y * 0.15) + seed * 2.0).g);
    vec3 c;
    if (kind > 3.5){
      // Eisberg: hell, zur Blattkante grüner, feine weiße Adern
      float edge = smoothstep(0.2, 0.9, hs.y + (vUv.x - 0.5) * 0.6);
      c = mix(vec3(0.72, 0.8, 0.52), vec3(0.42, 0.62, 0.2), edge * 0.85);
      c = mix(c, vec3(0.92, 0.94, 0.82), vein * 0.5);
      m.sssCol = lin(vec3(0.6, 0.8, 0.3)) * 0.45;
    } else if (kind > 2.5){
      c = mix(vec3(0.86, 0.88, 0.70), vec3(0.72, 0.80, 0.48), streak);
      m.sssCol = lin(vec3(0.8, 0.9, 0.5)) * 0.4;
    } else {
      c = mix(vec3(0.3, 0.07, 0.2), vec3(0.42, 0.12, 0.3), streak);
      c = mix(c, vec3(0.82, 0.72, 0.8), vein * 0.6);
      m.sssCol = lin(vec3(0.6, 0.2, 0.45)) * 0.35;
    }
    m.alb = lin(c); m.rough = kind < 2.5 ? 0.22 : 0.3; m.sss = 0.45; m.ao = vSeed.z;
    N = bump(N, P, vein + streak * 0.4, 0.006);
  } else if (uMat == 8){
    // ---------- Edamer, gerieben ----------
    m.alb = lin(vec3(0.97, 0.82, 0.42) * mix(0.9, 1.05, nz(vUv + seed).b));
    m.rough = 0.42; m.sss = 0.7; m.sssCol = lin(vec3(1.0, 0.8, 0.35)); m.ao = vSeed.z;
  } else if (uMat == 9){
    // ---------- Peperoni ----------
    float stripe = nz(vec2(vUv.x * 0.3, vUv.y * 3.0) + seed).g;
    m.alb = lin(mix(vec3(0.70, 0.68, 0.20), vec3(0.58, 0.62, 0.16), stripe));
    m.rough = 0.16; m.sss = 0.8; m.sssCol = lin(vec3(0.8, 0.8, 0.2)); m.ao = vSeed.z;
  } else if (uMat == 10){
    // ---------- Falafel ----------
    float g1 = nz(vUv * vec2(6.0, 3.0) + seed).b;
    float g2 = cells(vUv * vec2(4.0, 2.0) + seed);
    vec3 c = mix(vec3(0.42, 0.25, 0.10), vec3(0.62, 0.42, 0.18), g1);
    c = mix(c, vec3(0.20, 0.11, 0.05), smoothstep(0.25, 0.05, g2) * 0.7);
    c = mix(c, vec3(0.36, 0.42, 0.16), smoothstep(0.8, 0.95, nz(vUv * 9.0 + seed).g) * 0.4);
    m.alb = lin(c); m.rough = 0.75; m.ao = vSeed.z;
    N = bump(N, P, g1 + (1.0 - g2), 0.02);
    if (uUseMap == 1){
      vec2 fu = vUv * vec2(2.0, 1.0) + hs.xy;
      m.alb = texture(uMapA, fu).rgb * 1.15;
      N = nmap(N, P, fu, texture(uMapN, fu).xyz, 1.4);
      m.rough = texture(uMapO, fu).g;
    }
  } else if (uMat == 11){
    // ---------- Soße ----------
    vec3 c = uTint;
    float sp = smoothstep(0.8, 0.9, nz(vUv * vec2(9.0, 1.0) + seed).b) * uSpeckAmt;
    c = mix(c, uSpeck, sp);
    m.alb = lin(c); m.rough = 0.26; m.f0 = 0.04; m.sss = 0.7; m.sssCol = lin(uTint) * 0.4;
    N = bump(N, P, nz(vUv * vec2(12.0, 1.5)).g * 0.5 + sp * 0.5, 0.006);
  } else if (uMat == 12){
    // ---------- Yufka ----------
    vec2 q = vUv * 3.0;
    float sp1 = smoothstep(0.58, 0.82, nz(q * 0.9 + 0.13).r + nz(q * 2.7).b * 0.3);
    float ring = smoothstep(0.08, 0.0, abs(cells(q * 1.3) - 0.22)) * 0.6;
    float bubble = smoothstep(0.12, 0.02, cells(q * 2.1 + 0.4));
    // Lavash: hell, weich, vereinzelte braune Backstellen (laufen mit dem Teig, weil sie an den Teig-Koordinaten hängen)
    vec3 c = vec3(0.82, 0.72, 0.55);
    if (uUseMap == 1){ vec3 ph = pow(texture(uMapA, vUv * uMapScale).rgb, vec3(1.0 / 2.2)); float pl = dot(ph, vec3(0.3, 0.59, 0.11)); c *= clamp(0.82 + pl * 0.3, 0.85, 1.08); }
    float spot = smoothstep(0.5, 0.7, nz(q * 1.5 + 0.13).r * 0.7 + nz(q * 4.1).b * 0.45) * smoothstep(0.3, 0.62, nz(q * 0.33 + 0.21).g);
    float fleck = smoothstep(0.86, 0.95, nz(q * 2.3 + 0.7).g) * 0.8;
    c = mix(c, vec3(0.78, 0.6, 0.38), sat(spot * 0.8 + uToast * 0.2));
    c = mix(c, vec3(0.5, 0.31, 0.15), smoothstep(0.55, 1.0, spot + bubble * 0.3) * 0.7);
    c = mix(c, vec3(0.36, 0.2, 0.09), fleck * smoothstep(0.3, 0.7, nz(q * 0.4 + 0.55).r));
    if (vExt.y < 0.0) c = mix(c, vec3(0.86, 0.72, 0.50), 0.25);
    // Grillstreifen (Kontaktgrill), nur oben auf der Rolle
    float st = abs(fract((P.x * 0.7 + P.z * 0.7) * 2.6) - 0.5);
    float grill = 0.0;
    c = mix(c, vec3(0.22, 0.12, 0.05), grill * 0.85);
    m.alb = lin(c); m.rough = 0.72; m.sss = 0.35; m.sssCol = lin(vec3(0.9, 0.7, 0.4)) * 0.4;
    if (vExt.z > 0.5) m.alb *= 0.85; // Schnittkante
    N = bump(N, P, sp1 * 0.4 + bubble * 0.8 - grill * 0.5, 0.008);
    if (uUseMap == 1) N = nmap(N, P, vUv * uMapScale, texture(uMapN, vUv * uMapScale).xyz, 1.0);
  } else if (uMat == 16){
    // ---------- Textur-PBR (Fleisch, Spieß, Falafel, Papier) ----------
    vec2 uv = tuv + hs.xy * uSeedOff;
    vec3 a0 = texture(uMapA, uv).rgb;
    vec4 o = texture(uMapO, uv);
    // feine Zusatzstruktur gegen Unschärfe der Fotovorlage
    float fine = nz(vUv * 14.0 + seed).b;
    m.alb = a0 * uTintMul * mix(0.9, 1.06, fine) * mix(1.0, 0.82, 1.0 - ext.y);
    m.rough = clamp(o.g * uRoughMul + (fine - 0.5) * 0.08, 0.06, 1.0);
    m.ao = o.r * vSeed.z;
    m.sss = uSssAmt; m.sssCol = m.alb * 0.6;
    N = nmap(N, P, uv, texture(uMapN, uv).xyz, 1.0);
    N = bump(N, P, fine, 0.0025);
  } else if (uMat == 18){
    // ---------- Edelstahl / Kunststoff ----------
    float br = nz(vec2(vUv.x * 2.0, vUv.y * 60.0)).g;
    m.alb = uTintMul; m.metal = uMetal; m.rough = clamp(uRoughMul + (br - 0.5) * 0.12, 0.05, 1.0); m.f0 = 0.04;
  } else if (uMat == 20){
    // ---------- Alufolie: zerknittert, Facetten ----------
    vec2 fu = vUv * vec2(7.0, 9.0);
    float c1 = cells(fu * 0.11 + 0.3), c2 = cells(fu * 0.23);
    float cr = c1 * 0.7 + c2 * 0.5 + nz(fu * 0.05).r * 0.6;
    m.alb = uTintMul; m.metal = 1.0; m.rough = 0.22 + c2 * 0.18;
    N = bump(N, P, cr, 0.05);
  } else if (uMat == 21){
    // ---------- Pergamentpapier: weiß, matt, Knicke, scheint etwas durch ----------
    float cr = nz(vUv * 3.0).r * 0.6 + cells(vUv * 1.4) * 0.6 + vExt.x * 0.5;
    m.alb = lin(vec3(0.86, 0.855, 0.84) * mix(0.94, 1.0, nz(vUv * 7.0).b));
    m.rough = 0.62; m.f0 = 0.03; m.sss = 0.6; m.sssCol = lin(vec3(0.95, 0.9, 0.82)) * 0.5;
    m.ao = vExt.z;
    N = bump(N, P, cr, 0.012);
  } else if (uMat == 22){
    // ---------- Teller: weiß glasiertes Porzellan ----------
    m.alb = lin(vec3(0.74, 0.74, 0.73)); m.rough = 0.12; m.f0 = 0.05;
    float wave = nz(P.xz * 0.6).g;
    N = bump(N, P, wave, 0.004);
    vec2 cd = (P.xz - uContact.xy) / max(uContact.zw, vec2(0.01));
    m.ao *= 1.0 - 0.55 * exp(-dot(cd, cd) * 1.8) * sat(N.y);
  } else if (uMat == 23){
    // ---------- dunkle Steinplatte (Schiefer), leicht geölt ----------
    vec2 w = P.xz;
    float g1 = nz(w * 0.35 + 0.1).r, g2 = nz(w * 1.7).g, g3 = nz(w * 7.0).b;
    float layer = smoothstep(0.45, 0.6, nz(vec2(w.x * 0.08, w.y * 0.6) + 0.3).r);
    vec3 c = mix(vec3(0.085, 0.083, 0.08), vec3(0.13, 0.125, 0.118), g1 * 0.6 + g2 * 0.3 + g3 * 0.1);
    c = mix(c, vec3(0.17, 0.16, 0.15), layer * 0.3);
    float side = 1.0 - sat(abs(N.y) * 1.5);
    c *= mix(1.0, 0.75, side);
    m.alb = lin(c);
    m.rough = mix(0.36, 0.72, g2 * 0.7 + g3 * 0.3);
    m.f0 = 0.035;
    N = bump(N, P, g2 * 0.6 + g3 * 0.4 + layer * 0.3, 0.004);
    vec2 cd = (P.xz - uContact.xy) / max(uContact.zw, vec2(0.01));
    m.ao *= 1.0 - 0.65 * exp(-dot(cd, cd) * 2.2) * sat(N.y);
  } else if (uMat == 19){
    // ---------- Heizwand des Grills (leuchtet) ----------
    vec3 e = texture(uMapE, tuv).rgb;
    m.alb = vec3(0.01); m.rough = 0.7;
    m.emit = pow(e, vec3(2.4)) * uEmit * 1.6;
  } else if (uMat == 13){
    // ---------- Holzbrett (Eiche, geölt, mit Gebrauchsspuren) ----------
    vec2 w = vec2(P.x * 0.18, P.z * 0.9);
    float warp = nz(w * vec2(0.5, 0.25) + 0.2).r;
    float rings = sin((P.z * 7.0 + warp * 6.0 + nz(vec2(P.x * 0.05, P.z * 0.3)).g * 4.0) * 3.14159) * 0.5 + 0.5;
    float fine = nz(vec2(P.x * 0.6, P.z * 9.0)).g;
    float knot = smoothstep(0.62, 0.8, nz(P.xz * 0.22 + 0.3).r);
    vec3 c = mix(vec3(0.25, 0.17, 0.11), vec3(0.18, 0.115, 0.075), rings * 0.25 + fine * 0.45);
    c = mix(c, vec3(0.13, 0.075, 0.04), knot * 0.5);
    float scr = smoothstep(0.92, 1.0, nz(vec2(P.x * 0.5 + P.z * 0.2, P.z * 0.02) * vec2(1.0, 8.0)).g) * 0.6;
    c = mix(c, vec3(0.45, 0.31, 0.2), scr * 0.35);
    float side = 1.0 - sat(abs(N.y) * 1.5);
    c = mix(c, c * 0.7, side);
    float cr = smoothstep(0.9, 0.96, nz(P.xz * 0.9 + 0.5).g) * sat(N.y) * smoothstep(1.6, 0.6, length(P.xz));
    c = mix(c, vec3(0.6, 0.22, 0.08), cr * 0.5);
    m.alb = lin(c); m.rough = mix(0.62, 0.82, fine); m.f0 = 0.03;
    N = bump(N, P, rings * 0.1 + fine * 0.6 + cr * 0.6, 0.005);
    if (uUseMap == 1){
      vec2 wuv = vec2(P.x * 0.24, P.z * 0.5);
      m.alb = texture(uMapA, wuv).rgb * 1.25 * mix(vec3(1.0), lin(vec3(0.6, 0.22, 0.08)) * 3.0, cr * 0.5);
      vec4 wo = texture(uMapO, wuv);
      m.rough = wo.g * 0.95;
      N = nmap(N, P, wuv, texture(uMapN, wuv).xyz, 0.8);
      m.alb = mix(m.alb, m.alb * 0.7, side);
    }
    // weicher Kontaktschatten unter dem Essen
    vec2 cd = (P.xz - uContact.xy) / max(uContact.zw, vec2(0.01));
    m.ao *= 1.0 - 0.6 * exp(-dot(cd, cd) * 1.6) * sat(N.y);
  } else {
    // ---------- Boden (Schiefer) ----------
    float n = fbm2(P.xz * 0.06);
    vec3 c = mix(vec3(0.05, 0.045, 0.042), vec3(0.085, 0.075, 0.068), n);
    m.alb = lin(c); m.rough = 0.8;
  }

  // ---------- Soße haftet in ungleichmäßigen Spuren an den Zutaten (nicht am Brot) ----------
  bool food = uMat >= 2 && uMat <= 10 || uMat == 15;
  if (food && dot(uSauceP, vec4(1.0)) > 0.0){
    float best = 0.0; vec3 sc = vec3(1.0); vec3 sk = vec3(0.0); float ska = 0.0;
    float top = smoothstep(0.0, 0.5, normalize(vNormal).y * (gl_FrontFacing ? 1.0 : -1.0));
    for (int k = 0; k < 4; k++){
      float pk = uSauceP[k];
      if (pk <= 0.0) continue;
      float fk = float(k);
      float u = vSauce.x, v = vSauce.y;
      float un = (u - uSauceU.x) / (uSauceU.y - uSauceU.x);
      float line = uSauceArea.x + uSauceArea.y * sin(u * uSauceArea.z + fk * 2.3) + (nz(vec2(u * 0.35 + fk * 0.21, 0.37)).r - 0.5) * 0.12 + (fk - 1.0) * 0.06;
      float d = abs(v - line);
      float wid = uSauceArea.w * (0.45 + 1.0 * nz(vec2(u * 0.9 + fk, 0.61)).g);
      float gap = smoothstep(0.34, 0.44, nz(vec2(u * 0.55 + fk * 0.7, 0.83)).b);
      // Tropfen und kleine Kleckse neben der Spur
      float blob = smoothstep(0.62, 0.7, nz(vec2(u, v) * 1.8 + fk * 0.37).a * -1.0 + 1.0) * smoothstep(wid * 3.0, wid, d);
      float ms = max((1.0 - smoothstep(wid * 0.55, wid, d)) * gap, blob * 0.9);
      ms *= step(0.0, un) * (1.0 - step(1.0, un)) * smoothstep(un - 0.02, un, pk * 1.1 - 0.05);
      ms *= top;
      if (ms > best){ best = ms; sc = uSauceC[k]; sk = uSauceSp[k]; ska = k == 0 ? 1.0 : 0.6; }
    }
    if (best > 0.0){
      float sp = smoothstep(0.78, 0.9, nz(vSauce.xy * 9.0).b) * ska;
      vec3 c = mix(sc, sk, sp * 0.8);
      m.alb = mix(m.alb, lin(c), best);
      m.rough = mix(m.rough, 0.17, best);
      m.f0 = mix(m.f0, 0.045, best);
      m.sss = mix(m.sss, 0.6, best); m.sssCol = mix(m.sssCol, lin(c) * 0.4, best);
      N = bump(N, P, best * 1.2 + sp * 0.3, 0.012);
    }
  }

  // ---------- Licht ----------
  float NoV = max(dot(N, V), 1e-3);
  float sh = shadow();
  vec3 col = vec3(0.0);
  // Schlüssellicht (Softbox) mit Schatten, Feuer-Gegenlicht, kühles Fülllicht
  vec3 Ls[3]; vec3 Cs[3];
  Ls[0] = uKeyDir; Cs[0] = uKeyCol * sh;
  Ls[1] = uRimDir; Cs[1] = uRimCol;
  Ls[2] = normalize(vec3(0.8, 0.4, 0.9)); Cs[2] = vec3(0.09, 0.095, 0.11);
  float a = max(m.rough * m.rough, 0.02);
  for (int i = 0; i < 3; i++){
    vec3 L = Ls[i];
    float wrap = m.sss * 0.35;
    float NoL = sat((dot(N, L) + wrap) / (1.0 + wrap));
    vec3 H = normalize(L + V);
    float NoH = sat(dot(N, H));
    float VoH = sat(dot(V, H));
    vec3 F0 = mix(vec3(m.f0), m.alb, m.metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
    float nl = sat(dot(N, L));
    vec3 spec = D_GGX(NoH, a) * G_S(NoV, nl, a) * F / max(4.0 * NoV * nl, 1e-3);
    col += Cs[i] * (m.alb * NoL * (1.0 - F) * (1.0 - m.metal) + spec * nl);
    // Durchscheinen (Gegenlicht)
    float tr = pow(sat(dot(V, -L)), 3.0) * m.sss;
    col += Cs[i] * m.sssCol * tr * 0.55;
  }
  // Umgebung
  vec3 amb = mix(vec3(0.022, 0.018, 0.015), vec3(0.075, 0.068, 0.062), N.y * 0.5 + 0.5);
  col += m.alb * amb * m.ao * (1.0 - m.metal);
  vec3 F0e = mix(vec3(m.f0), m.alb, m.metal);
  vec3 Fe = F0e + (1.0 - F0e) * pow(1.0 - NoV, 5.0) * (1.0 - m.rough) * (1.0 - m.rough);
  col += env(reflect(-V, N), m.rough) * Fe * m.ao * (1.0 + m.metal * 6.0);
  col *= mix(1.0, m.ao, 0.6);
  // Stahl: helle Studiokanten, damit Metall als Metall lesbar bleibt
  col += m.metal * m.alb * (0.05 + 0.25 * pow(1.0 - NoV, 2.0)) * (0.6 + 0.4 * N.y) + m.metal * uRimCol * 0.08 * pow(sat(dot(reflect(-V, N), uRimDir)), 8.0);
  col += m.emit;

  // Dunst: Spieß und Grill im Hintergrund treten zurück
  float far = smoothstep(2.6, 6.0, length(P.xz - vec2(0.0, 0.2)));
  col = mix(col, vec3(0.03, 0.025, 0.021) + uRimCol * 0.012, far * 0.55);
  float alpha = 1.0;
  if (uMat == 14) alpha = 1.0 - smoothstep(2.2, 5.5, length(P.xz - vec2(0.0, -0.5)));

  // Tonwerte (ACES) und Gamma
  col *= uExposure;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(sat3(col), vec3(1.0 / 2.2));
  outColor = vec4(col * uFade, alpha);
}`.replace('sat3(col)', 'clamp(col, 0.0, 1.0)');

export const SHADOW_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main(){ o = vec4(1.0); }`;

/* ---------- Rauschtextur backen (kachelbar) ---------- */
export const NOISE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
vec2 h2(vec2 p, float per){ p = mod(p, per); return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float grad(vec2 p, float per){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h2(i, per) * 2.0 - 1.0, f);
  float b = dot(h2(i + vec2(1, 0), per) * 2.0 - 1.0, f - vec2(1, 0));
  float c = dot(h2(i + vec2(0, 1), per) * 2.0 - 1.0, f - vec2(0, 1));
  float d = dot(h2(i + vec2(1, 1), per) * 2.0 - 1.0, f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.7 + 0.5;
}
float fbm(vec2 p, float per){
  float s = 0.0, w = 0.5;
  for (int i = 0; i < 5; i++){ s += grad(p, per) * w; p *= 2.0; per *= 2.0; w *= 0.5; }
  return s / 0.97;
}
float worley(vec2 p, float per){
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 g = vec2(x, y);
    vec2 r = g + h2(i + g, per) - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
void main(){
  vec2 p = vUv;
  o = vec4(fbm(p * 4.0, 4.0), fbm(p * 8.0 + 17.0, 8.0), grad(p * 64.0, 64.0) * 0.6 + grad(p * 128.0, 128.0) * 0.4, worley(p * 16.0, 16.0));
}`;

/* ---------- Hintergrund: Glut, Flammen in Unschärfe, schwebende Funken ---------- */
export const BG_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uFirePos;   // Bildschirmposition des Feuers (0…1)
uniform float uFire;     // Flackern
uniform float uFade;
uniform float uIntro;
uniform sampler2D uNoise;
out vec4 o;
float n(vec2 p){ return texture(uNoise, p).r; }
void main(){
  vec2 uv = vUv;
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - uFirePos) * vec2(asp, 1.0);
  vec3 c = mix(vec3(0.02, 0.018, 0.016), vec3(0.05, 0.043, 0.038), uv.y);
  // weiches Glühen
  float d = length(p * vec2(0.9, 1.1));
  c += vec3(0.45, 0.12, 0.02) * exp(-d * 3.4) * 0.5 * uFire;
  c += vec3(0.9, 0.36, 0.07) * exp(-d * 9.0) * 0.25 * uFire;
  // Flammenzungen in Unschärfe
  vec2 fp = vec2(p.x * 2.2, p.y * 1.0 - uTime * 0.35);
  float f1 = texture(uNoise, fp * 0.45).r;
  float f2 = texture(uNoise, fp * 0.9 + vec2(0.3, -uTime * 0.11)).g;
  float body = 1.0 - smoothstep(0.0, 0.55, abs(p.x) + max(p.y + 0.1, 0.0) * 0.9);
  float flame = smoothstep(0.5, 0.78, (f1 * 0.65 + f2 * 0.45) * body * 1.5 - max(p.y, 0.0) * 0.5);
  flame *= smoothstep(-0.42, -0.2, p.y);
  c += mix(vec3(0.7, 0.14, 0.02), vec3(1.0, 0.62, 0.2), smoothstep(0.2, 0.9, flame) * (1.0 - smoothstep(-0.2, 0.3, p.y) * 0.5)) * flame * 0.75 * uFire;
  // Glutbett
  float bed = exp(-pow((p.y + 0.36) * 9.0, 2.0)) * smoothstep(0.7, 0.0, abs(p.x));
  c += vec3(0.75, 0.2, 0.03) * bed * (0.3 + 0.3 * texture(uNoise, vec2(p.x * 3.0 + uTime * 0.03, 0.5)).b);
  // Funken als Bokeh-Kreise, steigen auf
  vec3 sparks = vec3(0.0);
  for (int k = 0; k < 3; k++){
    float fk = float(k);
    vec2 g = vec2(uv.x * asp * (5.0 + fk * 3.0), uv.y * (5.0 + fk * 3.0) - uTime * (0.25 + fk * 0.12));
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 h = fract(sin(vec2(dot(id, vec2(12.9898, 78.233)), dot(id, vec2(39.3468, 11.135))) * 43758.5453));
    vec2 o2 = (h - 0.5) * 0.6 + vec2(sin(uTime * 0.6 + h.x * 6.0) * 0.12, 0.0);
    float r = mix(0.06, 0.16, h.y) / (1.0 + fk * 0.4);
    float disc = smoothstep(r, r * 0.55, length(f - o2));
    float live = step(0.82 - fk * 0.04, h.x);
    float near = exp(-length((uv - uFirePos) * vec2(asp * 0.6, 0.9)) * 2.2);
    sparks += vec3(1.0, 0.45, 0.12) * disc * live * near * (0.6 - fk * 0.15) * (0.6 + 0.4 * sin(uTime * 3.0 + h.y * 40.0));
  }
  c += sparks * uFire;
  // Rauchschleier
  float sm = texture(uNoise, vec2(uv.x * asp * 0.35 + uTime * 0.01, uv.y * 0.5 - uTime * 0.02)).r;
  c += vec3(0.05, 0.04, 0.035) * smoothstep(0.45, 0.8, sm) * 0.6;
  c *= mix(1.0, 0.0, 0.0) * uIntro;
  o = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)) * uFade, 1.0);
}`;

/* ---------- Nachbearbeitung ---------- */
export const BRIGHT_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 o;
void main(){
  vec3 c = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture(uTex, vUv + vec2(i, j) * uTexel * 1.5).rgb;
  c /= 9.0;
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  o = vec4(c * smoothstep(0.62, 1.0, l), 1.0);
}`;

export const BLUR_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.227;
  c += texture(uTex, vUv + uDir * 1.385).rgb * 0.316;
  c += texture(uTex, vUv - uDir * 1.385).rgb * 0.316;
  c += texture(uTex, vUv + uDir * 3.23).rgb * 0.07;
  c += texture(uTex, vUv - uDir * 3.23).rgb * 0.07;
  o = vec4(c, 1.0);
}`;

export const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uNoise;
uniform sampler2D uDepth;
uniform vec4 uDof;   // x: Fokusabstand, y: Blende (px), z: max. Radius (px), w: scharfer Bereich
uniform vec2 uClip;  // nah, fern
uniform int uDofTaps;
uniform vec2 uRes;
uniform float uTime;
uniform float uSteam;
uniform vec2 uSteamPos;
uniform float uBloomAmt;
uniform float uGrainAmt;
uniform vec2 uFirePos;
uniform vec2 uAo;   // x: Stärke, y: Radius in px bei Abstand 1
out vec4 o;
float linZ(float d){ float z = d * 2.0 - 1.0; return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
float coc(float d){ float z = linZ(d); return clamp(max(0.0, abs(z - uDof.x) - uDof.w) / z * uDof.y, 0.0, uDof.z); }
// Schärfentiefe wie bei einem lichtstarken Objektiv: Spirale, Proben zählen nur, wenn ihr eigener Unschärfekreis reicht
vec3 dof(vec2 uv){
  float c0 = coc(texture(uDepth, uv).r);
  vec3 acc = texture(uScene, uv).rgb;
  float ws = 1.0;
  if (c0 < 0.6) return acc;
  for (int i = 0; i < 32; i++){
    if (i >= uDofTaps) break;
    float fi = float(i);
    float r = sqrt((fi + 0.5) / float(uDofTaps)) * c0;
    float a = fi * 2.39996;
    vec2 off = vec2(cos(a), sin(a)) * r / uRes;
    float cs = coc(texture(uDepth, uv + off).r);
    float w = clamp(cs - r + 1.0, 0.0, 1.0);
    vec3 sc = texture(uScene, uv + off).rgb;
    // helle Stellen etwas stärker: rundes Bokeh
    w *= 1.0 + dot(sc, vec3(0.3, 0.59, 0.11)) * 1.5;
    acc += sc * w; ws += w;
  }
  return acc / ws;
}
// Kontaktschatten aus der Tiefe: dort, wo Brot, Fleisch und Gemüse sich berühren
float ssao(vec2 uv){
  float z0 = linZ(texture(uDepth, uv).r);
  if (z0 > uClip.y * 0.5) return 1.0;
  float rad = uAo.y / z0;
  float occ = 0.0;
  for (int i = 0; i < 16; i++){
    float fi = float(i);
    float r = (0.25 + 0.75 * fract(fi * 0.618 + 0.3)) * rad;
    float a = fi * 2.39996 + fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453) * 6.28;
    float zs = linZ(texture(uDepth, uv + vec2(cos(a), sin(a)) * r / uRes).r);
    float dz = z0 - zs;
    occ += smoothstep(0.004, 0.03, dz) * (1.0 - smoothstep(0.12, 0.3, dz));
  }
  return 1.0 - uAo.x * occ / 16.0;
}
void main(){
  vec2 uv = vUv;
  float asp = uRes.x / uRes.y;
  vec2 cc = uv - 0.5;
  vec3 c = dof(uv);
  if (uAo.x > 0.0) c *= mix(ssao(uv), 1.0, clamp(coc(texture(uDepth, uv).r) / 4.0, 0.0, 1.0));
  c += texture(uBloom, uv).rgb * uBloomAmt;
  // Dampf über dem Essen, Rauch nahe dem Feuer
  vec2 sp = (uv - uSteamPos) * vec2(asp, 1.0);
  float rise = uTime * 0.06;
  vec2 q = vec2(sp.x * 1.3, sp.y * 0.8 - rise);
  vec2 warp = vec2(texture(uNoise, q * 0.6 + 0.1).r, texture(uNoise, q * 0.6 + 0.6).g) - 0.5;
  float s1 = texture(uNoise, q * 0.9 + warp * 0.9).r;
  float s2 = texture(uNoise, q * 2.1 - warp * 0.5 + 0.3).g;
  float wisp = smoothstep(0.52, 0.86, s1 * 0.75 + s2 * 0.35);
  float mask = smoothstep(-0.05, 0.25, sp.y) * exp(-abs(sp.x) * 2.2) * exp(-max(sp.y, 0.0) * 1.6);
  float steam = wisp * mask * uSteam;
  vec3 steamCol = mix(vec3(0.55, 0.5, 0.46), vec3(0.95, 0.62, 0.38), smoothstep(0.2, 0.9, uv.x));
  c = mix(c, steamCol, steam * 0.35);
  // Vignette
  float v = smoothstep(1.15, 0.25, length(cc * vec2(asp * 0.75, 1.0)));
  c *= mix(0.55, 1.0, v);
  // Farbstimmung: warme Lichter, tiefe Schatten
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  // Film: weiche Lichter, angehobene Schatten, etwas weniger Sättigung als Echtzeitgrafik sonst hat
  c = mix(c, c * vec3(1.03, 0.99, 0.94), smoothstep(0.2, 0.9, l));
  c = mix(vec3(l), c, 0.88);
  c = c / (1.0 + max(c - 0.82, 0.0) * 1.2);
  c = c * 0.96 + vec3(0.016, 0.012, 0.01);
  // Korn
  float g = fract(sin(dot(uv * uRes + fract(uTime) * 137.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += g * uGrainAmt;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
