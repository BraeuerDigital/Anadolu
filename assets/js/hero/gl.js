// Dünne Schicht über WebGL2: Shader, Geometrie (mit Instanzen), Framebuffer.

export function createContext(canvas) {
  const opts = { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
  const gl = canvas.getContext('webgl2', opts);
  if (!gl) return null;
  return gl;
}

function compile(gl, type, src, name) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    const lines = src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
    console.error(`[anadolu] Shader ${name}:\n${log}\n${lines}`);
    throw new Error(`Shader ${name}: ${log}`);
  }
  return sh;
}

export class Program {
  constructor(gl, vs, fs, name = 'prog') {
    this.gl = gl;
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, name + '.vs'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, name + '.fs'));
    // feste Attribut-Plätze, damit alle Geometrien mit allen Programmen laufen
    ['aPos', 'aNor', 'aUv', 'aExt', 'iPos', 'iRot', 'iScl', 'iSeed'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Link ${name}: ${gl.getProgramInfoLog(p)}`);
    this.p = p;
    this.u = new Map();
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      this.u.set(info.name.replace(/\[0\]$/, ''), { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size });
    }
    this.units = 0;
  }
  use() { this.gl.useProgram(this.p); this.units = 0; return this; }
  set(name, v) {
    const u = this.u.get(name);
    if (!u) return this;
    const gl = this.gl;
    switch (u.type) {
      case gl.FLOAT: if (u.size > 1) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
      default: break;
    }
    return this;
  }
  /** Textur auf festen Platz legen (für wechselnde Material-Texturen) */
  texAt(name, texture, unit) {
    const u = this.u.get(name);
    if (!u) return this;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(u.loc, unit);
    return this;
  }
  tex(name, texture, target) {
    const u = this.u.get(name);
    if (!u) return this;
    const gl = this.gl;
    const unit = this.units++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target || gl.TEXTURE_2D, texture);
    gl.uniform1i(u.loc, unit);
    return this;
  }
}

/**
 * Geometrie. attrs: { aPos: Float32Array (3), aNor (3), aUv (2), aExt (4) }, index: Uint16/32Array
 * Instanzen: setInstances({ iPos (3), iRot (4), iScl (3), iSeed (4) }, count)
 */
export class Mesh {
  constructor(gl, attrs, index) {
    this.gl = gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const sizes = { aPos: 3, aNor: 3, aUv: 2, aExt: 4 };
    const locs = { aPos: 0, aNor: 1, aUv: 2, aExt: 3 };
    this.buffers = {};
    this.missing = [];
    for (const k of Object.keys(sizes)) {
      const loc = locs[k];
      if (!attrs[k]) {
        gl.disableVertexAttribArray(loc);
        this.missing.push(loc);
        continue;
      }
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, attrs[k], gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, sizes[k], gl.FLOAT, false, 0, 0);
      this.buffers[k] = b;
    }
    // Instanz-Attribute vorbelegen (eine neutrale Instanz)
    for (let loc = 4; loc < 8; loc++) gl.disableVertexAttribArray(loc);
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    this.count = index.length;
    this.type = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    this.instances = 0;
    gl.bindVertexArray(null);
  }
  setInstances(data, count) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    const sizes = { iPos: 3, iRot: 4, iScl: 3, iSeed: 4 };
    const locs = { iPos: 4, iRot: 5, iScl: 6, iSeed: 7 };
    for (const k of Object.keys(sizes)) {
      let b = this.buffers[k];
      if (!b) { b = this.buffers[k] = gl.createBuffer(); }
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data[k], gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(locs[k]);
      gl.vertexAttribPointer(locs[k], sizes[k], gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(locs[k], 1);
    }
    this.instances = count;
    this.instancedLayout = true;
    gl.bindVertexArray(null);
  }
  draw() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    for (const loc of this.missing) gl.vertexAttrib4f(loc, 0, 0, 0, 0);
    if (this.instancedLayout) {
      if (this.instances > 0) gl.drawElementsInstanced(gl.TRIANGLES, this.count, this.type, 0, this.instances);
    } else {
      // ohne Instanzen: neutrale Instanzwerte setzen
      gl.vertexAttrib3f(4, 0, 0, 0);
      gl.vertexAttrib4f(5, 0, 0, 0, 1);
      gl.vertexAttrib3f(6, 1, 1, 1);
      gl.vertexAttrib4f(7, 0.5, 0, 1, 0);
      gl.drawElements(gl.TRIANGLES, this.count, this.type, 0);
    }
    gl.bindVertexArray(null);
  }
}

export function texture(gl, w, h, opts = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const internal = opts.internal || gl.RGBA8;
  const format = opts.format || gl.RGBA;
  const type = opts.type || gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, opts.data || null);
  const filter = opts.nearest ? gl.NEAREST : gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opts.mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  const wrap = opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (opts.compare) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  return t;
}

export class Target {
  /** Render-Ziel mit Textur (optional Tiefe) */
  constructor(gl, w, h, opts = {}) {
    this.gl = gl;
    this.opts = opts;
    this.fb = gl.createFramebuffer();
    this.resize(w, h);
  }
  resize(w, h) {
    const gl = this.gl;
    this.w = w; this.h = h;
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.depth) gl.deleteTexture(this.depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    if (this.opts.depthOnly) {
      this.depth = texture(gl, w, h, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, compare: true });
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    } else {
      this.tex = texture(gl, w, h, this.opts);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      if (this.opts.withDepth) {
        // Tiefe als Textur (für die Schärfentiefe), Format passend zum Multisample-Puffer
        this.depth = texture(gl, w, h, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, nearest: true });
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bind() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, this.w, this.h);
  }
}

/** Multisample-Ziel (Farbe + Tiefe als Renderbuffer), wird in eine Textur aufgelöst */
export class MSTarget {
  constructor(gl, w, h, samples) {
    this.gl = gl;
    this.samples = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES) || 0);
    this.fb = gl.createFramebuffer();
    this.color = gl.createRenderbuffer();
    this.depthRb = gl.createRenderbuffer();
    this.resolve = new Target(gl, w, h, { withDepth: true });
    this.resize(w, h);
  }
  resize(w, h) {
    const gl = this.gl;
    this.w = w; this.h = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.color);
    if (this.samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA8, w, h);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    if (this.samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.resolve.resize(w, h);
  }
  bind() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, this.w, this.h);
  }
  blit() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolve.fb);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    return this.resolve.tex;
  }
}

/** Vollbild-Dreieck ohne Puffer (gl_VertexID) */
export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export function drawFullscreen(gl, emptyVao) {
  gl.bindVertexArray(emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}
