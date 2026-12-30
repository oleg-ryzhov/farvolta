// Turns a city file into light 3D geometry and collision shapes.
// City files use metres with x = east and y = north. In 3D: X = east, Y = up, Z = south.
import * as THREE from '../vendor/three.module.min.js';
import { LAYER as L } from './textures.js';
import { guess, random, STYLES } from './recipe.js';

const SUN = (() => { const el = 0.66, az = 3.98; return { x: Math.sin(az) * Math.cos(el), y: Math.cos(az) * Math.cos(el), z: Math.sin(el), tan: Math.tan(el) }; })();
const CELL = 8, CHUNK = 110;
export const HORIZON = '#cfe0e4';

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const pairs = (flat) => { const o = []; for (let i = 0; i < flat.length; i += 2) o.push([flat[i] / 100, flat[i + 1] / 100]); return o; };
const inside = (p, x, y) => {
  let ok = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) ok = !ok;
  }
  return ok;
};

class Grid {
  constructor() { this.m = new Map(); }
  key(i, j) { return i * 4096 + j; }
  add(o, x0, y0, x1, y1) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
      const k = this.key(i, j); if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(o);
    }
  }
  at(x, y) { return this.m.get(this.key(Math.floor(x / CELL), Math.floor(y / CELL))) || []; }
}

class Mesh {
  constructor() { this.pos = []; this.uv = []; this.layer = []; this.col = []; this.idx = []; this.n = 0; }
  point(p, u, v, layer, c, light) {
    this.pos.push(p[0], p[2], -p[1]); this.uv.push(u, v); this.layer.push(layer);
    this.col.push(Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2]), Math.max(0, Math.min(1, light)) * 255);
    return this.n++;
  }
  // Corners run anticlockwise seen from outside: bottom left, bottom right, top right, top left.
  quad(a, b, c, d, layer, color, light = 0.5, u = 1, v = 1) {
    const l = typeof light === 'number' ? [light, light, light, light] : light;
    const i = this.point(a, 0, 0, layer, color, l[0]);
    this.point(b, u, 0, layer, color, l[1]); this.point(c, u, v, layer, color, l[2]); this.point(d, 0, v, layer, color, l[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Box standing on z0, turned so its length runs along (dx, dy).
  box(x, y, z0, len, wid, h, dx, dy, layer, color, sun = 1, top = 1) {
    const at = (s, t, k) => { const q = k ? top : 1; return [x + (dx * s * len * q - dy * t * wid) / 2, y + (dy * s * len * q + dx * t * wid) / 2, z0 + k * h]; };
    const face = (s0, t0, s1, t1, nx, ny) => this.quad(at(s0, t0, 0), at(s1, t1, 0), at(s1, t1, 1), at(s0, t0, 1), layer, color, sun * Math.max(0, nx * SUN.x + ny * SUN.y));
    face(-1, -1, 1, -1, dy, -dx); face(1, -1, 1, 1, dx, dy); face(1, 1, -1, 1, -dy, dx); face(-1, 1, -1, -1, -dx, -dy);
    this.quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), layer, color, sun * SUN.z);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('layer', new THREE.BufferAttribute(new Uint8Array(this.layer), 1));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

export class World {
  constructor(city, fixes, surfaces) {
    this.city = city; this.fixes = fixes; this.style = STYLES[city.style];
    this.group = new THREE.Group(); this.chunks = new Map();
    this.prisms = new Grid(); this.walls = new Grid(); this.posts = new Grid();
    this.lines = city.roads.map((r) => ({ ...r, pts: pairs(r.p) }));
    this.buildings = city.buildings.map((b) => this.prepare(b));
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { map: { value: surfaces }, fog: { value: new THREE.Color(HORIZON) } },
      vertexShader: `in float layer; in vec4 tint; out vec2 vUv; out vec4 vTint; out float vFog; flat out float vLayer;
        void main(){ vUv=uv; vTint=tint; vLayer=layer; vec4 p=modelViewMatrix*vec4(position,1.); vFog=1.-exp(-max(0.,-p.z-40.)*.0032); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `precision mediump sampler2DArray; uniform sampler2DArray map; uniform vec3 fog; in vec2 vUv; in vec4 vTint; in float vFog; flat in float vLayer; out vec4 o;
        void main(){ vec4 t=texture(map,vec3(vUv,vLayer)); vec3 c=t.rgb*mix(vTint.rgb,vec3(1.),t.a);
          c*=vec3(.68,.70,.77)+vec3(.55,.45,.27)*vTint.a; o=vec4(mix(c,fog,vFog),1.); }`,
    });
    this.furnish();
    this.group.add(this.ground(), this.skirt());
    for (const key of new Set(this.buildings.map((b) => b.chunk))) this.buildChunk(key);
    this.group.add(...this.furniture());
    const signs = this.signs(); if (signs) this.group.add(signs);
  }

  height(x, y) {
    const t = this.city.terrain, h = this.city.half;
    const u = Math.max(0, Math.min(t.n - 1.001, (x + h) / t.step)), v = Math.max(0, Math.min(t.n - 1.001, (y + h) / t.step));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, z = t.z;
    return (z[j * t.n + i] * (1 - a) + z[j * t.n + i + 1] * a) * (1 - b) + (z[(j + 1) * t.n + i] * (1 - a) + z[(j + 1) * t.n + i + 1] * a) * b;
  }

  prepare(raw) {
    const b = { ...raw, pts: pairs(raw.p) };
    const xs = b.pts.map((p) => p[0]), ys = b.pts.map((p) => p[1]), g = b.pts.map((p) => this.height(p[0], p[1]));
    b.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    b.low = Math.min(...g) - 0.4; b.base = (Math.max(...g) + g.reduce((s, v) => s + v, 0) / g.length) / 2;
    b.recipe = { ...this.original(b), ...(this.fixes[b.id] || {}) };
    this.size(b);
    b.chunk = `${Math.floor((b.box[0] + b.box[2]) / 2 / CHUNK)},${Math.floor((b.box[1] + b.box[3]) / 2 / CHUNK)}`;
    this.prisms.add(b, ...b.box);
    b.pts.forEach((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; this.wall(p, q); });
    return b;
  }
  original(b) { return { ...guess(b, this.style), ...(this.city.fixes[b.id] || {}) }; }
  size(b) { b.top = b.base + (b.recipe.floors === b.f ? b.h : b.recipe.floors * this.style.floor + 0.7); }
  wall(p, q) { this.walls.add([p, q], Math.min(p[0], q[0]) - 0.5, Math.min(p[1], q[1]) - 0.5, Math.max(p[0], q[0]) + 0.5, Math.max(p[1], q[1]) + 0.5); }

  buildingAt(x, y, z = -1e9, not = null) {
    for (const b of this.prisms.at(x, y)) if (b !== not && b.top > z && inside(b.pts, x, y)) return b;
    return null;
  }
  // Is this point in sunlight? Steps towards the sun and looks for a building in the way.
  sunlit(x, y, z) {
    for (let d = 0.6; d < 45; d += d < 12 ? 1 : 2) if (this.buildingAt(x + SUN.x / SUN.z * SUN.tan * d, y + SUN.y / SUN.z * SUN.tan * d, z + d * SUN.tan)) return 0;
    return 1;
  }
  nearestRoad(x, y, max = 1e9, walkable = false) {
    let best = null, dist = max;
    for (const r of this.lines) { if (walkable && !r.name) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
        if (d < dist) { dist = d; best = { road: r, d, x: ax + dx * t, y: ay + dy * t, dx, dy }; }
      } }
    return best;
  }

  buildChunk(key) {
    const old = this.chunks.get(key); if (old) { this.group.remove(old); old.geometry.dispose(); }
    const m = new Mesh();
    for (const b of this.buildings) if (b.chunk === key) this.building(m, b);
    const mesh = new THREE.Mesh(m.geometry(), this.material); mesh.matrixAutoUpdate = false;
    this.chunks.set(key, mesh); this.group.add(mesh);
  }
  rebuild(b) { this.size(b); this.buildChunk(b.chunk); }

  building(m, b) {
    const r = b.recipe, R = random(b.id + 'x'), wall = rgb(r.wall), skin = r.material === 'stone' ? L.stone : L.plaster;
    const accent = rgb(r.accent), n = r.floors, tall = (b.top - b.base - 0.7) / n, parapet = r.roof === 'flat' ? 0.45 : 0;
    b.fronts = []; let doors = 0;
    b.pts.forEach((p, i) => {
      const q = b.pts[(i + 1) % b.pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 0.3) return;
      const dx = (q[0] - p[0]) / len, dy = (q[1] - p[1]) / len, nx = dy, ny = -dx;
      const at = (s, out, z) => [p[0] + dx * s + nx * out, p[1] + dy * s + ny * out, z];
      const mid = at(len / 2, 0.5, 0), next = this.buildingAt(mid[0], mid[1], -1e9, b), from = next ? next.top : -1e9;
      if (from >= b.top - 0.1) return;
      const face = Math.max(0, nx * SUN.x + ny * SUN.y);
      const lit = (s, z) => { if (face <= 0) return 0; const o = at(s, 0.15, z); return face * this.sunlit(o[0], o[1], z); };
      const bays = Math.max(1, Math.round(len / 3.1)), w = len / bays, bottom = Math.max(b.low, from - 0.2), rows = [bottom];
      for (let k = 0; k <= n; k++) { const z = k === n ? b.top + parapet : b.base + k * tall; if (z > bottom + 0.3) rows.push(z); }
      const light = rows.map((z) => Array.from({ length: bays + 1 }, (_, k) => lit(Math.min(len - 0.05, Math.max(0.05, k * w)), Math.min(z, b.top - 0.1) + 0.05)));
      for (let k = 1; k < rows.length; k++) for (let c = 0; c < bays; c++) {
        const shade = k === 1 && from < 0 ? 0.88 : 1;
        m.quad(at(c * w, 0, rows[k - 1]), at((c + 1) * w, 0, rows[k - 1]), at((c + 1) * w, 0, rows[k]), at(c * w, 0, rows[k]), skin, mul(wall, shade),
          [light[k - 1][c], light[k - 1][c + 1], light[k][c + 1], light[k][c]], w / 2, (rows[k] - rows[k - 1]) / 2);
      }
      // cornice
      if (b.top > from + 1) {
        const z = b.top + parapet - 0.22, c = mul(wall, 1.05), l = lit(len / 2, b.top - 0.4);
        m.quad(at(-0.1, 0.14, z), at(len + 0.1, 0.14, z), at(len + 0.1, 0.14, z + 0.22), at(-0.1, 0.14, z + 0.22), L.plain, c, l, len / 3, 0.1);
        m.quad(at(-0.1, 0, z), at(len + 0.1, 0, z), at(len + 0.1, 0.14, z), at(-0.1, 0.14, z), L.plain, mul(wall, 0.6), 0);
        m.quad(at(-0.1, 0.14, z + 0.22), at(len + 0.1, 0.14, z + 0.22), at(len + 0.1, 0, z + 0.22), at(-0.1, 0, z + 0.22), L.plain, c, SUN.z);
      }
      if (len < 1.7) return;
      const road = this.nearestRoad(mid[0], mid[1], 11), front = !!road && (road.x - mid[0]) * nx + (road.y - mid[1]) * ny > 0.4 && !next;
      const ground = this.height(mid[0], mid[1]), z0 = Math.max(b.base - 1.6, Math.min(b.base, ground)) + 0.02;
      if (front) b.fronts.push({ p, dx, dy, nx, ny, len, z: b.base });
      const panel = (s, half, lo, hi, out, layer, color, l) => m.quad(at(s - half, out, lo), at(s + half, out, lo), at(s + half, out, hi), at(s - half, out, hi), layer, color, l);
      for (let k = 0; k < n; k++) {
        const z = b.base + k * tall; if (z < from) continue;
        for (let c = 0; c < bays; c++) {
          const s = (c + 0.5) * w, l = lit(s, z + 1.2), half = Math.min(0.6, w * 0.24);
          if (!front && R() < 0.5) continue;
          if (k === 0 && ground > b.base + 1.4) continue;
          if (k === 0 && front && r.ground === 'shop') {
            panel(s, w * 0.44, z0, b.base + 2.75, 0.04, [L.shop, L.boutique, L.cafe, L.roller, L.boutique, L.shop][Math.floor(R() * 6)], [172, 178, 180], 0.25 + l * 0.5);
            if (r.awning) {
              const a = rgb(r.awning), y1 = b.base + 2.95, y0 = b.base + 2.45, h = w * 0.47;
              m.quad(at(s - h, 1.15, y0), at(s + h, 1.15, y0), at(s + h, 0.05, y1), at(s - h, 0.05, y1), L.cloth, a, Math.max(l, SUN.z * 0.8 * (l > 0 ? 1 : 0.2)));
              m.quad(at(s + h, 1.15, y0), at(s - h, 1.15, y0), at(s - h, 0.05, y1), at(s + h, 0.05, y1), L.cloth, mul(a, 0.6), 0);
              m.quad(at(s - h, 1.15, y0 - 0.22), at(s + h, 1.15, y0 - 0.22), at(s + h, 1.15, y0), at(s - h, 1.15, y0), L.cloth, a, l);
            }
            continue;
          }
          if (k === 0 && front && c === Math.floor(bays / 2) && len > 2.4 && doors < 1) {
            doors++;
            panel(s, 0.72, z0, b.base + 2.45, 0.03, L.plain, mul(wall, 0.9), l); panel(s, 0.58, z0, b.base + 2.3, 0.05, L.door, accent, l); continue;
          }
          if (r.window === 'none') continue;
          const sill = z + 0.95, head = Math.min(z + tall - 0.35, z + 2.45), arched = r.window === 'arched';
          const balcony = r.balcony && front && k > 0 && (c + k) % 2 === 0, lo = balcony ? z + 0.1 : sill;
          const layer = arched ? L.arch : R() < 0.35 ? L.curtain : L.window;
          if (!arched) panel(s, half + 0.09, lo - 0.07, head + 0.09, 0.03, L.plain, mul(wall, 1.08), l);
          panel(s, half * (arched ? 1.2 : 1), lo, head, 0.05, layer, wall, 0.2 + l * 0.7);
          if (r.shutters && w > 2) for (const side of [-1, 1]) panel(s + side * (half * (arched ? 1.2 : 1) + 0.3), 0.27, lo, head - (arched ? 0.3 : 0), 0.08, L.shutter, accent, l);
          if (balcony) {
            const h = Math.min(w * 0.46, 1.5), d = 0.95, iron = [52, 54, 58];
            const plate = (a, c2, f, g, color, li) => m.quad(at(...a), at(...c2), at(...f), at(...g), L.plain, color, li);
            plate([s - h, 0, z - 0.1], [s + h, 0, z - 0.1], [s + h, d, z - 0.1], [s - h, d, z - 0.1], mul(wall, 0.62), 0);
            plate([s - h, d, z + 0.05], [s + h, d, z + 0.05], [s + h, 0, z + 0.05], [s - h, 0, z + 0.05], wall, SUN.z * (l > 0));
            plate([s - h, d, z - 0.1], [s + h, d, z - 0.1], [s + h, d, z + 0.05], [s - h, d, z + 0.05], wall, l);
            plate([s - h, d, z + 0.95], [s + h, d, z + 0.95], [s + h, d, z + 1.02], [s - h, d, z + 1.02], iron, l);
            for (let g = 0; g <= 8; g++) { const u = s - h + (g / 8) * 2 * h; plate([u - 0.018, d, z + 0.05], [u + 0.018, d, z + 0.05], [u + 0.018, d, z + 0.95], [u - 0.018, d, z + 0.95], iron, l); }
            for (const e of [-1, 1]) for (const turn of [0, 1]) { const u = s + e * h, a = turn ? 0 : d, c2 = turn ? d : 0; plate([u, a, z + 0.95], [u, c2, z + 0.95], [u, c2, z + 1.02], [u, a, z + 1.02], iron, 0.2); }
          }
        }
      }
    });
    this.roof(m, b, R);
  }

  roof(m, b, R) {
    const color = rgb(b.rc), r = b.recipe;
    if (r.roof === 'tiled' && b.hip) {
      const v = b.hip.v, t = b.hip.t, tint = [Math.max(150, color[0]), Math.min(color[1], color[0] * 0.72), Math.min(color[2], color[0] * 0.58)];
      const shade = this.sunlit((b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2, b.top + 2.5) * 0.8 + 0.2;
      for (let i = 0; i < t.length; i += 3) {
        const q = [0, 1, 2].map((k) => [v[t[i + k] * 3] / 100, v[t[i + k] * 3 + 1] / 100, b.top + v[t[i + k] * 3 + 2] / 100]);
        const e = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], f = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
        let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0];
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const flat = Math.hypot(nx, ny), gx = flat > 0.02 ? nx / flat : 1, gy = flat > 0.02 ? ny / flat : 0;
        const light = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z) * shade;
        q.forEach((p) => m.idx.push(m.point(p, (-gy * p[0] + gx * p[1]) / 2.6, -(gx * p[0] + gy * p[1]) / 2.6, L.tiles, mul(tint, 1.25), light)));
      }
      return;
    }
    const ring = b.pts.map((p) => new THREE.Vector2(...p)), z = b.top;
    const ids = b.pts.map((p) => m.point([p[0], p[1], z], p[0] / 6, p[1] / 6, L.flat, r.roof === 'tiled' ? [196, 112, 78] : color, SUN.z * this.sunlit(p[0], p[1], z + 0.1)));
    for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) m.idx.push(ids[t[0]], ids[t[1]], ids[t[2]]);
    if (r.domes) { for (const d of r.domes) this.dome(m, d, z, rgb(r.wall)); return; }
    if (!this.style.solarTanks) return;
    for (let k = 0; k < 6 && k < (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) / 90; k++) {
      const x = b.box[0] + R() * (b.box[2] - b.box[0]), y = b.box[1] + R() * (b.box[3] - b.box[1]);
      if (!inside(b.pts, x, y) || !inside(b.pts, x + 1.6, y) || !inside(b.pts, x, y - 2)) continue;
      m.box(x, y, z + 1.3, 1.5, 0.55, 0.55, 1, 0, L.plain, [235, 236, 234]); m.box(x, y, z, 1.2, 0.08, 1.3, 1, 0, L.plain, [120, 120, 120]);
      m.quad([x - 0.9, y - 1.9, z + 0.25], [x + 0.9, y - 1.9, z + 0.25], [x + 0.9, y - 0.4, z + 1.25], [x - 0.9, y - 0.4, z + 1.25], L.plain, [38, 52, 78], 0.8);
    }
  }

  dome(m, [x, y, r], z, color) {
    const N = 16, M = 6, drum = 0.9, at = (i, j) => { const a = (i / N) * Math.PI * 2, e = (j / M) * Math.PI / 2; return [x + Math.cos(a) * r * Math.cos(e), y + Math.sin(a) * r * Math.cos(e), z + drum + Math.sin(e) * r * 0.72]; };
    const light = (i, j) => { const a = (i / N) * Math.PI * 2, e = (j / M) * Math.PI / 2; return Math.max(0, Math.cos(a) * Math.cos(e) * SUN.x + Math.sin(a) * Math.cos(e) * SUN.y + Math.sin(e) * SUN.z); };
    for (let i = 0; i < N; i++) {
      const a = at(i, 0), b = at(i + 1, 0); m.quad([a[0], a[1], z], [b[0], b[1], z], b, a, L.stone, color, [light(i, 0), light(i + 1, 0), light(i + 1, 0), light(i, 0)], r / 5, 0.45);
      for (let j = 0; j < M; j++) m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), L.plaster, mul(color, 1.08), [light(i, j), light(i + 1, j), light(i + 1, j + 1), light(i, j + 1)], 0.6, 0.5);
    }
  }

  // Decide where trees, lamps, parked cars and market canopies go, and make them solid.
  furnish() {
    const R = random(this.city.id); this.cars = []; this.lamps = [];
    const free = (x, y, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => !this.buildingAt(x + a, y + b));
    const post = (x, y, r) => this.posts.add([x, y, r], x - r - 0.5, y - r - 0.5, x + r + 0.5, y + r + 0.5);
    const lane = (x, y, own) => this.lines.some((r) => r !== own && r.pts.some((p, i) => { if (!i) return false; const [ax, ay] = r.pts[i - 1], dx = p[0] - ax, dy = p[1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - dx * t, y - ay - dy * t) < r.w / 2 + 1; }));
    this.trees = this.city.trees.filter(([x, y]) => free(x, y, 0.4)); this.trees.forEach(([x, y]) => post(x, y, 0.25));
    const park = (x, y, dx, dy) => {
      if (!free(x, y, 2.2) || this.cars.some((c) => Math.hypot(c.x - x, c.y - y) < 2.4)) return;
      const color = [[236, 236, 234], [196, 199, 203], [58, 62, 70], [150, 32, 34], [42, 76, 122], [214, 208, 196]][Math.floor(R() * 6)];
      this.cars.push({ x, y, dx, dy, color });
      const c = (s, t) => [x + dx * s * 2.05 - dy * t * 0.85, y + dy * s * 2.05 + dx * t * 0.85], k = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
      k.forEach((p, i) => this.wall(p, k[(i + 1) % 4]));
    };
    for (const a of this.city.areas) if (a.k === 'parking') {
      const p = pairs(a.p); let best = 0, dx = 1, dy = 0;
      for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (l > best) { best = l; dx = (p[i][0] - p[i - 1][0]) / l; dy = (p[i][1] - p[i - 1][1]) / l; } }
      const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length;
      for (let u = -60; u < 60; u += 2.7) for (let v = -60; v < 60; v += 7.5) { const x = cx + dx * u - dy * v, y = cy + dy * u + dx * v; if (inside(p, x, y) && R() < 0.55 && !lane(x, y, null)) park(x, y, -dy, dx); }
    }
    for (const r of this.lines) for (let i = 1, run = 3; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len;
      for (; run < len; run += r.walk ? 22 : 6.2) {
        const x = ax + dx * run, y = ay + dy * run;
        if (r.walk && r.w > 4) { const s = R() < 0.5 ? 1 : -1, px = x - dy * s * 2.1, py = y + dx * s * 2.1; if (free(px, py, 0.4) && !lane(px, py, r)) { this.lamps.push([px, py]); post(px, py, 0.12); } }
        else if (!r.walk && r.k !== 'service' && R() < 0.22) { const s = R() < 0.5 ? 1 : -1, o = r.w / 2 + 0.7, px = x - dy * s * o, py = y + dx * s * o; if (!lane(px, py, r)) park(px, py, dx, dy); }
      }
      run -= len;
    }
  }

  furniture() {
    const bins = new Map(), bin = (x, y) => { const k = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`; if (!bins.has(k)) bins.set(k, new Mesh()); return bins.get(k); }, ball = new THREE.IcosahedronGeometry(1, 1).getAttribute('position').array;
    for (const [x, y, h] of this.trees) {
      const m = bin(x, y), R = random(`${x},${y}`), g = this.height(x, y) - 0.1, sun = this.sunlit(x, y, g + h * 0.7) * 0.8 + 0.2;
      m.box(x, y, g, 0.3, 0.3, h * 0.55, 1, 0, L.leaf, [120, 96, 72], sun);
      const slim = R() < 0.18, green = [[92, 116, 62], [108, 124, 74], [76, 104, 60], [128, 132, 88]][Math.floor(R() * 4)];
      for (let k = 0; k < (slim ? 1 : 2); k++) {
        const s = slim ? [0.13 * h, 0.13 * h, 0.5 * h] : [h * (0.24 + R() * 0.08), h * (0.24 + R() * 0.08), h * (0.2 + R() * 0.06)];
        const cx = x + (slim ? 0 : (R() - 0.5) * h * 0.26), cy = y + (slim ? 0 : (R() - 0.5) * h * 0.26), cz = g + h * (slim ? 0.55 : 0.62 + R() * 0.16);
        for (let i = 0; i < ball.length; i += 3) {
          const a = ball[i], b = ball[i + 1], c = ball[i + 2], j = 0.88 + 0.24 * Math.abs(Math.sin(a * 9 + b * 7 + c * 5 + k));
          m.idx.push(m.point([cx + a * s[0] * j, cy - c * s[1] * j, cz + b * s[2] * j], a * 1.5 + b, c * 1.5 + b, L.leaf, mul(green, 1.25), Math.max(0, a * SUN.x - c * SUN.y + b * SUN.z) * sun * 0.9));
        }
      }
    }
    for (const [x, y] of this.lamps) { const m = bin(x, y), g = this.height(x, y); m.box(x, y, g - 0.1, 0.1, 0.1, 3.7, 1, 0, L.plain, [48, 52, 56], 0.6); m.box(x, y, g + 3.6, 0.34, 0.34, 0.42, 1, 0, L.plain, [246, 238, 214], 1, 0.6); }
    for (const c of this.cars) {
      const m = bin(c.x, c.y), g = this.height(c.x, c.y), sun = this.sunlit(c.x, c.y, g + 1), dark = [34, 38, 44];
      for (const s of [-1.25, 1.25]) m.box(c.x + c.dx * s, c.y + c.dy * s, g, 0.62, 1.66, 0.6, c.dx, c.dy, L.plain, dark, 0);
      m.box(c.x, c.y, g + 0.28, 4.1, 1.7, 0.58, c.dx, c.dy, L.plain, c.color, sun, 0.96);
      m.box(c.x - c.dx * 0.2, c.y - c.dy * 0.2, g + 0.86, 2.4, 1.5, 0.52, c.dx, c.dy, L.plain, [58, 72, 82], sun, 0.72);
      m.box(c.x - c.dx * 0.2, c.y - c.dy * 0.2, g + 1.37, 1.72, 1.46, 0.05, c.dx, c.dy, L.plain, c.color, sun);
    }
    for (const id of this.city.canopies) for (const r of this.lines.filter((o) => o.id === id)) this.canopy(bin(...r.pts[0]), r);
    return [...bins.values()].map((m) => { const mesh = new THREE.Mesh(m.geometry(), this.material); mesh.matrixAutoUpdate = false; return mesh; });
  }

  // Fabric roof over a market lane. It is only overhead, so people can walk under it.
  canopy(m, r) {
    const w = r.w / 2 + 0.3, up = 5.6;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len, n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k < n; k++) {
        const pt = (s, side, z) => { const x = ax + dx * s, y = ay + dy * s; return [x - dy * side * w, y + dx * side * w, this.height(x, y) + z]; };
        const s0 = (k / n) * len, s1 = ((k + 1) / n) * len;
        for (const [a, za, b, zb] of [[-1, up, 0, up + 1.1], [0, up + 1.1, 1, up]]) {
          m.quad(pt(s0, a, za), pt(s1, a, za), pt(s1, b, zb), pt(s0, b, zb), L.cloth, [252, 250, 244], 0.9);
          m.quad(pt(s1, a, za), pt(s0, a, za), pt(s0, b, zb), pt(s1, b, zb), L.cloth, [246, 236, 214], 0.55);
        }
        const q = pt(s0, 0, up - 0.12); m.box(q[0], q[1], q[2], 0.09, w * 2, 0.09, dx, dy, L.plain, [96, 100, 104], 0.4);
      }
    }
  }

  // Ground is one painted image draped over the terrain, with building shadows already in it.
  ground() {
    const h = this.city.half, S = 4096, k = S / (2 * h), X = (x) => (x + h) * k, Y = (y) => (h - y) * k;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = S; const c = canvas.getContext('2d'), R = random('ground');
    const path = (p) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1])))); };
    const line = (r, w, style) => { path(r.pts); c.lineWidth = w * k; c.strokeStyle = style; c.lineCap = c.lineJoin = 'round'; c.stroke(); };
    const paving = '#cfc0a5', slabs = '#c4beb1';
    c.fillStyle = '#b8a98d'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { c.fillStyle = ['rgba(132,128,84,.10)', 'rgba(214,200,170,.14)', 'rgba(110,96,74,.08)'][i % 3]; c.beginPath(); c.arc(R() * S, R() * S, 4 + R() * 26, 0, 7); c.fill(); }
    for (const b of this.buildings) { path(b.pts); c.closePath(); c.lineWidth = 2.6 * k; c.lineJoin = 'round'; c.strokeStyle = slabs; c.stroke(); }
    for (const a of this.city.areas) { path(pairs(a.p)); c.fillStyle = { grass: '#7d8a4d', plaza: paving, parking: '#7c7d80' }[a.k]; c.fill();
      if (a.k === 'grass') { c.save(); c.clip(); for (let i = 0; i < 500; i++) { const q = a.p, j = 2 * Math.floor(R() * q.length / 2); c.fillStyle = i % 2 ? 'rgba(96,116,52,.3)' : 'rgba(158,156,92,.25)'; c.beginPath(); c.arc(X(q[j] / 100) + (R() - 0.5) * 500, Y(q[j + 1] / 100) + (R() - 0.5) * 500, 8 + R() * 20, 0, 7); c.fill(); } c.restore(); } }
    for (const r of this.lines) if (!r.walk) line(r, r.w + (r.k === 'service' ? 0.6 : 3.4), slabs);
    for (const r of this.lines) if (!r.walk) line(r, r.w + 0.35, '#d9d4c8');
    for (const r of this.lines) if (!r.walk) line(r, r.w, r.paved ? paving : '#6d6e73');
    for (const r of this.lines) if (['secondary', 'primary'].includes(r.k) && !r.paved) { c.setLineDash([2 * k, 3 * k]); line(r, 0.13, 'rgba(240,238,230,.75)'); c.setLineDash([]); }
    for (const r of this.lines) if (r.walk) line(r, r.w, r.k === 'path' ? '#c9b48f' : paving);
    for (const r of this.lines) if (r.k === 'steps') { c.setLineDash([0.12 * k, 0.28 * k]); c.lineCap = 'butt'; path(r.pts); c.lineWidth = r.w * k; c.strokeStyle = 'rgba(80,70,56,.4)'; c.stroke(); c.setLineDash([]); }
    for (let i = 0; i < 26000; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(20,20,30,.05)'; c.fillRect(R() * S, R() * S, 2 + R() * 8, 2 + R() * 8); }
    for (const [w, a] of [[1.6, 0.10], [0.8, 0.14]]) for (const b of this.buildings) { path(b.pts); c.closePath(); c.lineWidth = w * 2 * k; c.strokeStyle = `rgba(46,42,60,${a})`; c.stroke(); }
    // shadows
    const sc = document.createElement('canvas'); sc.width = sc.height = S / 2; const s = sc.getContext('2d'); s.scale(0.5, 0.5); s.fillStyle = '#2c2f52';
    const fill = (p) => { s.beginPath(); p.forEach((q, i) => (i ? s.lineTo(X(q[0]), Y(q[1])) : s.moveTo(X(q[0]), Y(q[1])))); s.closePath(); s.fill(); };
    const throwX = -SUN.x / Math.hypot(SUN.x, SUN.y) / SUN.tan, throwY = -SUN.y / Math.hypot(SUN.x, SUN.y) / SUN.tan;
    for (const b of this.buildings) { const t = b.top - b.base, move = (p) => [p[0] + throwX * t, p[1] + throwY * t]; fill(b.pts); fill(b.pts.map(move)); b.pts.forEach((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; fill([p, q, move(q), move(p)]); }); }
    const oval = (x, y, r) => { s.beginPath(); s.ellipse(X(x), Y(y), r * k, r * k, 0, 0, 7); s.fill(); };
    for (const [x, y, t] of this.trees) for (let i = 0; i < 4; i++) oval(x + throwX * t * (0.5 + i * 0.09), y + throwY * t * (0.5 + i * 0.09), t * 0.23);
    for (const q of this.cars) for (let i = -1; i <= 1; i++) oval(q.x + q.dx * i * 1.2 + throwX * 0.5, q.y + q.dy * i * 1.2 + throwY * 0.5, 1);
    c.globalAlpha = 0.46; c.drawImage(sc, 0, 0, S, S); c.globalAlpha = 1; sc.width = sc.height = 1;

    const mc = document.createElement('canvas'); mc.width = mc.height = 1024; const q = mc.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, 1024, 1024); q.scale(0.25, 0.25); q.lineCap = q.lineJoin = 'round';
    const trace = (p) => { q.beginPath(); p.forEach((o, i) => (i ? q.lineTo(X(o[0]), Y(o[1])) : q.moveTo(X(o[0]), Y(o[1])))); };
    q.strokeStyle = q.fillStyle = '#fff'; for (const b of this.buildings) { trace(b.pts); q.closePath(); q.lineWidth = 2.6 * k; q.stroke(); }
    for (const a of this.city.areas) { trace(pairs(a.p)); q.fillStyle = a.k === 'plaza' ? '#fff' : '#000'; q.fill(); }
    for (const [walk, w, on] of [[false, 3.4, true], [false, 0, false], [true, 0, true]]) for (const r of this.lines) if (r.walk === walk && r.k !== 'path') { trace(r.pts); q.lineWidth = (r.w + w) * k; q.strokeStyle = on || r.paved ? '#fff' : '#000'; q.stroke(); }
    const paved = new THREE.CanvasTexture(mc);
    const map = new THREE.CanvasTexture(canvas); map.anisotropy = 8; map.onUpdate = () => { canvas.width = canvas.height = 1; map.onUpdate = null; };
    const n = Math.round((2 * h) / 5), g = new THREE.PlaneGeometry(2 * h, 2 * h, n, n); g.rotateX(-Math.PI / 2);
    const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, this.height(p.getX(i), -p.getZ(i))); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { map: { value: map }, paved: { value: paved }, detail: this.material.uniforms.map, fog: this.material.uniforms.fog },
      vertexShader: 'out vec2 vUv; out vec2 vP; out float vFog; void main(){ vUv=uv; vP=position.xz; vec4 p=modelViewMatrix*vec4(position,1.); vFog=1.-exp(-max(0.,-p.z-40.)*.0032); gl_Position=projectionMatrix*p; }',
      fragmentShader: `precision mediump sampler2DArray; uniform sampler2D map; uniform sampler2D paved; uniform sampler2DArray detail; uniform vec3 fog; in vec2 vUv; in vec2 vP; in float vFog; out vec4 o;
        void main(){ float rough=.62+.46*texture(detail,vec3(vP*.7,${L.leaf}.)).r; float stones=.16+.92*texture(detail,vec3(vP*.42,${L.stone}.)).g;
          vec3 c=texture(map,vUv).rgb*mix(rough,stones,texture(paved,vUv).r)*vec3(1.14,1.10,1.04); o=vec4(mix(c,fog,vFog),1.); }`,
    }));
    mesh.matrixAutoUpdate = false; return mesh;
  }

  // Hazy land beyond the edge of the square.
  skirt() {
    const m = new Mesh(), h = this.city.half, N = 24, c = [168, 164, 122];
    for (let side = 0; side < 4; side++) for (let i = 0; i < N; i++) {
      const at = (t, out) => { const u = -h + (2 * h * t) / N, e = h * (out ? 5 : 1), v = out ? u * 5 : u, p = [[v, -e], [e, v], [-v, e], [-e, -v]][side]; return [...p, out ? -14 : this.height(...p)]; };
      m.quad(at(i, 1), at(i + 1, 1), at(i + 1, 0), at(i, 0), L.leaf, c, 0.6, 20, 40);
    }
    return new THREE.Mesh(m.geometry(), this.material);
  }

  // Shop names from map data, placed on the closest street front.
  signs() {
    const used = new Set(), list = [];
    for (const p of this.city.places) {
      let best = null, dist = 13;
      for (const b of this.buildings) for (const f of b.fronts || []) {
        if (f.len < 2.4) continue;
        const t = Math.max(1.2, Math.min(f.len - 1.2, (p.x - f.p[0]) * f.dx + (p.y - f.p[1]) * f.dy)), d = Math.hypot(p.x - f.p[0] - f.dx * t, p.y - f.p[1] - f.dy * t);
        const slot = `${b.id}${f.p}${Math.round(t / 3.2)}`; if (d < dist && !used.has(slot)) { dist = d; best = { f, t, slot }; }
      }
      if (best && list.length < 128) { used.add(best.slot); list.push({ ...best, n: p.n }); }
    }
    if (!list.length) return null;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 2048; const c = canvas.getContext('2d'), pos = [], uv = [], idx = [];
    const looks = [['#17414f', '#fff'], ['#f4efe4', '#2b2a28'], ['#7b2430', '#fff'], ['#2f5a3c', '#fff'], ['#f0c94b', '#2b2a28'], ['#26282c', '#f2ead6']];
    c.textAlign = 'center'; c.textBaseline = 'middle';
    list.forEach((s, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 64, [bg, ink] = looks[Math.floor(random(s.n)() * looks.length)];
      c.fillStyle = bg; c.fillRect(x, y, 512, 64); c.fillStyle = ink; c.font = '600 38px Commissioner, "Segoe UI", sans-serif'; c.fillText(s.n, x + 256, y + 34, 480);
      const w = Math.min(1.5, s.f.len / 2 - 0.1, 0.5 + s.n.length * 0.07), z = s.f.z + 2.98, f = s.f, o = pos.length / 3;
      for (const [a, b] of [[-w, 0], [w, 0], [w, 0.42], [-w, 0.42]]) { const e = s.t + a; pos.push(f.p[0] + f.dx * e + f.nx * 0.2, z + b, -(f.p[1] + f.dy * e + f.ny * 0.2)); }
      const u0 = x / 2048, v1 = 1 - y / 2048, v0 = 1 - (y + 64) / 2048; uv.push(u0, v0, u0 + 0.25, v0, u0 + 0.25, v1, u0, v1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const map = new THREE.CanvasTexture(canvas); map.anisotropy = 4;
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: '#e9e6e0' }));
  }

  // Push a walking circle out of walls and posts.
  collide(p, radius) {
    for (let pass = 0; pass < 2; pass++) {
      for (const [a, b] of this.walls.at(p.x, p.y)) {
        const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const ox = p.x - a[0] - dx * t, oy = p.y - a[1] - dy * t, d = Math.hypot(ox, oy);
        if (d < radius && d > 1e-6) { p.x += (ox / d) * (radius - d); p.y += (oy / d) * (radius - d); }
      }
      for (const [x, y, r] of this.posts.at(p.x, p.y)) { const ox = p.x - x, oy = p.y - y, d = Math.hypot(ox, oy); if (d < r + radius && d > 1e-6) { p.x += (ox / d) * (r + radius - d); p.y += (oy / d) * (r + radius - d); } }
    }
    const e = this.city.half - 25; p.x = Math.max(-e, Math.min(e, p.x)); p.y = Math.max(-e, Math.min(e, p.y));
  }
  blocked(x, y) { return !!this.buildingAt(x, y); }
}
