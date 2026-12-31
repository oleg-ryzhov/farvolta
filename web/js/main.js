import { Walls } from './walls.js';
import { Street, loadGoogle } from './street.js';
import { Input } from './input.js';
import { Tiles } from './tiles.js';
import { Warp, CAMERA } from './warp.js';
import { Viewer } from './viewer.js';

const $ = (id) => document.getElementById(id);
const TOWNS = ['paphos', 'st-petersburg'], WALK = 3, RUN = 7, BODY = 0.35;
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); return true; } catch { return false; } } };

// A family link carries the key and the place after "#", which browsers never send to the web server.
const link = new URLSearchParams(location.hash.slice(1));
if (link.get('key')) { store.set('farvolta-key', link.get('key')); history.replaceState(null, '', location.pathname + location.search); }
const key = link.get('key') || store.get('farvolta-key');
$('key').value = key; $('noKey').hidden = !!key;
let rejected = false;
window.gm_authFailure = () => { rejected = true; if (key) { $('noKey').hidden = false; $('noKey').textContent = 'Google did not accept this key for Street View. Photos show in negative colours until it does.'; $('keyBox').open = true; } };

let warp = null, viewer = null, walls, street, me = { x: 0, y: 0 }, showWalls = false, ready = false, blocked = 0, frames = 0, since = 0;
const input = new Input($('touch')), say = (t) => { $('hint').textContent = t; };
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const towns = {};
async function town(id) {
  if (!towns[id]) { const r = await fetch(`towns/${id}.json`); if (!r.ok) throw new Error(`The town file did not load (${r.status}).`); towns[id] = new Walls(await r.json()); }
  return towns[id];
}
async function go(id, place) {
  $('go').disabled = true; $('go').textContent = 'Finding the newest photo…'; ready = false;
  const oldWalls = walls, old = street; walls = await town(id); street = new Street(walls);
  const [x, y] = walls.toLocal(place), photo = (await street.near(x, y, 40)) || (await street.near(x, y, 150));
  if (!photo) { street = old; walls = oldWalls || walls; throw new Error('There is no Street View photo at this place.'); }
  street.onPhoto = (p) => {
    const [yy, mm] = p.date.split('-'); $('street').textContent = p.street.replace(/^\d+\w?\s+/, '') || walls.town.name;
    $('date').textContent = `${mm ? `${months[mm - 1]} ` : ''}${yy || ''}${p.community ? ', visitor photo' : ''}`;
  };
  if (warp && !(await warp.load(photo, walls))) stopWarp('Google did not send this photo through the tile service.');
  street.show(photo); if (!warp) viewer.show(photo);
  me = { x: photo.x, y: photo.y }; input.heading = place.heading ?? 0; input.pitch = 0; ready = true;
  $('go').disabled = false; $('go').textContent = 'Start walking'; $('lead').textContent = LEAD;
}
const LEAD = $('lead').textContent;
const fail = (e) => { console.error(e); $('lead').textContent = e.message; ready = !!street?.now; $('go').disabled = !ready; $('go').textContent = ready ? 'Keep walking here' : 'Not ready'; };

// Without tiles the game still works, but the picture jumps from photo to photo.
function stopWarp(why) { warp = null; $('warp').hidden = $('credit').hidden = $('depthBox').hidden = true; viewer ??= new Viewer($('view')); if (street?.now) viewer.show(street.now); if (key && !rejected) { $('noKey').hidden = false; $('noKey').textContent = `Smooth movement is off. ${why}`; } }
const focal = () => (warp ? Math.max(innerHeight / 2, innerWidth * 0.412) : viewer.focal(innerWidth, innerHeight));
const drawable = (p) => !warp || !!warp.pictures.get(p.id)?.shown;
let credited = '';
function picture(dt) {
  const usual = street.now; street.follow(me.x, me.y, drawable);
  if (!warp) { if (street.now !== usual) viewer.show(street.now); viewer.aim(me, street.now, input.heading, input.pitch, dt); return; }
  if (warp.tiles.spent) { stopWarp('This browser used its share of free photo tiles for this month.'); return; }
  warp.load(street.now, walls); for (const p of street.nextTo) if (Math.hypot(p.x - me.x, p.y - me.y) < 25) warp.load(p, walls);
  let close = null, d = 9; for (const p of street.seen.values()) { const e = Math.hypot(p.x - me.x, p.y - me.y); if (e < d) { d = e; close = p; } } if (close) warp.load(close, walls);
  const eye = street.eye(me.x, me.y), off = Math.hypot(eye.x - street.now.x, eye.y - street.now.y);
  warp.draw(eye, input.heading, input.pitch, focal(), street.now, street.ahead(me.x, me.y, drawable), Math.min(1, off / 1.5), dt);
  const text = [...new Set((warp.showing || []).map((p) => p.credit))].filter(Boolean).join(', '); if (text !== credited) { credited = text; $('copyright').textContent = text; $('report').href = warp.showing[0].report || 'https://www.google.com/maps'; }
}

function walk(dt) {
  const [dx, dy, speed, run] = input.read(dt); blocked = Math.max(0, blocked - dt);
  if (speed) {
    const length = speed * (run ? RUN : WALK) * dt, steps = Math.ceil(length / 0.12), was = { ...me }; let hit = false;
    const away = (p) => Math.hypot(p.x - street.now.x, p.y - street.now.y);
    for (let i = 0; i < steps; i++) { me.x += (dx * length) / steps; me.y += (dy * length) / steps; hit = walls.collide(me, BODY) || hit; }
    const edge = away(me) > street.reach(dx, dy) && away(me) > away(was);
    if (edge || walls.building(me.x, me.y)) me = was;
    if (edge) { blocked = 0.6; say('No Street View photos further this way'); } else if (hit && Math.hypot(me.x - was.x, me.y - was.y) < length * 0.3) { blocked = 0.4; say('Something solid is in the way'); }
    street.scout(me.x + dx * 6, me.y + dy * 6); street.scout(me.x, me.y);
  }
  if (!blocked) say('');
  picture(dt);
}

// Optional check: draw the invisible shapes as lines over the photo.
const pen = $('lines').getContext('2d');
function drawWalls() {
  const w = innerWidth, h = innerHeight, c = $('lines'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } pen.clearRect(0, 0, w, h); if (!showWalls || warp) return;
  const { x, y } = street.now, H = (input.heading * Math.PI) / 180, P = (input.pitch * Math.PI) / 180, f = focal(), sh = Math.sin(H), ch = Math.cos(H), sp = Math.sin(P), cp = Math.cos(P);
  const eye = (px, py, z) => { const e = px - x, n = py - y, r = e * ch - n * sh, a = e * sh + n * ch, u = z - CAMERA; return [r, u * cp - a * sp, a * cp + u * sp]; };
  const line = (a, b) => { if (a[2] < 0.3 && b[2] < 0.3) return; if (a[2] < 0.3 || b[2] < 0.3) { const t = (0.3 - a[2]) / (b[2] - a[2]), m = a.map((v, i) => v + (b[i] - v) * t); if (a[2] < 0.3) a = m; else b = m; } pen.moveTo(w / 2 + (a[0] / a[2]) * f, h / 2 - (a[1] / a[2]) * f); pen.lineTo(w / 2 + (b[0] / b[2]) * f, h / 2 - (b[1] / b[2]) * f); };
  pen.beginPath();
  for (const s of walls.near(x, y, 50)) for (let i = 0; i < s.p.length; i += 2) {
    const j = i + 2 < s.p.length ? i + 2 : s.closed ? 0 : i, top = s.closed ? 3.5 : 1.2, a = eye(s.p[i], s.p[i + 1], 0), b = eye(s.p[j], s.p[j + 1], 0), A = eye(s.p[i], s.p[i + 1], top), B = eye(s.p[j], s.p[j + 1], top);
    line(a, A); line(a, b); line(A, B);
  }
  pen.lineWidth = 5; pen.strokeStyle = 'rgba(0,0,0,.45)'; pen.stroke(); pen.lineWidth = 2; pen.strokeStyle = '#ff4fa0'; pen.stroke();
}

const play = (on) => { if (on) { input.on = true; input.lock(); } else input.stop(); $('menu').hidden = on; $('hud').hidden = !on; $('touch').hidden = !on; };
$('go').addEventListener('click', () => { document.activeElement?.blur(); play(true); });
$('pause').addEventListener('click', () => play(false));
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.on) play(false); });
input.onKey = (c) => { if (c === 'KeyB') showWalls = !showWalls; if (c === 'Escape') play(false); };
$('place').addEventListener('change', () => { const [id, i] = $('place').value.split('/'); town(id).then((w) => go(id, w.town.places[i])).catch(fail); });
$('depth').addEventListener('input', () => { store.set('farvolta-depth', $('depth').value); if (warp) { warp.depth(+$('depth').value, walls); picture(0); } });
$('saveKey').addEventListener('click', () => { if (store.set('farvolta-key', $('key').value.trim())) location.reload(); else $('keyNote').textContent = 'This browser cannot save the key.'; });
$('family').addEventListener('click', async () => {
  const p = walls.toWorld(me.x, me.y), u = new URLSearchParams({ town: walls.town.id, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), heading: Math.round(input.heading) }); if (key) u.set('key', key);
  try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${u}`); $('keyNote').textContent = key ? 'Copied. The link contains your Google key, so send it only to family.' : 'Copied.'; } catch { $('keyNote').textContent = 'Your browser blocked copying.'; }
});

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (ready) { walk(dt); drawWalls(); }
  frames++; if (now - since > 500) { $('fps').textContent = `${Math.round((frames * 1000) / (now - since))} fps`; frames = 0; since = now; }
}

(async () => {
  for (const id of TOWNS) fetch(`towns/${id}.places.json`).then((r) => r.json()).then((t) => { const g = document.createElement('optgroup'); g.label = t.name; g.dataset.order = TOWNS.indexOf(id); t.places.forEach((p, i) => g.append(new Option(p.name, `${id}/${i}`))); const after = [...$('place').children].find((o) => +o.dataset.order > +g.dataset.order); $('place').insertBefore(g, after || null); $('place').selectedIndex = 0; });
  const id = TOWNS.includes(link.get('town')) ? link.get('town') : TOWNS[0];
  const tiles = key ? new Tiles(key) : null;
  const [w, , trouble] = await Promise.all([town(id), loadGoogle(key), tiles ? tiles.open().then(() => '', (e) => e.message) : 'none']); await google.maps.importLibrary('streetView');
  if (trouble || tiles.spent) stopWarp(trouble ? `Google's tile service said: ${trouble} Turn on the Map Tiles API for your key.` : 'This browser used its share of free photo tiles for this month.');
  else { try { warp = new Warp($('warp'), tiles); warp.setback = +(store.get('farvolta-depth') || 1.5); $('depth').value = warp.setback; $('warp').hidden = $('credit').hidden = $('depthBox').hidden = false; } catch (e) { stopWarp(e.message); } }
  const at = link.get('lat') ? { lat: +link.get('lat'), lng: +link.get('lng'), heading: +link.get('heading') || 0 } : w.town.places[0];
  await go(id, at); requestAnimationFrame(loop);
  window.farvolta = { get me() { return me; }, set me(v) { me = v; }, get street() { return street; }, get walls() { return walls; }, get warp() { return warp; }, input, walk, set showWalls(v) { showWalls = v; }, get rejected() { return rejected; } };
})().catch(fail);
