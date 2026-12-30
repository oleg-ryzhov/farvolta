// Every surface in the city comes from one small texture array, drawn here at start-up.
// Alpha is a tint switch, not transparency: 0 = multiply by the surface's own colour, 1 = keep the painted colour.
import * as THREE from '../vendor/three.module.min.js';

export const LAYER = { plain: 0, plaster: 1, stone: 2, tiles: 3, flat: 4, window: 5, arch: 6, shutter: 7, door: 8, shop: 9, leaf: 10, roller: 11, cloth: 12, curtain: 13, boutique: 14, cafe: 15 };
const S = 256;

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const grey = (v) => `rgb(${v},${v},${v})`;

function speckle(c, base, amount, count, size) {
  c.fillStyle = grey(base); c.fillRect(0, 0, S, S);
  for (let i = 0; i < count; i++) {
    c.globalAlpha = 0.25; c.fillStyle = grey(base + (rnd() - 0.5) * amount);
    const r = size * (0.4 + rnd()); c.fillRect(rnd() * S - r / 2, rnd() * S - r / 2, r, r);
  }
  c.globalAlpha = 1;
}
function glass(c, x, y, w, h) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#8fb0bf'); g.addColorStop(0.45, '#4d6a78'); g.addColorStop(1, '#263a44');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.fillStyle = 'rgba(255,255,255,.16)';
  c.beginPath(); c.moveTo(x + w * 0.1, y + h); c.lineTo(x + w * 0.55, y); c.lineTo(x + w * 0.8, y); c.lineTo(x + w * 0.35, y + h); c.fill();
}
function sash(c, frame, curtain) {
  c.fillStyle = frame; c.fillRect(0, 0, S, S);
  for (const x of [20, 136]) {
    glass(c, x, 20, 100, S - 40);
    if (curtain) { c.fillStyle = 'rgba(238,232,220,.8)'; c.fillRect(x, 20, 100, 120 + rnd() * 40); }
  }
  c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(20, 20, 216, 12);
}
const all = (c) => c.fillRect(0, 0, S, S);

const DRAW = [
  [(c) => speckle(c, 250, 8, 200, 30)],
  [(c) => { speckle(c, 242, 26, 900, 34);  }],
  [(c) => {
    c.fillStyle = grey(188); all(c);
    for (let r = 0; r < 8; r++) for (let x = -64 + (r % 2) * 32; x < S; x += 64) {
      const w = 64, v = 218 + rnd() * 34;
      c.fillStyle = `rgb(${v},${v - 3},${v - 9})`; c.fillRect(x + 1.5, r * 32 + 1.5, w - 3, 29);
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x + 1.5, r * 32 + 1.5, w - 3, 3);
    }
  }],
  [(c) => {
    c.fillStyle = grey(150); all(c);
    for (let r = 0; r < 8; r++) for (let k = 0; k < 12; k++) {
      const x = k * (S / 12), y = r * 32, v = 205 + rnd() * 50, w = S / 12;
      const g = c.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, grey(v * 0.62)); g.addColorStop(0.45, grey(v)); g.addColorStop(1, grey(v * 0.6));
      c.fillStyle = g; c.fillRect(x, y, w, 30); c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x, y + 28, w, 4);
    }
  }],
  [(c) => { speckle(c, 236, 46, 700, 46); c.strokeStyle = 'rgba(60,60,60,.16)'; c.strokeRect(0, 0, S, S); }],
  [(c) => sash(c, '#e9e6df'), all],
  [(c) => {
    c.fillStyle = grey(255); all(c);
    c.save(); c.beginPath(); c.moveTo(34, S); c.lineTo(34, 112); c.arc(128, 112, 94, Math.PI, 0); c.lineTo(222, S); c.closePath(); c.clip();
    sash(c, '#6d4a31'); c.fillStyle = '#6d4a31'; c.fillRect(0, 104, S, 12); c.restore();
    c.lineWidth = 24; c.strokeStyle = '#eadcc0'; c.beginPath(); c.moveTo(28, S); c.lineTo(28, 112); c.arc(128, 112, 100, Math.PI, 0); c.lineTo(228, S); c.stroke();
  }, (c) => { c.beginPath(); c.moveTo(16, S); c.lineTo(16, 112); c.arc(128, 112, 112, Math.PI, 0); c.lineTo(240, S); c.fill(); }],
  [(c) => {
    c.fillStyle = grey(225); all(c);
    for (let y = 22; y < S - 20; y += 13) { c.fillStyle = grey(165); c.fillRect(26, y, S - 52, 5); c.fillStyle = grey(248); c.fillRect(26, y + 5, S - 52, 4); }
  }],
  [(c) => {
    c.fillStyle = grey(232); all(c); c.fillStyle = grey(120); c.fillRect(124, 0, 8, S);
    for (const x of [22, 146]) for (const [y, h] of [[20, 92], [130, 106]]) { c.fillStyle = grey(168); c.fillRect(x, y, 88, h); c.fillStyle = grey(214); c.fillRect(x + 8, y + 8, 72, h - 16); }
    c.fillStyle = '#c9a24a'; c.beginPath(); c.arc(112, 136, 6, 0, 7); c.fill();
  }, (c) => { c.beginPath(); c.arc(112, 136, 6, 0, 7); c.fill(); }],
  [(c) => {
    c.fillStyle = '#d8d4cb'; all(c); glass(c, 12, 14, 150, 200); glass(c, 174, 14, 70, 230);
    c.fillStyle = 'rgba(255,236,190,.35)'; c.fillRect(12, 60, 150, 154);
    for (let i = 0; i < 9; i++) { c.fillStyle = ['#b9574a', '#d9b25f', '#5b8a86', '#e6e0d2', '#7d5a86'][i % 5]; const h = 24 + rnd() * 52; c.fillRect(20 + i * 15, 206 - h, 11, h); }
    c.fillStyle = '#8d877b'; c.fillRect(12, 214, 150, 42); c.fillStyle = '#f2efe8'; c.fillRect(182, 124, 6, 34);
  }, all],
  [(c) => { speckle(c, 200, 120, 1500, 20); }],
  [(c) => { for (let y = 0; y < S; y += 16) { c.fillStyle = grey(232); c.fillRect(0, y, S, 11); c.fillStyle = grey(176); c.fillRect(0, y + 11, S, 5); } }],
  [(c) => { c.fillStyle = grey(248); all(c); for (let x = 0; x < S; x += 64) { c.fillStyle = grey(222); c.fillRect(x, 0, 3, S); } }],
  [(c) => sash(c, '#e9e6df', true), all],
  [(c) => { // clothes shop
    c.fillStyle = '#3a3d42'; all(c); glass(c, 12, 14, 150, 230); glass(c, 174, 14, 70, 230); c.fillStyle = 'rgba(255,240,214,.42)'; c.fillRect(12, 40, 150, 204);
    [['#a8405a', 44], ['#e9e2d2', 88], ['#3d6a78', 132]].forEach(([k, x]) => { c.fillStyle = k; c.beginPath(); c.moveTo(x - 9, 96); c.lineTo(x + 9, 96); c.lineTo(x + 18, 190); c.lineTo(x - 18, 190); c.fill(); c.fillStyle = '#d9c4ab'; c.beginPath(); c.arc(x, 84, 8, 0, 7); c.fill(); c.fillStyle = '#55504a'; c.fillRect(x - 1.5, 190, 3, 44); });
    c.fillStyle = '#e8e4da'; c.fillRect(182, 124, 6, 34);
  }, all],
  [(c) => { // café
    c.fillStyle = '#6a4630'; all(c); glass(c, 14, 14, 146, 226); glass(c, 174, 14, 68, 230); c.fillStyle = 'rgba(255,196,110,.34)'; c.fillRect(14, 50, 146, 190);
    for (const x of [46, 88, 130]) { c.fillStyle = '#2d2a28'; c.fillRect(x - 1, 14, 2, 44); c.fillStyle = '#ffdf9a'; c.beginPath(); c.arc(x, 64, 9, 0, 7); c.fill(); }
    c.fillStyle = '#4a3324'; c.fillRect(14, 168, 146, 8); for (const x of [40, 100]) { c.fillRect(x, 176, 5, 60); c.fillRect(x + 28, 150, 5, 86); }
    c.fillStyle = '#e8d9b8'; c.fillRect(182, 124, 6, 34);
  }, all],
];

export function surfaceTexture(renderer) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(S * S * 4 * DRAW.length);
  DRAW.forEach(([paint, keep], layer) => {
    c.globalAlpha = 1; paint(c); const rgb = c.getImageData(0, 0, S, S).data;
    c.fillStyle = '#000'; all(c); if (keep) { c.fillStyle = '#fff'; keep(c); }
    const mask = c.getImageData(0, 0, S, S).data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const s = (y * S + x) * 4, d = (layer * S * S + (S - 1 - y) * S + x) * 4; // flipped so v points up
      data[d] = rgb[s]; data[d + 1] = rgb[s + 1]; data[d + 2] = rgb[s + 2]; data[d + 3] = mask[s];
    }
  });
  const t = new THREE.DataArrayTexture(data, S, S, DRAW.length);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}
