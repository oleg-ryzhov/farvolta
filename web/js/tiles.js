// Google's Street View Tiles: the official way to get a full 360 degree photo for your own renderer.
// Tiles stay in memory only while they are on screen. Google does not allow storing them.
const API = 'https://tile.googleapis.com/v1', MONTHLY = 45000; // two people sharing a key stay under Google's 100,000 free tiles
export const FINE = 3, ROUGH = 1; // tile zoom levels: about 9 pixels per degree, and a quick preview

export class Tiles {
  constructor(key) { this.key = key; this.session = ''; this.running = 0; this.queue = []; this.month = `farvolta-tiles-${new Date().toISOString().slice(0, 7)}`; try { this.used = +localStorage.getItem(this.month) || 0; } catch { this.used = 0; } }
  get spent() { return this.used >= MONTHLY; }
  async open() {
    const r = await fetch(`${API}/createSession?key=${encodeURIComponent(this.key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mapType: 'streetview', language: 'en-US', region: 'US' }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message || `Error ${r.status}`);
    this.session = (await r.json()).session;
  }
  auth() { return `session=${encodeURIComponent(this.session)}&key=${encodeURIComponent(this.key)}`; }
  count() { this.used++; if (this.used % 10 === 0) try { localStorage.setItem(this.month, this.used); } catch { /* counted for this visit only */ } }
  // Direction, tilt and size of a photo.
  async about(id) { this.count(); const r = await fetch(`${API}/streetview/metadata?${this.auth()}&panoId=${encodeURIComponent(id)}`); if (!r.ok) throw new Error(`Photo details: ${r.status}`); return r.json(); }
  tile(id, z, x, y, wanted = () => true) {
    return new Promise((ok) => { this.queue.push({ url: `${API}/streetview/tiles/${z}/${x}/${y}?${this.auth()}&panoId=${encodeURIComponent(id)}`, ok, wanted }); this.next(); });
  }
  async next() {
    if (this.running >= 8 || !this.queue.length) return; const job = this.queue.shift(); if (!job.wanted() || this.spent) { job.ok(null); return this.next(); }
    this.running++; this.count();
    try { const r = await fetch(job.url); job.ok(r.ok ? await createImageBitmap(await r.blob()) : null); } catch { job.ok(null); } finally { this.running--; this.next(); }
  }
}
