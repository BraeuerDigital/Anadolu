// Kleiner GLB-Lader (glTF 2.0, binär) für die Assets des Food Builders.
// Unterstützt: Meshes mit POSITION, NORMAL, TEXCOORD_0, COLOR_0, Indizes; ein PBR-Material je Datei
// (Albedo, Normal, Metall/Rauheit/Verdeckung, Emission) mit eingebetteten oder externen Bildern.
// Ersetzt man eine Datei durch einen Scan aus Blender (gleiche Mesh-Namen, ein Material), lädt die Szene ihn ohne Codeänderung.

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function loadGLB(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${url}: kein GLB`);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  let bin = null;
  const binStart = 20 + jsonLen;
  if (binStart < buf.byteLength) bin = new Uint8Array(buf, binStart + 8, dv.getUint32(binStart, true));

  const accessor = (i, asFloat = true) => {
    const a = json.accessors[i];
    const bv = json.bufferViews[a.bufferView];
    const T = COMP[a.componentType];
    const n = SIZE[a.type] * a.count;
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride;
    const comps = SIZE[a.type];
    let src;
    if (stride && stride !== comps * T.BYTES_PER_ELEMENT) {
      src = new T(n);
      for (let k = 0; k < a.count; k++) {
        const row = new T(bin.buffer, bin.byteOffset + off + k * stride, comps);
        src.set(row, k * comps);
      }
    } else {
      src = new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * T.BYTES_PER_ELEMENT));
    }
    if (!asFloat || T === Float32Array) return src;
    const out = new Float32Array(n);
    const div = a.normalized ? NORM[a.componentType] || 1 : 1;
    for (let k = 0; k < n; k++) out[k] = src[k] / div;
    return out;
  };

  const meshes = new Map();
  for (const m of json.meshes || []) {
    const pr = m.primitives[0];
    const at = pr.attributes;
    const attrs = { aPos: accessor(at.POSITION) };
    if (at.NORMAL != null) attrs.aNor = accessor(at.NORMAL);
    if (at.TEXCOORD_0 != null) attrs.aUv = accessor(at.TEXCOORD_0);
    if (at.COLOR_0 != null) {
      const c = accessor(at.COLOR_0);
      const comps = SIZE[json.accessors[at.COLOR_0].type];
      if (comps === 4) attrs.aExt = c;
      else { attrs.aExt = new Float32Array((c.length / 3) * 4); for (let k = 0; k < c.length / 3; k++) attrs.aExt.set([c[k * 3], c[k * 3 + 1], c[k * 3 + 2], 1], k * 4); }
    }
    let index = accessor(pr.indices, false);
    if (index instanceof Uint8Array) index = Uint16Array.from(index);
    meshes.set(m.name, { attrs, index });
  }

  // Material und Bildquellen
  const mat = (json.materials || [])[0] || {};
  const pbr = mat.pbrMetallicRoughness || {};
  const imageUrl = (texIndex) => {
    if (texIndex == null) return null;
    const img = json.images[json.textures[texIndex].source];
    if (img.uri) return { url: new URL(img.uri, new URL(url, location.href)).href };
    const bv = json.bufferViews[img.bufferView];
    return { blob: new Blob([bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: img.mimeType }) };
  };
  const material = {
    name: mat.name,
    color: pbr.baseColorFactor || [1, 1, 1, 1],
    rough: pbr.roughnessFactor ?? 1,
    metal: pbr.metallicFactor ?? 0,
    doubleSided: !!mat.doubleSided,
    maps: {
      albedo: imageUrl(pbr.baseColorTexture?.index),
      normal: imageUrl(mat.normalTexture?.index),
      orm: imageUrl(pbr.metallicRoughnessTexture?.index),
      emissive: imageUrl(mat.emissiveTexture?.index),
    },
  };
  return { meshes, material };
}

const texCache = new Map();
/** Bild laden und als WebGL-Textur mit Mipmaps anlegen (kachelnd) */
export function loadTexture(gl, src, { srgb = false, signal } = {}) {
  const key = (src.url || '') + (srgb ? ':s' : '');
  if (src.url && texCache.has(key)) return texCache.get(key);
  const p = (async () => {
    const blob = src.blob || await (await fetch(src.url, { signal })).blob();
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    bmp.close?.();
    return t;
  })();
  if (src.url) texCache.set(key, p);
  return p;
}
