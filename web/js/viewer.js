// Fallback without the tile service: Google's own viewer. It shows one untouched photo at a time and can only zoom.
const WIDE = 0.72, SCENE = 18;
export class Viewer {
  constructor(element) { this.element = element; this.zoom = WIDE; this.last = ''; }
  // One viewer for the whole visit: Google bills per viewer opened, not per step.
  show(photo) {
    if (this.view) { if (this.view.getPano() !== photo.id) this.view.setPano(photo.id); return; }
    this.view = new google.maps.StreetViewPanorama(this.element, { pano: photo.id, visible: true, disableDefaultUI: true, linksControl: false, clickToGo: false, scrollwheel: false, disableDoubleClickZoom: true, motionTracking: false, motionTrackingControl: false, showRoadLabels: false });
  }
  aim(me, now, heading, pitch, dt) {
    const h = (heading * Math.PI) / 180, ahead = (me.x - now.x) * Math.sin(h) + (me.y - now.y) * Math.cos(h), want = WIDE + Math.log2(SCENE / (SCENE - Math.max(-9, Math.min(7, ahead)))); this.zoom += (want - this.zoom) * Math.min(1, dt * 9);
    const pov = `${heading.toFixed(2)},${pitch.toFixed(2)},${this.zoom.toFixed(3)}`; if (pov === this.last) return; this.last = pov; this.view.setPov({ heading, pitch }); this.view.setZoom(this.zoom);
  }
  focal(w, h) { return Math.max(h / 2, (w / 2) * 2 ** (this.zoom - 1)); }
}
