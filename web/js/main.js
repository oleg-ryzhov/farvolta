import * as THREE from '../vendor/three.module.min.js';
import { surfaceTexture } from './textures.js';
import { World, HORIZON } from './world.js';
import { Player } from './player.js';
import { Editor } from './editor.js';
import { loadFixes } from './recipe.js';

const $ = (id) => document.getElementById(id);
const CITY = 'cities/paphos-old-town.json';
const canvas = $('view');

// Colours are painted and shaded directly in screen space, which is cheaper on old graphics chips.
THREE.ColorManagement.enabled = false;

function sky() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: { low: { value: new THREE.Color(HORIZON) } },
    vertexShader: 'out vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 low; in vec3 d; out vec4 o;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(low,vec3(.27,.53,.78),pow(min(y*1.5,1.),.62));
        vec2 p=v.xz/(y+.18)*1.4; float m=smoothstep(.56,.86,n(p)*.6+n(p*2.3)*.28+n(p*5.)*.12)*smoothstep(.03,.3,y);
        o=vec4(mix(c,vec3(1.,.98,.95),m*.75),1.); }`,
  }));
  mesh.renderOrder = -1; return mesh;
}

async function start() {
  const response = await fetch(CITY);
  if (!response.ok) throw new Error(`The city file did not load (${response.status}).`);
  const city = await response.json();
  $('credits').textContent = city.credits.join('\n');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(68, 1, 0.08, 1400), dome = sky(); scene.add(dome);
  await document.fonts?.load('600 38px Commissioner').catch(() => {});
  const fixes = loadFixes(city.id), world = new World(city, fixes, surfaceTexture(renderer)); scene.add(world.group);
  const player = new Player(world, canvas, city.spawn || [0, 0, 0]);

  let lines = +$('quality').value, auto = 1;
  const resize = () => {
    renderer.setPixelRatio(Math.max(0.3, Math.min(devicePixelRatio || 1, lines / innerHeight) * auto));
    renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  $('quality').addEventListener('change', () => { lines = +$('quality').value; auto = 1; resize(); });
  addEventListener('resize', resize); resize();

  const play = (on) => {
    player.active = on; player.keys.clear(); player.touch.clear(); $('menu').hidden = on || !$('fix').hidden; $('hud').hidden = !on;
    if (!on && document.pointerLockElement) document.exitPointerLock();
  };
  const walk = () => { play(true); player.lock(); canvas.focus?.(); };
  const editor = new Editor(world, fixes, walk);
  player.onFix = () => { const b = player.target(); if (b) { editor.open(b); play(false); } else $('hint').textContent = 'Aim at a building first, then press E'; };
  $('go').addEventListener('click', walk);
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && player.active) play(false); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && player.active) play(false); });

  // Speed test: turn on the spot at five places, count every frame.
  let test = null;
  const spots = world.lines.filter((r) => r.k === 'pedestrian' || r.k === 'secondary').map((r) => r.pts[Math.floor(r.pts.length / 2)]).filter(([x, y]) => Math.hypot(x, y) < 120 && !world.blocked(x, y)).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 5)) === 0).slice(0, 5);
  $('bench').addEventListener('click', () => { test = { t: -0.6, frames: [], keep: [player.x, player.y, player.z, player.yaw, player.pitch] }; auto = 1; resize(); $('menu').hidden = true; $('copyResult').hidden = true; });
  const finish = () => {
    [player.x, player.y, player.z, player.yaw, player.pitch] = test.keep;
    const f = test.frames.sort((a, b) => a - b), avg = 1000 / (f.reduce((s, v) => s + v, 0) / f.length), low = 1000 / f[Math.floor(f.length * 0.99)];
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    $('result').textContent = `${avg.toFixed(0)} fps on average, ${low.toFixed(0)} fps in the slowest moments\n${avg >= 55 ? 'Very smooth.' : avg >= 30 ? 'Smooth enough to play.' : 'Too slow. Try a lower sharpness.'}\nDrawn at ${size.x} × ${size.y} on ${gpu}${/swiftshader|llvmpipe|basic render/i.test(gpu) ? '\nYour browser is not using the graphics chip. Turn on hardware acceleration in its settings.' : ''}`;
    test = null; $('menu').hidden = false; $('copyResult').hidden = false;
  };
  $('copyResult').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('result').textContent); $('copyResult').textContent = 'Copied'; } catch { $('copyResult').textContent = 'Copying was blocked'; } });

  let last = performance.now(), frames = 0, since = last, slow = 0, lastStreet = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now;
    if (test) {
      test.t += ms / 1000; if (test.t > 0) test.frames.push(ms);
      const i = Math.min(spots.length - 1, Math.max(0, Math.floor(test.t / 3))); [player.x, player.y] = spots[i]; player.z = world.height(player.x, player.y); player.pitch = 0.05; player.yaw = (test.t / 3) * Math.PI * 2;
      if (test.t > spots.length * 3) finish();
    } else player.update(dt);
    player.place(camera); dome.position.copy(camera.position); renderer.render(scene, camera);

    frames++;
    if (now - since > 500) {
      const fps = (frames * 1000) / (now - since); frames = 0; since = now; $('fps').textContent = `${fps.toFixed(0)} fps`;
      slow = player.active && fps < 27 ? slow + 1 : 0;
      if (slow > 5 && auto > 0.55) { auto *= 0.8; slow = 0; resize(); }
    }
    if (player.active && now - lastStreet > 300) {
      lastStreet = now; $('street').textContent = world.nearestRoad(player.x, player.y, 30, true)?.road.name || city.name;
      const b = player.target(); $('hint').textContent = b ? `${b.name ? b.name + '. ' : ''}Press E to fix this building` : '';
    }
  };
  requestAnimationFrame(loop);
  $('go').disabled = $('bench').disabled = false; $('go').textContent = 'Start walking';
  window.farvolta = { world, player, renderer };
}

start().catch((e) => { console.error(e); $('go').textContent = 'The town could not be built'; $('lead').textContent = `${e.message} If you opened this file directly, start a local web server first. The README shows how.`; });
