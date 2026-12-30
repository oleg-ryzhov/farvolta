// "Fix this building": someone who knows a place corrects its front from memory.
import { saveFixes } from './recipe.js';
const $ = (id) => document.getElementById(id);
const KNOWN = { recorded: 'Its height comes from map records.', floors: 'Its height comes from a recorded floor count.', guessed: 'Its height is a guess from its neighbours.' };

export class Editor {
  constructor(world, fixes, onClose) {
    this.world = world; this.fixes = fixes; this.building = null;
    $('fixForm').addEventListener('submit', (e) => e.preventDefault());
    $('fixForm').addEventListener('change', () => this.apply());
    $('fixDone').addEventListener('click', () => { $('fix').hidden = true; this.building = null; onClose(); });
    $('fixUndo').addEventListener('click', () => {
      const b = this.building; delete this.fixes[b.id]; b.recipe = world.original(b); world.rebuild(b); this.fill(); this.note(this.store());
    });
    $('fixCopy').addEventListener('click', async () => {
      const text = JSON.stringify({ city: world.city.id, fixes: this.fixes });
      try { await navigator.clipboard.writeText(text); this.note(`Copied ${Object.keys(this.fixes).length} fixes. Paste them to Claude to add them for everyone.`); } catch { this.note('Your browser blocked copying.'); }
    });
  }
  note(t) { $('fixNote').textContent = t; }
  store() { return saveFixes(this.world.city.id, this.fixes) ? 'Saved in this browser.' : 'This browser cannot save fixes. Copy them before you leave.'; }
  open(b) { this.building = b; $('fix').hidden = false; this.note(''); this.fill(); }
  fill() {
    const b = this.building, r = b.recipe;
    $('fixName').textContent = b.name || 'This building';
    $('fixKnown').textContent = `${KNOWN[b.hs]} ${{ local: 'You corrected its front.', aerial: 'Its shape was checked against an aerial photo.', guessed: 'Its front is a guess in the local style.' }[r.evidence]}`;
    for (const k of ['floors', 'material', 'wall', 'ground', 'window', 'accent']) $(`f-${k}`).value = r[k];
    $('f-shutters').checked = r.shutters; $('f-balcony').checked = r.balcony; $('f-awningOn').checked = !!r.awning; $('f-awning').value = r.awning || '#9c3b34';
  }
  apply() {
    const b = this.building, v = (k) => $(`f-${k}`).value;
    const fix = { evidence: 'local', floors: Math.max(1, Math.min(12, Math.round(+v('floors')) || 1)), material: v('material'), wall: v('wall'), ground: v('ground'), window: v('window'), accent: v('accent'),
      shutters: $('f-shutters').checked, balcony: $('f-balcony').checked, awning: $('f-awningOn').checked ? v('awning') : null };
    this.fixes[b.id] = fix; b.recipe = { ...b.recipe, ...fix }; this.world.rebuild(b); this.fill(); this.note(this.store());
  }
}
