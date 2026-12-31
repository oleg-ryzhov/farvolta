// Fallback without the tile service: Google's own viewer. It shows one untouched photo at a time and can only zoom.
const WIDE = 0.72, SCENE = 18;
const OPTIONS = { visible: true, disableDefaultUI: true, linksControl: false, clickToGo: false, scrollwheel: false, disableDoubleClickZoom: true, motionTracking: false, motionTrackingControl: false, showRoadLabels: false };
export class Viewer {
  // With "ahead" a second viewer waits behind the first with the next photo already loaded.
  // Google bills per viewer opened, so this is only for use without a key.
  constructor(element, ahead) {
    this.element = element; this.zoom = WIDE; this.last = ''; this.lines = 640; this.pages = [];
    for (let i = 0; i < (ahead ? 2 : 1); i++) { const box = document.createElement('div'); box.className = 'page'; element.append(box); this.pages.push({ box, view: null, id: '', heading: 0 }); }
    addEventListener('resize', () => this.fit()); this.fit(); element.addEventListener('click', () => setTimeout(() => this.order(), 50));
  }
  // Let Google draw a smaller picture and enlarge the whole viewer, credits included. Fewer pixels to draw, fewer pieces to download.
  fit() { const k = Math.min(1, this.lines / (innerHeight * (devicePixelRatio || 1))), s = this.element.style; for (const [n, v] of [['width', `${100 * k}%`], ['height', `${100 * k}%`], ['transform', `scale(${1 / k})`], ['transform-origin', '0 0']]) s.setProperty(n, v); }
  put(page, photo) {
    if (page.id === photo.id) return; page.id = photo.id;
    if (page.view) page.view.setPano(photo.id); else page.view = new google.maps.StreetViewPanorama(page.box, { ...OPTIONS, pano: photo.id });
  }
  show(photo) {
    const spare = this.pages[1]; if (spare?.id === photo.id) { this.pages.reverse(); this.size(spare, '100%'); this.last = ''; } else this.put(this.pages[0], photo);
    this.order();
  }
  size(page, s) { clearTimeout(page.timer); page.box.style.width = page.box.style.height = s; }
  // Without a key Google puts a message in each viewer. Closing the first brings up the second, so both are gone before the walk.
  order() { const note = (p) => !!p?.box.querySelector('.dismissButton')?.offsetParent, second = !note(this.pages[0]) && note(this.pages[1]); this.pages.forEach((p, i) => { p.box.style.zIndex = +(second ? i === 1 : i === 0); }); }
  // Load the photo the walker is heading for. It only follows big turns, so it costs almost nothing.
  prepare(photo, heading) {
    const spare = this.pages[1]; if (!spare || !photo || photo.id === this.pages[0].id) return; const fresh = spare.id !== photo.id;
    // Google flies from the old photo to the new one, which downloads far too much. Tiny while that happens, it costs next to nothing.
    if (fresh && spare.view) { this.size(spare, '6%'); spare.timer = setTimeout(() => this.size(spare, '100%'), 900); }
    this.put(spare, photo);
    if (fresh || Math.abs(((heading - spare.heading + 540) % 360) - 180) > 25) { spare.heading = heading; spare.view.setPov({ heading, pitch: 0 }); spare.view.setZoom(WIDE); }
  }
  aim(me, now, heading, pitch, dt) {
    const h = (heading * Math.PI) / 180, ahead = (me.x - now.x) * Math.sin(h) + (me.y - now.y) * Math.cos(h), want = WIDE + Math.log2(SCENE / (SCENE - Math.max(-9, Math.min(7, ahead)))); this.zoom += (want - this.zoom) * Math.min(1, dt * 9); if (Math.abs(want - this.zoom) < 0.004) this.zoom = want;
    const pov = `${heading.toFixed(2)},${pitch.toFixed(2)},${this.zoom.toFixed(3)}`; if (pov === this.last) return; this.last = pov; const { view } = this.pages[0]; view.setPov({ heading, pitch }); view.setZoom(this.zoom);
  }
  focal(w, h) { return Math.max(h / 2, (w / 2) * 2 ** (this.zoom - 1)); }
}
