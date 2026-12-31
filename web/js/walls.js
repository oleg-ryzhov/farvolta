// The invisible part: solid shapes from open map data. Metres, x = east, y = north.
const CELL = 20;
const inside = (p, x, y) => {
  let ok = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) ok = !ok;
  return ok;
};
const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

export class Walls {
  constructor(town) {
    this.town = town; this.cells = new Map(); this.open = new Set();
    const unpack = (flat) => { const o = new Float32Array(flat.length); let x = 0, y = 0; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; o[i] = x / 10; o[i + 1] = y / 10; } return o; };
    for (const f of town.buildings) this.add({ p: unpack(f), closed: true });
    for (const f of town.lines) this.add({ p: unpack(f), closed: false });
    for (const [x, y] of town.trees) this.add({ p: new Float32Array([x / 10, y / 10]), post: 0.3 });
  }
  add(s) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < s.p.length; i += 2) { x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]); y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]); }
    for (let i = Math.floor((x0 - 1) / CELL); i <= Math.floor((x1 + 1) / CELL); i++) for (let j = Math.floor((y0 - 1) / CELL); j <= Math.floor((y1 + 1) / CELL); j++) {
      const k = i * 65536 + j, c = this.cells.get(k); if (c) c.push(s); else this.cells.set(k, [s]);
    }
  }
  at(x, y) { return this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(y / CELL)) || []; }
  near(x, y, r) { const o = new Set(); for (let a = x - r; a <= x + r + CELL; a += CELL) for (let b = y - r; b <= y + r + CELL; b += CELL) for (const s of this.at(a, b)) if (!this.open.has(s)) o.add(s); return o; }

  toLocal({ lat, lng }) { return [(lng - this.town.lng) * this.town.kx, (lat - this.town.lat) * this.town.ky]; }
  toWorld(x, y) { return { lat: this.town.lat + y / this.town.ky, lng: this.town.lng + x / this.town.kx }; }

  building(x, y) { return this.at(x, y).find((s) => s.closed && !this.open.has(s) && inside(s.p, x, y)); }
  // A street photo was taken here, so this cannot be solid: an arcade, a passage or an imprecise outline.
  walkable(x, y) { const b = this.building(x, y); if (b) this.open.add(b); }

  // Can you see from a to b without a building in between?
  clear(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay), seen = new Set();
    for (let t = 0; t <= d + 10; t += 10) { const k = Math.min(1, t / (d || 1)); for (const s of this.at(ax + (bx - ax) * k, ay + (by - ay) * k)) if (s.closed && !this.open.has(s)) seen.add(s); }
    for (const { p } of seen) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (cross(ax, ay, bx, by, p[j], p[j + 1]) > 0 !== cross(ax, ay, bx, by, p[i], p[i + 1]) > 0 && cross(p[j], p[j + 1], p[i], p[i + 1], ax, ay) > 0 !== cross(p[j], p[j + 1], p[i], p[i + 1], bx, by) > 0) return false;
    return true;
  }

  // Push a walking circle out of everything solid.
  collide(q, radius) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) for (const s of this.at(q.x, q.y)) {
      if (this.open.has(s)) continue;
      const p = s.p, r = radius + (s.post || 0);
      for (let i = 0; i < p.length; i += 2) {
        const j = i + 2 < p.length ? i + 2 : s.closed ? 0 : i; if (j === i && !s.post) break;
        const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], t = Math.max(0, Math.min(1, ((q.x - p[i]) * dx + (q.y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
        const ox = q.x - p[i] - dx * t, oy = q.y - p[i + 1] - dy * t, d = Math.hypot(ox, oy);
        if (d < r && d > 1e-6) { q.x += (ox / d) * (r - d); q.y += (oy / d) * (r - d); hit = true; }
      }
    }
    return hit;
  }
}
