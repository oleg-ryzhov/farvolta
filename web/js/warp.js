// Re-projects 360 degree photos so the view is right for where the walker really stands.
// Each photo is laid onto the ground and the invisible walls, then seen from the walker's eye.
// Exactly at a photo's own position the result is the original photo, unchanged.
import { FINE, ROUGH } from './tiles.js';
export const CAMERA = 2.5; // metres from the ground to Google's camera
const FAR = 70, STEPS = [0, 4, 12, 90], SLOTS = 5, W = 4096, H = 2048, rad = Math.PI / 180;

const FACE = `
  uniform sampler2D fine, rough; uniform mat3 turn; uniform vec2 used, usedRough; uniform int have[4]; uniform vec2 grid;
  vec3 photo(vec3 d){ d=turn*d; float u=fract(.5+atan(d.x,d.y)/6.2831853), v=.5-asin(clamp(d.z,-1.,1.))/3.1415927;
    vec2 q=vec2(u,v)*grid; int row=int(q.y), col=int(q.x);
    return (row<4 && ((have[row]>>col)&1)==1) ? textureLod(fine,vec2(u,v)*used,0.).rgb : textureLod(rough,vec2(u,v)*usedRough,0.).rgb; }`;
const SHAPE_V = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform vec3 from; uniform mat3 look; uniform vec2 lens; out vec3 d; out vec3 m;
  void main(){ d=p; m=n; vec3 c=look*(p+from); gl_Position=vec4(c.x*lens.x,c.y*lens.y,c.z*1.0002-.1,c.z); }`;
const SHAPE_F = `#version 300 es
  precision highp float; precision highp int; in vec3 d; in vec3 m; out vec4 o; ${FACE}
  void main(){ vec3 r=normalize(d); float trust=smoothstep(.02,.1,abs(dot(r,normalize(m))))*mix(.25,1.,smoothstep(-.92,-.7,r.z)); o=vec4(photo(r),trust); }`;
const SKY_V = `#version 300 es
  uniform mat3 look; uniform vec2 lens; out vec3 d; void main(){ vec2 c=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); d=vec3(c/lens,1.)*look; gl_Position=vec4(c,.99999,1.); }`;
const SKY_F = `#version 300 es
  precision highp float; precision highp int; in vec3 d; out vec4 o; ${FACE}
  void main(){ o=vec4(photo(normalize(d)),1.); }`;
const MIX_V = `#version 300 es
  out vec2 t; void main(){ t=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.); gl_Position=vec4(t*2.-1.,0.,1.); }`;
const MIX_F = `#version 300 es
  precision highp float; in vec2 t; out vec4 o; uniform sampler2D a,b; uniform float share, fill; uniform vec2 part, edge;
  void main(){ vec4 x=texture(a,t), y=texture(b,min(t*part,edge)); vec3 p=mix(x.rgb,y.rgb,(1.-x.a)*y.a*fill), q=mix(y.rgb,x.rgb,(1.-y.a)*x.a*fill); o=vec4(mix(p,q,share),1.); }`;

export class Warp {
  constructor(canvas, tiles) {
    this.canvas = canvas; this.tiles = tiles; this.setback = 1.5; this.lines = 640; this.last = ''; this.slots = []; this.uploads = []; this.pictures = new Map(); this.failed = new Set();
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })); if (!gl) throw new Error('This browser cannot draw 3D (WebGL 2).');
    const make = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); } gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    this.shape = make(SHAPE_V, SHAPE_F); this.sky = make(SKY_V, SKY_F); this.mix = make(MIX_V, MIX_F); this.none = gl.createVertexArray(); this.targets = [];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }
  texture(w, h, filter = this.gl.LINEAR) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; }

  // What the camera at this photo sees in each direction: the first wall, or nothing within 70 m.
  // The ground follows the street: Google's car stood on it, so its tilt is the slope.
  mesh(photo, walls, [sx, sy] = [0, 0]) {
    const seg = [], turns = [];
    for (const s of walls.near(photo.x, photo.y, FAR)) if (s.closed) for (let i = 0, j = s.p.length - 2; i < s.p.length; j = i, i += 2) {
      const a = [s.p[j] - photo.x, s.p[j + 1] - photo.y], b = [s.p[i] - photo.x, s.p[i + 1] - photo.y], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) continue;
      seg.push([a[0], a[1], b[0] - a[0], b[1] - a[1], len]); if (Math.hypot(...b) < FAR) { const t = Math.atan2(b[0], b[1]); turns.push(t - 4e-4, t + 4e-4); }
    }
    for (let i = 0; i < 240; i++) turns.push((i / 240) * 2 * Math.PI - Math.PI); turns.sort((a, b) => a - b);
    const ring = turns.map((t) => {
      const dx = Math.sin(t), dy = Math.cos(t); let best = FAR, push = 0;
      for (const [ax, ay, ex, ey, len] of seg) { const det = ex * dy - ey * dx; if (Math.abs(det) < 1e-9) continue; const k = (ex * ay - ey * ax) / det, m = (dx * ay - dy * ax) / det; if (k > 0.3 && k < best && m >= 0 && m <= 1) { best = k; push = this.setback / Math.max(0.35, Math.abs(det) / len); } }
      const r = Math.min(FAR, best + push); return [dx * r, dy * r, (sx * dx + sy * dy) * r];
    });
    const v = [], put = (x, y, z, n) => v.push(x, y, z - CAMERA, ...n);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], up = [0, 0, 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0];
      // Short pieces, because long thin triangles lose precision at their far end.
      for (const [q, r] of [[0, 0.1], [0.1, 0.3], [0.3, 0.6], [0.6, 1]]) { const at = (c, k) => [c[0] * k, c[1] * k, c[2] * k]; if (q) { put(...at(a, q), up); put(...at(b, r), up); put(...at(b, q), up); } put(...at(a, q), up); put(...at(a, r), up); put(...at(b, r), up); }
      for (let k = 1; k < STEPS.length; k++) { const lo = STEPS[k - 1], hi = STEPS[k], A = [a[0], a[1], a[2] + lo], B = [b[0], b[1], b[2] + lo], C = [b[0], b[1], b[2] + hi], D = [a[0], a[1], a[2] + hi]; put(...A, n); put(...B, n); put(...C, n); put(...A, n); put(...C, n); put(...D, n); }
    });
    const gl = this.gl, vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); } return { vao, buffer, count: v.length / 6 };
  }

  // Get a photo ready. Resolves when at least its preview can be shown.
  load(photo, walls) {
    if (this.failed.has(photo.id)) return Promise.resolve(null); const old = this.pictures.get(photo.id); if (old) { old.used = performance.now(); return old.ready; }
    const pic = { photo, used: performance.now(), have: [0, 0, 0, 0], asked: new Set(), shown: false }; this.pictures.set(photo.id, pic);
    pic.ready = (async () => {
      const m = await this.tiles.about(photo.id); if (!m.imageWidth || m.heading == null) throw new Error('No photo details');
      const top = Math.ceil(Math.log2(Math.max(m.imageWidth / m.tileWidth, 1))), size = (z) => [m.imageWidth / 2 ** (top - z), m.imageHeight / 2 ** (top - z)];
      pic.size = size(FINE); pic.small = size(ROUGH); pic.grid = [pic.size[0] / m.tileWidth, pic.size[1] / m.tileHeight]; pic.credit = m.copyright || ''; pic.report = m.reportProblemLink || '';
      // Rows are the camera's right, forward and up directions.
      const h = m.heading * rad, p = ((m.tilt ?? 90) - 90) * rad, r = (m.roll || 0) * rad, f = [Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p)], R = [Math.cos(h), -Math.sin(h), 0], U = [-Math.sin(h) * Math.sin(p), -Math.cos(h) * Math.sin(p), Math.cos(p)];
      const right = R.map((c, i) => c * Math.cos(r) - U[i] * Math.sin(r)), up = U.map((c, i) => c * Math.cos(r) + R[i] * Math.sin(r)); pic.turn = [0, 1, 2].flatMap((i) => [right[i], f[i], up[i]]);
      const cols = Math.ceil(pic.small[0] / m.tileWidth), rows = Math.ceil(pic.small[1] / m.tileHeight), jobs = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) jobs.push(this.tiles.tile(photo.id, ROUGH, x, y).then((b) => ({ b, x, y })));
      const got = await Promise.all(jobs); if (got.some((g) => !g.b)) throw new Error('Photo did not load');
      pic.slot = this.slot(); pic.slot.owner = pic; const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, pic.slot.rough); for (const { b, x, y } of got) { gl.texSubImage2D(gl.TEXTURE_2D, 0, x * 512, y * 512, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); }
      const lean = Math.max(-0.2, Math.min(0.2, Math.tan(p))); pic.slope = [Math.sin(h) * lean, Math.cos(h) * lean];
      pic.mesh = this.mesh(photo, walls, pic.slope); pic.shown = true; return pic;
    })().catch((e) => { console.warn('Farvolta photo', e.message); this.pictures.delete(photo.id); this.failed.add(photo.id); return null; });
    return pic.ready;
  }
  slot() {
    if (this.slots.length < SLOTS) { const s = { fine: this.texture(W, H), rough: this.texture(1024, 512), owner: null }; this.slots.push(s); return s; }
    const s = this.slots.slice().sort((a, b) => (a.owner?.used || 0) - (b.owner?.used || 0))[0], o = s.owner; if (o) { this.pictures.delete(o.photo.id); o.shown = false; this.gl.deleteVertexArray(o.mesh.vao); this.gl.deleteBuffer(o.mesh.buffer); } return s;
  }
  // Ask for the sharp tiles that cover this range of up and down angles, nearest to the view first.
  sharpen(pic, heading, pitch) {
    if (!pic.shown) return; const [gx, gy] = pic.grid, lo = Math.max(0, Math.floor(((90 - pitch - 42) / 180) * gy)), hi = Math.min(Math.ceil(gy) - 1, Math.floor(((90 - pitch + 42) / 180) * gy)), centre = Math.atan2(pic.turn[1], pic.turn[4]) / rad, list = [];
    for (let y = lo; y <= hi; y++) for (let x = 0; x < gx; x++) if (!pic.asked.has(y * 16 + x)) { const a = ((x + 0.5) / gx - 0.5) * 360 + centre - heading; list.push([Math.abs(((a + 540) % 360) - 180), x, y]); }
    for (const [, x, y] of list.sort((a, b) => a[0] - b[0])) { pic.asked.add(y * 16 + x); this.tiles.tile(pic.photo.id, FINE, x, y, () => pic.shown).then((b) => b && this.uploads.push({ pic, b, x, y })); }
  }
  upload() { for (let n = 0; n < 2 && this.uploads.length; n++) { const { pic, b, x, y } = this.uploads.shift(), gl = this.gl; if (pic.shown) { this.last = ''; gl.bindTexture(gl.TEXTURE_2D, pic.slot.fine); gl.texSubImage2D(gl.TEXTURE_2D, 0, x * 512, y * 512, gl.RGBA, gl.UNSIGNED_BYTE, b); pic.have[y] |= 1 << x; } b.close(); } }

  resize() { const s = Math.min(devicePixelRatio || 1, this.lines / innerHeight), w = Math.max(2, Math.round(innerWidth * s)), h = Math.max(2, Math.round(innerHeight * s)), gl = this.gl; if (this.canvas.width === w && this.canvas.height === h && this.targets.length) return;
    this.last = ''; this.canvas.width = w; this.canvas.height = h; for (const t of this.targets) { gl.deleteTexture(t.t); gl.deleteRenderbuffer(t.z); gl.deleteFramebuffer(t.f); }
    this.targets = [0, 1].map(() => { const t = this.texture(w, h), z = gl.createRenderbuffer(), f = gl.createFramebuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z); return { t, z, f }; }); }
  scene(pic, target, eye, look, lens, w = this.canvas.width, h = this.canvas.height) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pic.slot.rough); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pic.slot.fine);
    for (const s of [this.shape, this.sky]) { // the sky last, so no pixel is painted twice
      gl.useProgram(s.p); gl.uniform1i(s.u.fine, 0); gl.uniform1i(s.u.rough, 1); gl.uniformMatrix3fv(s.u.turn, false, pic.turn); gl.uniformMatrix3fv(s.u.look, false, look); gl.uniform2fv(s.u.lens, lens); gl.uniform1iv(s.u.have, pic.have); gl.uniform2fv(s.u.grid, pic.grid);
      gl.uniform2f(s.u.used, pic.size[0] / W, pic.size[1] / H); gl.uniform2f(s.u.usedRough, pic.small[0] / 1024, pic.small[1] / 512);
      if (s === this.sky) { gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); } else { const ox = pic.photo.x - eye.x, oy = pic.photo.y - eye.y; gl.uniform3f(s.u.from, ox, oy, pic.slope[0] * ox + pic.slope[1] * oy); gl.bindVertexArray(pic.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, pic.mesh.count); }
    }
  }
  // One photo is in charge. The helper only fills places the main photo could not see, so nothing shows double.
  // fill: 0 at the photo's own position, where the original is shown unchanged.
  draw(eye, heading, pitch, focal, photo, helper, fill, dt) {
    this.resize(); this.upload(); const get = (p) => { const q = p && this.pictures.get(p.id); return q?.shown ? q : null; };
    const next = get(photo); if (next && next !== this.main) { this.before = this.main?.shown ? this.main : null; this.fade = this.before ? 1 : 0; this.main = next; }
    if (!this.main?.shown) return false; this.fade = Math.max(0, (this.fade || 0) - dt * 4); const a = this.main, old = this.fade > 0 && this.before?.shown ? this.before : null; let b = old || get(helper); if (b === a) b = null;
    for (const x of [a, b]) if (x) { x.used = performance.now(); this.sharpen(x, heading, pitch); }
    const H1 = heading * rad, P = pitch * rad, sh = Math.sin(H1), ch = Math.cos(H1), sp = Math.sin(P), cp = Math.cos(P), look = [ch, -sh * sp, sh * cp, -sh, -ch * sp, ch * cp, 0, cp, sp], lens = [(2 * focal) / innerWidth, (2 * focal) / innerHeight], gl = this.gl;
    const share = old ? this.fade * this.fade * (3 - 2 * this.fade) : 0; if (share < 0.003 && fill < 0.003) b = null; this.showing = [a, b].filter(Boolean);
    // Nothing moved and nothing new arrived: keep the picture that is already on the screen.
    const state = [eye.x, eye.y, heading, pitch, focal, a.photo.id, b?.photo.id, share, b ? fill : 0].join(); if (state === this.last) return true; this.last = state; this.drawn = (this.drawn || 0) + 1;
    if (!b) { this.scene(a, null, eye, look, lens); return true; }
    // The helper only fills small gaps, so half the size is enough unless it is fading out.
    const { width, height } = this.canvas, w = old ? width : width >> 1, h = old ? height : height >> 1;
    this.scene(a, this.targets[0].f, eye, look, lens); this.scene(b, this.targets[1].f, eye, look, lens, w, h); gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.useProgram(this.mix.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.targets[1].t); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.targets[0].t);
    gl.uniform1i(this.mix.u.a, 0); gl.uniform1i(this.mix.u.b, 1); gl.uniform1f(this.mix.u.share, share); gl.uniform1f(this.mix.u.fill, fill); gl.uniform2f(this.mix.u.part, w / width, h / height); gl.uniform2f(this.mix.u.edge, (w - 0.5) / width, (h - 0.5) / height); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
  }
  // How far behind the map outline the real fronts stand, in metres.
  depth(metres, walls) {
    this.last = ''; this.setback = metres; for (const q of this.pictures.values()) if (q.shown) { this.gl.deleteVertexArray(q.mesh.vao); this.gl.deleteBuffer(q.mesh.buffer); q.mesh = this.mesh(q.photo, walls, q.slope); }
  }
}
