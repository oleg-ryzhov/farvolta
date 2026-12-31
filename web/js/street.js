// Google's own Street View viewer. It draws every photo untouched, with Google's credits.
// This file only decides which photo is showing and where the camera points.
const WIDE = 0.72, SCENE = 18; // resting zoom; typical distance in metres to what you look at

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
  constructor(element, walls) {
    this.walls = walls; this.service = new google.maps.StreetViewService(); this.seen = new Map(); this.asked = new Set();
    this.now = null; this.nextTo = []; this.busy = false; this.lastPov = ''; this.element = element; this.zoom = WIDE; this.onPhoto = null;
  }
  // One viewer for the whole visit: Google bills per viewer opened, not per step.
  open(photo) {
    this.view = new google.maps.StreetViewPanorama(this.element, { pano: photo.id, visible: true, disableDefaultUI: true, linksControl: false, clickToGo: false, scrollwheel: false, disableDoubleClickZoom: true, motionTracking: false, motionTrackingControl: false, showRoadLabels: false });
    this.show(photo);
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
    const [x, y] = this.walls.toLocal(spot);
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
    this.now = photo; if (this.view && this.view.getPano() !== photo.id) this.view.setPano(photo.id);
    this.nextTo = photo.links.map((id) => this.seen.get(id)).filter(Boolean);
    for (const id of photo.links) if (!this.seen.has(id)) this.ask({ pano: id }).then(async (d) => { const p = d && this.keep(await this.newest(d), !/Google/.test(d.copyright || '')); if (p && this.now === photo && !this.nextTo.includes(p)) this.nextTo.push(p); });
    this.onPhoto?.(photo);
  }
  // Switch to the photo nearest to the walker, but never to one behind a building.
  follow(x, y) {
    const far = (p) => Math.hypot(p.x - x, p.y - y); let best = this.now, d = far(best) - 0.8;
    for (const p of new Set([...this.nextTo, ...this.seen.values()])) { const e = far(p) + (p.community && !this.now.community ? 5 : 0); if (e < d && e < 30 && (this.nextTo.includes(p) || this.walls.clear(x, y, p.x, p.y))) { best = p; d = e; } }
    if (best !== this.now) this.show(best);
  }
  // How far from the current photo you may walk: halfway to the next one, or 14 m.
  reach(dx, dy) {
    let r = 14; for (const p of this.nextTo) { const a = p.x - this.now.x, b = p.y - this.now.y, l = Math.hypot(a, b); if (l > 1 && (a * dx + b * dy) / l > 0.5) r = Math.max(r, l / 2 + 3); }
    return Math.min(r, 45);
  }
  // Between two photos Google's own zoom leans in or out, so every step moves the picture.
  aim(x, y, heading, pitch, dt) {
    const h = (heading * Math.PI) / 180, ahead = (x - this.now.x) * Math.sin(h) + (y - this.now.y) * Math.cos(h);
    const want = WIDE + Math.log2(SCENE / (SCENE - Math.max(-9, Math.min(7, ahead)))); this.zoom += (want - this.zoom) * Math.min(1, dt * 9);
    const pov = `${heading.toFixed(2)},${pitch.toFixed(2)},${this.zoom.toFixed(3)}`; if (pov === this.lastPov) return;
    this.lastPov = pov; this.view.setPov({ heading, pitch }); this.view.setZoom(this.zoom);
  }
  focal(w, h) { return Math.max(h / 2, (w / 2) * 2 ** (this.zoom - 1)); }
}
