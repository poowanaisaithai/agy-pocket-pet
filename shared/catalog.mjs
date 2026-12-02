import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const CATALOG = JSON.parse(readFileSync(join(__dirname, 'catalog.json'), 'utf8'));

export function getSpecies(id) {
  return CATALOG.species.find((s) => s.id === id) || CATALOG.species[0];
}

export function getHat(id) {
  return CATALOG.hats.find((h) => h.id === id) || null;
}

export function getScene(id) {
  return CATALOG.scenes.find((s) => s.id === id) || CATALOG.scenes[0];
}

export function getTreat(id) {
  return CATALOG.treats.find((t) => t.id === id) || null;
}

export function xpForNextLevel(level) {
  const lvl = Math.max(1, Number(level) || 1);
  return 100 + (lvl - 1) * 45;
}

export function t(lang, key) {
  const dict = CATALOG.i18n[lang] || CATALOG.i18n.th;
  return dict[key] ?? CATALOG.i18n.th[key] ?? key;
}
