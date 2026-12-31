import { Walls } from './walls.js';
import { Street, loadGoogle } from './street.js';
import { Input } from './input.js';
import { Tiles } from './tiles.js';
import { Warp, CAMERA } from './warp.js';
import { Viewer } from './viewer.js';
import { Together } from './together.js';
import { drawPerson, drawTag } from './people.js';

const $ = (id) => document.getElementById(id);
const TOWNS = ['paphos', 'st-petersburg'], WALK = 3, RUN = 7, BODY = 0.35, GAP = 3.2;
const POWER = { light: { lines: 640, fps: 30 }, sharp: { lines: 1080, fps: 60 } }; // 640 lines already shows every detail of the photo tiles
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); return true; } catch { return false; } } };

// An invite link carries the room, the key and the place after "#", which browsers never send to the web server.
const link = new URLSearchParams(location.hash.slice(1));
if (link.get('key')) store.set('farvolta-key', link.get('key'));
if (link.size) history.replaceState(null, '', location.pathname + location.search);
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
function stopWarp(why) { warp = null; $('warp').hidden = $('credit').hidden = $('depthBox').hidden = true; viewer ??= new Viewer($('view'), !key); applyPower(); if (street?.now) viewer.show(street.now); if (key && !rejected) { $('noKey').hidden = false; $('noKey').textContent = `Smooth movement is off. ${why}`; } }
const focal = () => (warp ? Math.max(innerHeight / 2, innerWidth * 0.412) : viewer.focal(innerWidth, innerHeight));
const drawable = (p) => !warp || !!warp.pictures.get(p.id)?.shown;
let credited = '';
function picture(dt) {
  const usual = street.now; street.follow(me.x, me.y, drawable);
  if (!warp) { if (street.now !== usual) viewer.show(street.now); viewer.aim(me, street.now, input.heading, input.pitch, dt); viewer.prepare(street.facing(me.x, me.y, input.heading), input.heading); return; }
  if (warp.tiles.spent) { stopWarp('This browser used its share of free photo tiles for this month.'); return; }
  warp.load(street.now, walls); for (const p of street.nextTo) if (Math.hypot(p.x - me.x, p.y - me.y) < 25) warp.load(p, walls);
  let close = null, d = 9; for (const p of street.seen.values()) { const e = Math.hypot(p.x - me.x, p.y - me.y); if (e < d) { d = e; close = p; } } if (close) warp.load(close, walls);
  const eye = street.eye(me.x, me.y), off = Math.hypot(eye.x - street.now.x, eye.y - street.now.y);
  warp.draw(eye, input.heading, input.pitch, focal(), street.now, street.ahead(me.x, me.y, drawable), Math.min(1, off / 1.5), dt);
  const text = [...new Set((warp.showing || []).map((p) => p.credit))].filter(Boolean).join(', '); if (text !== credited) { credited = text; $('copyright').textContent = text; $('report').href = warp.showing[0].report || 'https://www.google.com/maps'; }
}

function walk(dt) {
  const [dx, dy, speed, run] = input.read(dt); blocked = Math.max(0, blocked - dt);
  if (leader) trailAfter(dt); else if (speed && !meeting) {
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

// Everything drawn over the photo: the other walkers, and the invisible shapes as lines if asked for.
const pen = $('lines').getContext('2d');
function overlay(dt, now) {
  const w = innerWidth, h = innerHeight, c = $('lines'), busy = (showWalls && !warp) || friends.people.size > 0; if (c.hidden === busy) c.hidden = !busy; if (!busy) return; // an empty layer still costs graphics power
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } pen.clearRect(0, 0, w, h);
  const { x, y } = warp ? street.eye(me.x, me.y) : street.now, slope = warp?.main?.slope || [0, 0], H = (input.heading * Math.PI) / 180, P = (input.pitch * Math.PI) / 180, f = focal(), sh = Math.sin(H), ch = Math.cos(H), sp = Math.sin(P), cp = Math.cos(P);
  const eye = (px, py, z) => { const e = px - x, n = py - y, r = e * ch - n * sh, a = e * sh + n * ch, u = z - CAMERA + slope[0] * e + slope[1] * n; return [r, u * cp - a * sp, a * cp + u * sp]; };
  pen.save(); pen.beginPath(); pen.rect(0, 0, w, h - 26); pen.clip(); // Google's credits stay free
  if (showWalls && !warp) {
    const line = (a, b) => { if (a[2] < 0.3 && b[2] < 0.3) return; if (a[2] < 0.3 || b[2] < 0.3) { const t = (0.3 - a[2]) / (b[2] - a[2]), m = a.map((v, i) => v + (b[i] - v) * t); if (a[2] < 0.3) a = m; else b = m; } pen.moveTo(w / 2 + (a[0] / a[2]) * f, h / 2 - (a[1] / a[2]) * f); pen.lineTo(w / 2 + (b[0] / b[2]) * f, h / 2 - (b[1] / b[2]) * f); };
    pen.beginPath();
    for (const s of walls.near(x, y, 50)) for (let i = 0; i < s.p.length; i += 2) {
      const j = i + 2 < s.p.length ? i + 2 : s.closed ? 0 : i, top = s.closed ? 3.5 : 1.2, a = eye(s.p[i], s.p[i + 1], 0), b = eye(s.p[j], s.p[j + 1], 0), A = eye(s.p[i], s.p[i + 1], top), B = eye(s.p[j], s.p[j + 1], top);
      line(a, A); line(a, b); line(A, B);
    }
    pen.lineWidth = 5; pen.strokeStyle = 'rgba(0,0,0,.45)'; pen.stroke(); pen.lineWidth = 2; pen.strokeStyle = '#ff4fa0'; pen.stroke();
  }
  const project = (px, py, z) => { const q = eye(px, py, z); return q[2] < 0.3 ? null : [w / 2 + (q[0] / q[2]) * f, h / 2 - (q[1] / q[2]) * f, q[2]]; }, here = [...friends.people.values()].filter((p) => p.x !== undefined && p.town === walls.town.id);
  for (const p of here.sort((a, b) => Math.hypot(b.x - x, b.y - y) - Math.hypot(a.x - x, a.y - y))) {
    const hidden = !walls.clear(x, y, p.x, p.y), top = hidden || Math.hypot(p.x - x, p.y - y) > 90 ? project(p.x, p.y, 1.95) : drawPerson(pen, project, p, now); if (top) drawTag(pen, top, p, Math.hypot(p.x - me.x, p.y - me.y), hidden);
  }
  pen.restore();
}

// ---------- walking together ----------
const friends = new Together(TOWNS); let leader = '', trail = [], meeting = false, waveUntil = 0, firstMeeting = false;
const near = (p) => p.town === walls.town.id && Math.hypot(p.x - me.x, p.y - me.y) < 30, closest = () => friends.guide || [...friends.people.values()].filter((p) => p.x !== undefined).sort((a, b) => (b.town === walls.town.id) - (a.town === walls.town.id) || Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
// Glide the others to where their computers say they are.
function movePeople(dt) {
  for (const p of friends.people.values()) {
    if (p.town !== walls.town.id) { p.x = p.y = 0; p.frame = ''; continue; } const [tx, ty] = walls.toLocal(p);
    if (p.frame !== walls.town.id || Math.hypot(tx - p.x, ty - p.y) > 15) { p.frame = walls.town.id; p.x = tx; p.y = ty; p.heading = p.h; p.speed = 0; showPeople(); }
    const k = Math.min(1, dt * 9), dx = (tx - p.x) * k, dy = (ty - p.y) * k, step = Math.hypot(dx, dy); p.x += dx; p.y += dy; p.away = performance.now() - p.seen > 5000; p.stride += step; p.speed += ((dt ? step / dt : 0) - p.speed) * Math.min(1, dt * 6); p.heading += ((((p.h - p.heading) % 360) + 540) % 360 - 180) * k;
    if (p.id === leader) { const l = trail[trail.length - 1]; if (!l || Math.hypot(p.x - l[0], p.y - l[1]) > 0.35) trail.push([p.x, p.y]); }
  }
}
// A free spot a few steps from someone: behind them if possible.
function beside(x, y, heading) {
  for (const r of [GAP, 2.2, 1.4]) for (const a of [180, 150, 210, 120, 240, 90, 270, 0]) { const t = ((heading + a) * Math.PI) / 180, q = { x: x + Math.sin(t) * r, y: y + Math.cos(t) * r }; if (!walls.building(q.x, q.y) && walls.clear(x, y, q.x, q.y) && !walls.collide({ ...q }, BODY)) return q; }
  return null;
}
async function meet(p) {
  if (meeting || !p) return; meeting = true; const { heading } = input; trail = [];
  try { await go(p.town, { lat: p.lat, lng: p.lng, heading }); if (friends.people.has(p.id)) { const [x, y] = walls.toLocal(p); if (Math.hypot(x - me.x, y - me.y) < 14) me = beside(x, y, p.h) || me; } } catch (e) { say(e.message); ready = true; } finally { meeting = false; showPeople(); }
}
function follow(id) { leader = id; trail = []; const p = friends.people.get(id); if (p && (!near(p) || !walls.clear(me.x, me.y, p.x, p.y))) meet(p); showPeople(); }
// Walk exactly where the leader walked, so walls never get in the way. Only looking around is left to do.
function trailAfter(dt) {
  const p = friends.people.get(leader); if (!p) { leader = ''; showPeople(); return; } if (meeting) return;
  if (p.frame !== walls.town.id || !near(p)) { meet(p); return; }
  let left = Math.min(9, Math.max(3.2, Math.hypot(p.x - me.x, p.y - me.y) * 1.3)) * dt;
  while (left > 0 && trail.length && Math.hypot(p.x - me.x, p.y - me.y) > GAP) { const [x, y] = trail[0], d = Math.hypot(x - me.x, y - me.y); if (d <= left) { me = { x, y }; trail.shift(); left -= d; } else { me = { x: me.x + ((x - me.x) / d) * left, y: me.y + ((y - me.y) / d) * left }; left = 0; } }
  street.scout(me.x, me.y); street.scout(p.x, p.y);
}
const STATES = { off: '', opening: 'Opening your room…', joining: 'Joining…', waiting: 'Waiting for the person who invited you. Keep this page open.', trouble: 'The connection service does not answer. Trying again…' };
function showPeople() {
  const list = [...friends.people.values()], on = friends.state !== 'off', p = leader ? friends.people.get(leader) : closest();
  $('party').textContent = friends.state === 'open' ? (list.length ? `With you: ${list.map((q) => q.name).join(', ')}` : 'Your room is open. Nobody has joined yet.') : STATES[friends.state]; $('leave').hidden = !on; $('invite').textContent = friends.hub ? 'Copy the invite link again' : 'Invite someone'; $('invite').hidden = on && !friends.hub;
  $('buttons').hidden = !p; if (!p) return; $('follow').textContent = leader ? `Walk on my own (F)` : `Follow ${p.name} (F)`; $('meet').textContent = `Go to ${p.name} (J)`; $('meet').hidden = !!leader;
}
friends.onChange = () => { if (leader && !friends.people.has(leader)) leader = ''; showPeople(); };
setInterval(() => {
  if (!ready || !friends.links.size) return; const at = walls.toWorld(me.x, me.y); friends.send({ lat: at.lat, lng: at.lng, h: input.heading, town: walls.town.id, name: $('name').value, wave: performance.now() < waveUntil });
  if (firstMeeting) { const p = closest(); if (p) { firstMeeting = false; if (!near(p)) meet(p); } } // a guest starts beside the person who invited them
}, 80);
addEventListener('pagehide', () => friends.goodbye());
const toggleFollow = () => { if (leader) { leader = ''; showPeople(); } else { const p = closest(); if (p) follow(p.id); } }, wave = () => { waveUntil = performance.now() + 2500; };
$('follow').addEventListener('click', toggleFollow); $('meet').addEventListener('click', () => meet(closest())); $('wave').addEventListener('click', wave);
$('name').value = store.get('farvolta-name'); $('name').addEventListener('change', () => store.set('farvolta-name', $('name').value.trim()));
const session = { get: () => { try { return sessionStorage.getItem('farvolta-room') || ''; } catch { return ''; } }, set: (v) => { try { v ? sessionStorage.setItem('farvolta-room', v) : sessionStorage.removeItem('farvolta-room'); } catch { /* a reload will then close the room */ } } };
$('leave').addEventListener('click', () => { friends.leave(); leader = ''; session.set(''); $('inviteNote').textContent = ''; });
$('invite').addEventListener('click', async () => {
  try { if (!friends.hub) { await friends.host(); session.set(`host ${friends.room}`); } } catch (e) { friends.leave(); $('inviteNote').textContent = e.message; return; }
  const p = walls.toWorld(me.x, me.y), u = new URLSearchParams({ room: friends.room, town: walls.town.id, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), heading: Math.round(input.heading) }); if (key) u.set('key', key); const url = `${location.origin}${location.pathname}#${u}`;
  try { await navigator.clipboard.writeText(url); $('inviteNote').textContent = `Invite link copied. ${key ? 'It contains your Google key, so send it only to family.' : 'Send it to one person or several.'}`; $('inviteLink').hidden = true; } catch { $('inviteNote').textContent = 'Copy this link and send it:'; $('inviteLink').hidden = false; $('inviteLink').value = url; $('inviteLink').select(); }
});

const play = (on) => { if (on) { input.on = true; input.lock(); } else input.stop(); $('menu').hidden = on; $('hud').hidden = !on; $('touch').hidden = !on; };
$('go').addEventListener('click', () => { document.activeElement?.blur(); play(true); });
$('pause').addEventListener('click', () => play(false));
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.on) play(false); });
input.onKey = (c) => { if (c === 'KeyB') showWalls = !showWalls; if (c === 'KeyF') toggleFollow(); if (c === 'KeyG') wave(); if (c === 'KeyJ' && !leader) meet(closest()); if (c === 'Escape') play(false); };
$('place').addEventListener('change', () => { const [id, i] = $('place').value.split('/'); town(id).then((w) => go(id, w.town.places[i])).catch(fail); });
$('depth').addEventListener('input', () => { store.set('farvolta-depth', $('depth').value); if (warp) { warp.depth(+$('depth').value, walls); picture(0); } });
$('saveKey').addEventListener('click', () => { if (store.set('farvolta-key', $('key').value.trim())) location.reload(); else $('keyNote').textContent = 'This browser cannot save the key.'; });

// Light draws 30 pictures a second. If the computer still cannot keep up, the picture gets coarser, not slower.
let power = POWER[store.get('farvolta-power')] || POWER.light, coarse = 1, slow = 0;
function applyPower() { const lines = Math.round(power.lines * coarse); if (warp) warp.lines = lines; if (viewer) { viewer.lines = lines; viewer.fit(); } }
$('power').value = power === POWER.sharp ? 'sharp' : 'light';
$('power').addEventListener('change', () => { store.set('farvolta-power', $('power').value); power = POWER[$('power').value]; coarse = 1; applyPower(); });

let last = performance.now(), pose = '';
function loop(now) {
  requestAnimationFrame(loop); if (now - last < 1000 / power.fps - 5) return; const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (ready) { movePeople(dt); walk(dt); if (ready) overlay(dt, now); }
  frames++; if (now - since < 1000) return; const fps = Math.round((frames * 1000) / (now - since)), was = pose; frames = 0; since = now; if ($('fps').textContent !== `${fps} fps`) $('fps').textContent = `${fps} fps`;
  pose = `${me.x},${me.y},${input.heading}`; slow = input.on && pose !== was && fps < power.fps * 0.7 ? slow + 1 : 0; if (slow >= 3 && coarse > 0.65) { slow = 0; coarse *= 0.85; applyPower(); }
}

(async () => {
  for (const id of TOWNS) fetch(`towns/${id}.places.json`).then((r) => r.json()).then((t) => { const g = document.createElement('optgroup'); g.label = t.name; g.dataset.order = TOWNS.indexOf(id); t.places.forEach((p, i) => g.append(new Option(p.name, `${id}/${i}`))); const after = [...$('place').children].find((o) => +o.dataset.order > +g.dataset.order); $('place').insertBefore(g, after || null); $('place').selectedIndex = 0; });
  const id = TOWNS.includes(link.get('town')) ? link.get('town') : TOWNS[0];
  const tiles = key ? new Tiles(key) : null;
  const [w, , trouble] = await Promise.all([town(id), loadGoogle(key), tiles ? tiles.open().then(() => '', (e) => e.message) : 'none']); await google.maps.importLibrary('streetView');
  if (trouble || tiles.spent) stopWarp(trouble ? `Google's tile service said: ${trouble} Turn on the Map Tiles API for your key.` : 'This browser used its share of free photo tiles for this month.');
  else { try { warp = new Warp($('warp'), tiles); warp.setback = +(store.get('farvolta-depth') || 1.5); applyPower(); $('depth').value = warp.setback; $('warp').hidden = $('credit').hidden = $('depthBox').hidden = false; } catch (e) { stopWarp(e.message); } }
  const at = link.get('lat') ? { lat: +link.get('lat'), lng: +link.get('lng'), heading: +link.get('heading') || 0 } : w.town.places[0];
  await go(id, at); requestAnimationFrame(loop);
  // Opened from an invite, or reloaded while in a room.
  const kept = session.get().split(' '), room = /^[a-z0-9]{12}$/.test(link.get('room') || '') ? link.get('room') : ''; showPeople();
  if (room) { session.set(`join ${room}`); firstMeeting = true; friends.join(room).catch((e) => { $('party').textContent = e.message; }); } else if (kept[0] === 'host') friends.host(kept[1]).catch(() => {}); else if (kept[0] === 'join') { firstMeeting = true; friends.join(kept[1]).catch(() => {}); }
  window.farvolta = { friends, get leader() { return leader; }, get me() { return me; }, set me(v) { me = v; }, get street() { return street; }, get walls() { return walls; }, get warp() { return warp; }, input, walk, set showWalls(v) { showWalls = v; }, get rejected() { return rejected; } };
})().catch(fail);
