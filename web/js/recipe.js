// A façade recipe describes the front of a building in a few words. The world builder turns it into 3D.
// evidence: 'guessed' = local style only, 'aerial' = checked against the aerial photo, 'local' = corrected by someone who knows the building.
export const STYLES = {
  mediterranean: {
    plaster: ['#ece0c8', '#f3ecdd', '#e6cda3', '#dcbd8f', '#ead6c4', '#d3dcd9', '#f5f1e8', '#e2d3bb'],
    stone: ['#d9c49c', '#cfb88e', '#e0cfae'],
    shutters: ['#3f6b5c', '#2f5f7d', '#7a4a2c', '#8b3a34', '#5c6b4a', '#4a5560'],
    awnings: ['#9c3b34', '#2f6b63', '#c79a3a', '#31507a', '#e6e0d3'],
    solarTanks: true, floor: 3.3,
  },
};

export function random(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

const SHOPS = ['commercial', 'retail', 'supermarket', 'kiosk', 'hotel'];

export function guess(b, style) {
  const r = random(b.id), pick = (a) => a[Math.floor(r() * a.length)];
  const old = b.roof === 'tiled', stone = old && r() < 0.5;
  return {
    evidence: 'guessed',
    floors: b.f,
    material: stone ? 'stone' : 'plaster',
    wall: pick(stone ? style.stone : style.plaster),
    window: stone && r() < 0.75 ? 'arched' : 'plain',
    shutters: old ? r() < 0.85 : r() < 0.3,
    accent: pick(style.shutters),
    balcony: b.f > 1 && r() < 0.6,
    ground: SHOPS.includes(b.use) ? 'shop' : 'home',
    awning: r() < 0.55 ? pick(style.awnings) : null,
    roof: b.roof,
  };
}

// Corrections live in this browser until they are copied into the project.
const KEY = (city) => `farvolta-fixes-${city}`;
export function loadFixes(city) { try { return JSON.parse(localStorage.getItem(KEY(city))) || {}; } catch { return {}; } }
export function saveFixes(city, fixes) { try { localStorage.setItem(KEY(city), JSON.stringify(fixes)); return true; } catch { return false; } }
