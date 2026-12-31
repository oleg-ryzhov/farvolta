// Draws the other walkers as little box characters, over the photo and in the right perspective.
export const COLORS = ['#e0337f', '#1f8fa6', '#f0b429', '#6a55c9', '#3f9b57', '#e4682a'];
const SKIN = '#e9b993', HAIR = '#4a3226', LEGS = '#2b3f5c', SHOES = '#f4f1ea';
const shade = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).join()})`;
// Corners of each side of a box and how bright that side is.
const SIDES = [[[1, 3, 7, 5], 0.86], [[0, 4, 6, 2], 0.7], [[2, 6, 7, 3], 0.92], [[0, 1, 5, 4], 0.78], [[4, 5, 7, 6], 1.08], [[0, 2, 3, 1], 0.5]];

// project(x, y, z above ground) gives [screen x, screen y, distance] or null.
export function drawPerson(pen, project, p, t) {
  const h = (p.heading * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h), swing = Math.sin(p.stride * 4.2) * Math.min(1, p.speed / 2) * 0.5, wave = p.wave ? 1 : 0, faces = [];
  const at = (side, ahead, up) => project(p.x + c * side + s * ahead, p.y - s * side + c * ahead, up);
  // A box from its lower to its upper end. "lean" swings the lower end forward (legs, arms), "out" sideways.
  const box = (side, ahead, low, high, w, d, color, lean = 0, out = 0) => {
    const v = []; for (let i = 0; i < 8; i++) { const top = i & 4, q = at(side + (i & 1 ? w : -w) / 2 + (top ? 0 : out), ahead + (i & 2 ? d : -d) / 2 + (top ? 0 : lean), top ? high : low); if (!q) return; v.push(q); }
    for (const [k, light] of SIDES) { const [a, b, e, f] = k.map((i) => v[i]); if ((b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]) >= 0) continue; faces.push([(a[2] + b[2] + e[2] + f[2]) / 4, [a, b, e, f], shade(color, light)]); }
  };
  const shirt = COLORS[p.color]; const ground = []; for (let i = 0; i < 14; i++) { const q = at(Math.cos((i / 14) * 6.283) * 0.36, Math.sin((i / 14) * 6.283) * 0.3, 0); if (!q) return null; ground.push(q); }
  pen.fillStyle = 'rgba(0,0,0,.35)'; pen.beginPath(); ground.forEach((q, i) => (i ? pen.lineTo(q[0], q[1]) : pen.moveTo(q[0], q[1]))); pen.fill();
  for (const k of [-1, 1]) { box(k * 0.11, 0, 0.1, 0.82, 0.17, 0.19, LEGS, k * swing * 0.55); box(k * 0.11, 0.04 + k * swing * 0.55, 0, 0.1, 0.18, 0.28, SHOES); }
  box(0, 0, 0.8, 1.38, 0.46, 0.25, shirt);
  box(-0.3, 0, 0.82, 1.36, 0.13, 0.16, shirt, swing * 0.5); box(-0.3, swing * 0.5, 0.74, 0.83, 0.12, 0.14, SKIN);
  if (wave) { const o = Math.sin(t / 130) * 0.16; box(0.3 + 0.12 + o, 0, 1.36, 1.86, 0.13, 0.15, shirt, 0, -0.12 - o); box(0.42 + o, 0, 1.86, 1.97, 0.13, 0.14, SKIN); } else { box(0.3, 0, 0.82, 1.36, 0.13, 0.16, shirt, -swing * 0.5); box(0.3, -swing * 0.5, 0.74, 0.83, 0.12, 0.14, SKIN); }
  box(0, 0.01, 1.4, 1.64, 0.28, 0.27, SKIN); box(0, 0, 1.64, 1.77, 0.33, 0.35, HAIR); box(0, -0.15, 1.44, 1.64, 0.31, 0.06, HAIR);
  for (const k of [-1, 1]) box(k * 0.065, 0.15, 1.51, 1.56, 0.04, 0.012, '#1d1a18');
  faces.sort((a, b) => b[0] - a[0]);
  for (const [, q, color] of faces) { pen.fillStyle = pen.strokeStyle = color; pen.lineWidth = 0.7; pen.beginPath(); q.forEach((r, i) => (i ? pen.lineTo(r[0], r[1]) : pen.moveTo(r[0], r[1]))); pen.closePath(); pen.fill(); pen.stroke(); }
  return at(0, 0, p.wave ? 2.12 : 1.95);
}
export function drawTag(pen, [x, y], p, distance, hidden) {
  const text = p.away ? `${p.name}, away` : `${p.name}  ${distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toFixed(1)} km`}`; pen.font = '600 15px Commissioner, "Segoe UI", sans-serif'; const w = pen.measureText(text).width + 18;
  pen.globalAlpha = hidden ? 0.65 : 1; pen.fillStyle = 'rgba(14,61,77,.92)'; pen.beginPath(); pen.roundRect(x - w / 2, y - 26, w, 24, 5); pen.fill(); pen.fillStyle = COLORS[p.color]; pen.fillRect(x - w / 2 + 5, y - 5, w - 10, 2); pen.fillStyle = '#fff'; pen.textBaseline = 'middle'; pen.textAlign = 'center'; pen.fillText(text, x, y - 15); pen.globalAlpha = 1;
}
