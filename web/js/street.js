// Finds the newest Street View photos around the walker and picks which ones to show.

export function loadGoogle(key) {
  return new Promise((ok, fail) => {
    window.farvoltaReady = ok;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?v=quarterly&loading=async&callback=farvoltaReady${key ? `&key=${encodeURIComponent(key)}` : ''}`;
    s.onerror = () => fail(new Error('Google Street View did not load. Check your connection or ad blocker.'));
    document.head.append(s);
  });
}

export class Street {
  constructor(walls) {
    this.walls = walls; this.service = new google.maps.StreetViewService(); this.seen = new Map(); this.asked = new Set();
    this.now = null; this.nextTo = []; this.busy = false; this.onPhoto = null;
  }
  async ask(request) { try { return (await this.service.getPanorama(request)).data; } catch { return null; } }
  // Google lists every photo ever taken at a spot. Make sure we hold the newest official one.
  async newest(data) {
    const shots = (data?.time || []).map((t) => ({ id: t.pano, when: +Object.values(t).find((v) => v instanceof Date) || 0 })).filter((t) => t.id && !/^(CAoS|AF1Q)/.test(t.id));
    const best = shots.sort((a, b) => b.when - a.when)[0];
    if (!best || best.id === data.location.pano || best.when <= Date.parse(`${data.imageDate}-01`)) return data;
    return (await this.ask({ pano: best.id })) || data;
  }
  keep(data, community = false) {
    const spot = data?.location?.latLng?.toJSON?.(); if (!spot) return null; // a rejected key gives photos without a position
    const id = data.location.pano; if (this.seen.has(id)) return this.seen.get(id);
    const [x, y] = this.walls.toLocal(spot); if (community && this.walls.building(x, y)) return null; // taken inside a shop
    const photo = { id, x, y, community, date: data.imageDate || '', street: data.location.shortDescription || data.location.description || '', links: (data.links || []).map((l) => l.pano), by: data.copyright };
    if (!community) this.walls.walkable(x, y);
    this.seen.set(id, photo); return photo;
  }
  async near(x, y, radius) {
    const location = this.walls.toWorld(x, y), preference = 'nearest';
    const official = await this.ask({ location, radius, preference, sources: ['google'] });
    if (official) return this.keep(await this.newest(official));
    // Only where Google has nothing: photos by visitors, if they stand in the open.
    const other = await this.ask({ location, radius: Math.min(radius, 12), preference });
    const spot = other?.location?.latLng?.toJSON?.(); if (!spot) return null;
    const [ox, oy] = this.walls.toLocal(spot);
    return this.walls.building(ox, oy) ? null : this.keep(other, true);
  }

  // Look for photos around the walker. Each 4 m square is asked once.
  async scout(x, y) {
    const k = `${Math.round(x / 4)},${Math.round(y / 4)}`; if (this.busy || this.asked.has(k)) return;
    this.asked.add(k); this.busy = true; try { await this.near(x, y, 25); } finally { this.busy = false; }
  }
  show(photo) {
    this.now = photo;
    this.nextTo = photo.links.map((id) => this.seen.get(id)).filter(Boolean);
    for (const id of photo.links) if (!this.seen.has(id)) this.ask({ pano: id }).then(async (d) => { const p = d && this.keep(await this.newest(d), !/Google/.test(d.copyright || '')); if (p && this.now === photo && !this.nextTo.includes(p)) this.nextTo.push(p); });
    this.onPhoto?.(photo);
  }
  // Switch to the photo nearest to the walker, but never to one behind a building.
  follow(x, y, usable = () => true) {
    const far = (p) => Math.hypot(p.x - x, p.y - y); let best = this.now, d = far(best) - 0.8;
    for (const p of new Set([...this.nextTo, ...this.seen.values()])) { const e = far(p) + (p.community && !this.now.community ? 5 : 0); if (e < d && e < 30 && usable(p) && (this.nextTo.includes(p) || this.walls.clear(x, y, p.x, p.y))) { best = p; d = e; } }
    if (best !== this.now) this.show(best);
  }
  // How far from the current photo you may walk: halfway to the next one, or 14 m.
  reach(dx, dy) {
    let r = 14; for (const p of this.nextTo) { const a = p.x - this.now.x, b = p.y - this.now.y, l = Math.hypot(a, b); if (l > 1 && (a * dx + b * dy) / l > 0.5) r = Math.max(r, l / 2 + 3); }
    return Math.min(r, 45);
  }
  // The neighbour the walker is heading to, and how far along the way they are (0 at the current photo).
  ahead(x, y, usable) {
    let next = null, best = 0.02; const { now } = this;
    for (const p of this.nextTo) { const a = p.x - now.x, b = p.y - now.y, l = a * a + b * b, t = ((x - now.x) * a + (y - now.y) * b) / l; if (l > 1 && l < 1600 && t > best && usable(p)) { best = t; next = p; } }
    return next || this.nextTo.find(usable) || null;
  }
  // The next photo in the direction the walker looks.
  facing(x, y, heading) {
    const h = (heading * Math.PI) / 180; let next = null, best = 1e9; for (const p of new Set([...this.nextTo, ...this.seen.values()])) { const a = p.x - x, b = p.y - y, l = Math.hypot(a, b); if (p === this.now || p.community || l > 30 || (a * Math.sin(h) + b * Math.cos(h)) / (l || 1) < 0.6 || (l >= best)) continue; if (this.nextTo.includes(p) || this.walls.clear(x, y, p.x, p.y)) { best = l; next = p; } }
    return next;
  }
  // Where the picture is seen from. True up to 4 m beside the line between photos; beyond that it eases off,
  // because a photo taken too far away cannot show what the walker would see.
  eye(x, y) {
    let bx = this.now.x, by = this.now.y, d = Math.hypot(x - bx, y - by);
    for (const p of this.nextTo) { const a = p.x - this.now.x, b = p.y - this.now.y, t = Math.max(0, Math.min(1, ((x - this.now.x) * a + (y - this.now.y) * b) / (a * a + b * b || 1))), e = Math.hypot(x - this.now.x - a * t, y - this.now.y - b * t); if (e < d) { d = e; bx = this.now.x + a * t; by = this.now.y + b * t; } }
    if (d <= 4) return { x, y }; const k = (4 + 3 * (1 - Math.exp(-(d - 4) / 3))) / d; return { x: bx + (x - bx) * k, y: by + (y - by) * k };
  }
}
