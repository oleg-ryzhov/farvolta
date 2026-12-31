// Walking together. Browsers connect directly to each other; the free PeerJS service only introduces them.
// The person who invites is the hub: guests send to the hub, and the hub passes it on.
const MAX = 7, GONE = 90000;
const code = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const number = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

// Everything that arrives comes from another computer, so check it before use.
export function clean(m, towns) {
  if (!m || typeof m !== 'object') return null; const lat = number(m.lat, -90, 90), lng = number(m.lng, -180, 180), h = number(m.h, -720, 720);
  if (lat === null || lng === null || h === null || !towns.includes(m.town)) return null;
  return { lat, lng, h, town: m.town, name: String(m.name ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 16) || 'Guest', wave: m.wave === true };
}

export class Together {
  constructor(towns) { this.towns = towns; this.people = new Map(); this.links = new Map(); this.room = ''; this.hub = false; this.state = 'off'; this.onChange = () => {}; this.colors = 0; this.turn = 0; }
  // For a guest: the person who invited them, wherever they are.
  get guide() { return this.hub ? null : this.people.get(`farvolta-${this.room}`); }
  set(state) { if (this.state !== state) { this.state = state; this.onChange(); } }
  async library() { if (window.Peer) return; await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = ok; s.onerror = () => no(new Error('The connection library did not load.')); document.head.append(s); }); }

  async host(room = code()) { this.room = room; this.hub = true; this.set('opening'); await this.library(); this.start(`farvolta-${room}`); return room; }
  async join(room) { this.room = room; this.hub = false; this.set('joining'); await this.library(); this.start(`farvolta-${code()}`); }
  leave() { this.turn++; clearTimeout(this.timer); this.peer?.destroy(); this.peer = null; this.links.clear(); this.people.clear(); this.room = ''; this.hub = false; this.set('off'); this.onChange(); }

  start(id) {
    const turn = ++this.turn, mine = () => turn === this.turn, again = (ms) => { if (!mine()) return; clearTimeout(this.timer); this.timer = setTimeout(() => { if (mine()) { this.peer?.destroy(); this.links.clear(); this.start(id); } }, ms); };
    const peer = (this.peer = new window.Peer(id, { debug: 0 }));
    peer.on('open', () => { if (!mine()) return; if (this.hub) this.set('open'); else this.call(again, mine); });
    peer.on('connection', (c) => { if (!mine() || !this.hub || this.links.size >= MAX) { c.on('open', () => c.close()); return; } this.wire(c, mine); });
    // Losing the introduction service does not cut people who are already connected.
    peer.on('disconnected', () => { if (mine() && !peer.destroyed) setTimeout(() => { if (mine() && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000); });
    peer.on('error', (e) => { if (!mine()) return; if (e.type === 'peer-unavailable') { this.set('waiting'); again(4000); } else if (!this.links.size) { this.set('trouble'); again(5000); } });
  }
  call(again, mine) { const c = this.peer.connect(`farvolta-${this.room}`, { serialization: 'json', reliable: false }); this.wire(c, mine, again); clearTimeout(this.timer); this.timer = setTimeout(() => { if (mine() && !c.open) { this.set('waiting'); again(0); } }, 15000); }
  wire(c, mine, again) {
    c.on('open', () => { if (!mine()) return; clearTimeout(this.timer); this.links.set(c.peer, c); this.set('open'); this.onChange(); });
    c.on('data', (m) => { if (mine()) this.receive(c.peer, m); });
    const end = () => { if (!mine() || this.links.get(c.peer) !== c) return; this.links.delete(c.peer); if (this.hub) { this.drop(c.peer); this.pass({ from: c.peer, bye: true }); } else { this.people.clear(); this.set('waiting'); again?.(3000); } this.onChange(); };
    c.on('close', end); c.on('error', end);
  }
  receive(from, m) {
    if (!m || typeof m !== 'object') return; let who = from;
    if (this.hub && m.bye === true) { this.drop(from); this.pass({ from, bye: true }, from); return; }
    if (this.hub) { const ok = clean(m, this.towns); if (!ok) return; this.pass({ from, ...ok }, from); } else if (typeof m.from === 'string' && m.from !== this.peer?.id) who = m.from.slice(0, 60); else if (m.from) return;
    if (m.bye === true && !this.hub) { this.drop(who); return; }
    const ok = clean(m, this.towns); if (!ok) return; let p = this.people.get(who);
    if (!p) { if (this.people.size >= MAX + 1) return; p = { id: who, color: this.colors++ % 6, stride: 0 }; this.people.set(who, p); }
    const fresh = p.name !== ok.name || !p.seen; Object.assign(p, ok, { seen: performance.now() }); if (fresh) this.onChange();
  }
  drop(id) { if (this.people.delete(id)) this.onChange(); }
  pass(m, except = '') { for (const [id, c] of this.links) if (id !== except && c.open) c.send(m); }
  // Tell the others when this page closes, so nobody is left standing there.
  goodbye() { this.pass({ bye: true }); }
  send(state) { for (const [id, p] of this.people) if (performance.now() - p.seen > GONE) this.drop(id); this.pass(state); }
}
