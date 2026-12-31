// Keyboard, mouse, touch and controller. Gives a walking direction and turns the view.
export class Input {
  constructor(surface) {
    this.surface = surface; this.on = false; this.heading = 0; this.pitch = 0; this.keys = new Set(); this.touch = new Map(); this.onKey = null; this.held = false;
    addEventListener('keydown', (e) => {
      if (!this.on) return; if (/^(Arrow|Key[WASD]$|Shift|Space)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } else if (!e.repeat) this.onKey?.(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    surface.addEventListener('pointerdown', (e) => {
      if (!this.on) return; if (e.pointerType === 'mouse' && document.pointerLockElement !== surface) this.lock();
      this.touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, move: e.pointerType !== 'mouse' && e.clientX < innerWidth / 2 });
    });
    addEventListener('pointermove', (e) => {
      if (!this.on) return; const t = this.touch.get(e.pointerId);
      if (document.pointerLockElement === surface) this.look(e.movementX, e.movementY, 0.12);
      else if (t && !t.move) this.look(t.x - e.clientX, t.y - e.clientY, 0.2);
      if (t) { t.x = e.clientX; t.y = e.clientY; }
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => this.touch.delete(e.pointerId));
  }
  async lock() { try { await this.surface.requestPointerLock(); } catch { /* dragging still works */ } }
  look(dx, dy, k) { this.heading = (this.heading + dx * k + 360) % 360; this.pitch = Math.max(-80, Math.min(80, this.pitch - dy * k)); }
  stop() { this.on = false; this.keys.clear(); this.touch.clear(); if (document.pointerLockElement) document.exitPointerLock(); }

  // Returns [east, north, speed 0..1, running]
  read(dt) {
    if (!this.on) return [0, 0, 0, false]; const k = this.keys, has = (...c) => +c.some((x) => k.has(x));
    let f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), s = has('KeyD') - has('KeyA'), run = !!has('ShiftLeft', 'ShiftRight');
    this.look((has('ArrowRight') - has('ArrowLeft')) * dt * 90, 0, 1);
    for (const t of this.touch.values()) if (t.move) { const c = (v) => Math.max(-1, Math.min(1, v / 50)); f += c(t.y0 - t.y); s += c(t.x - t.x0); run = Math.hypot(t.x - t.x0, t.y - t.y0) > 100; }
    let pad = null; try { pad = [...navigator.getGamepads()].find((p) => p?.connected); } catch { /* controllers not allowed here */ }
    if (pad) {
      const d = (v) => (Math.abs(v || 0) < 0.15 ? 0 : v); s += d(pad.axes[0]); f -= d(pad.axes[1]); this.look(d(pad.axes[2]) * dt * 150, d(pad.axes[3]) * dt * 110, 1); run ||= pad.buttons[7]?.pressed;
      const b = !!pad.buttons[2]?.pressed; if (b && !this.held) this.onKey?.('KeyB'); this.held = b;
    }
    const n = Math.hypot(f, s); if (n < 0.01) return [0, 0, 0, false];
    const h = (this.heading * Math.PI) / 180; return [(Math.sin(h) * f + Math.cos(h) * s) / n, (Math.cos(h) * f - Math.sin(h) * s) / n, Math.min(1, n), run];
  }
}
