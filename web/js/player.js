// Keyboard, mouse, touch and controller input, plus walking and jumping.
const EYE = 1.68, WALK = 3.2, RUN = 7, RADIUS = 0.34;

export class Player {
  constructor(world, canvas, spawn) {
    this.world = world; this.canvas = canvas; this.active = false; this.onFix = null;
    [this.x, this.y] = spawn; this.yaw = (-spawn[2] * Math.PI) / 180; this.pitch = 0.02; // spawn[2] is a compass heading
    this.z = world.height(this.x, this.y); this.vz = 0; this.air = false; this.keys = new Set(); this.touch = new Map(); this.padHeld = false; this.bob = 0;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'KeyE') { this.onFix?.(); return; }
      if (/^(Arrow|Space|Key[WASD]|Shift)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (e.pointerType === 'mouse' && document.pointerLockElement !== canvas) this.lock();
      this.touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, move: e.pointerType !== 'mouse' && e.clientX < innerWidth / 2 });
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    });
    addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const t = this.touch.get(e.pointerId);
      if (document.pointerLockElement === canvas) this.look(e.movementX, e.movementY, 0.0022);
      else if (t && !t.move) this.look(e.clientX - t.x, e.clientY - t.y, 0.005);
      if (t) { t.x = e.clientX; t.y = e.clientY; }
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => this.touch.delete(e.pointerId));
  }
  // Browsers may refuse to capture the mouse. Dragging still works then.
  async lock() { try { await this.canvas.requestPointerLock(); } catch { /* drag to look */ } }
  look(dx, dy, k) { this.yaw -= dx * k; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * k)); }
  pad() { try { return [...navigator.getGamepads()].find((p) => p && p.connected); } catch { return null; } }

  update(dt) {
    let f = 0, s = 0, run = false, jump = false; const k = this.keys;
    if (this.active) {
      f = (k.has('KeyW') || k.has('ArrowUp')) - (k.has('KeyS') || k.has('ArrowDown')); s = (k.has('KeyD') || k.has('ArrowRight')) - (k.has('KeyA') || k.has('ArrowLeft'));
      run = k.has('ShiftLeft') || k.has('ShiftRight'); jump = k.has('Space');
      for (const t of this.touch.values()) if (t.move) { f += Math.max(-1, Math.min(1, (t.y0 - t.y) / 50)); s += Math.max(-1, Math.min(1, (t.x - t.x0) / 50)); run = Math.hypot(t.x - t.x0, t.y - t.y0) > 100; }
      const p = this.pad(), dead = (v) => (Math.abs(v || 0) < 0.15 ? 0 : v);
      if (p) {
        s += dead(p.axes[0]); f -= dead(p.axes[1]); this.look(dead(p.axes[2]) * dt * 60, dead(p.axes[3]) * dt * 60, 0.045);
        run ||= p.buttons[7]?.pressed; jump ||= p.buttons[0]?.pressed;
        const fix = !!p.buttons[2]?.pressed; if (fix && !this.padHeld) this.onFix?.(); this.padHeld = fix;
      }
    }
    const size = Math.hypot(f, s), speed = (run ? RUN : WALK) * Math.min(1, size);
    if (size > 0.01) {
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), vx = (-sin * f + cos * s) / size, vy = (cos * f + sin * s) / size;
      const steps = Math.ceil((speed * dt) / 0.12), pos = { x: this.x, y: this.y };
      for (let i = 0; i < steps; i++) { pos.x += (vx * speed * dt) / steps; pos.y += (vy * speed * dt) / steps; this.world.collide(pos, RADIUS); }
      if (!this.world.blocked(pos.x, pos.y)) { this.bob += Math.hypot(pos.x - this.x, pos.y - this.y); this.x = pos.x; this.y = pos.y; }
    }
    const ground = this.world.height(this.x, this.y);
    if (jump && !this.air) { this.vz = 4.6; this.air = true; }
    if (this.air) { this.vz -= 13 * dt; this.z += this.vz * dt; if (this.z <= ground) { this.z = ground; this.air = false; this.vz = 0; } }
    else this.z += (ground - this.z) * Math.min(1, dt * 14);
  }
  place(camera) { camera.position.set(this.x, this.z + EYE + Math.sin(this.bob * 3.4) * 0.025, -this.y); camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }

  // First building the player is looking at, within 70 m.
  target() {
    const c = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * c, dy = Math.cos(this.yaw) * c, dz = Math.sin(this.pitch);
    for (let d = 0.5; d < 70; d += 0.2) { const z = this.z + EYE + dz * d; if (z < this.world.height(this.x + dx * d, this.y + dy * d) - 0.3) return null; const b = this.world.buildingAt(this.x + dx * d, this.y + dy * d, z); if (b) return b; }
    return null;
  }
}
