/**
 * Deterministic asteroid field.
 *
 * Mirrors AFSGameMode::BuildAsteroidField: one UEStream seeded 20261126, six
 * starter rocks in a tight cluster, then 48 belt rocks, type cycling
 * ferrous/silicate/icy with richness 70..120 (starter) and 120..320 (belt).
 * Stable ids AST_001..AST_054 are what the save file keys on.
 */
import { LAYOUT, ASTEROID_TYPES } from './gamedata.js';
import { UEStream, TAU } from './util.js';

const TYPES = ['ferrous', 'silicate', 'icy'];
const BASE_ROCK_RADIUS = 4.8;

export function generateAsteroids() {
  const rng = new UEStream(20261126);
  const out = [];

  for (let i = 0; i < LAYOUT.starterCount; i += 1) {
    const angle = rng.frandRange(0, TAU);
    const radius = rng.frandRange(0.45, 1.0) * LAYOUT.starterRadius;
    const dz = rng.frandRange(-3.5, 3.5);
    const richness = rng.frandRange(70, 120);
    const scale = rng.frandRange(0.9, 1.6);
    out.push(makeAsteroid(i, [angle, radius, dz], richness, scale));
  }

  for (let i = LAYOUT.starterCount; i < LAYOUT.asteroidCount; i += 1) {
    const angle = rng.frandRange(0, TAU);
    const radius = rng.frandRange(0.3, 1.0) * LAYOUT.beltRadius;
    const dz = rng.frandRange(-18, 18);
    const richness = rng.frandRange(120, 320);
    const scale = rng.frandRange(0.8, 2.6);
    out.push(makeAsteroid(i, [angle, radius, dz], richness, scale));
  }

  return out;
}

function makeAsteroid(index, [angle, radius, dz], richness, scale) {
  const starter = index < LAYOUT.starterCount;
  const center = starter ? LAYOUT.starterCenter : LAYOUT.beltCenter;
  const typeKey = TYPES[index % 3];
  const type = ASTEROID_TYPES[typeKey];
  const spin = new UEStream(index * 977 + 13);
  const spinY = new UEStream(index * 131 + 7);
  const spinZ = new UEStream(index * 53 + 3);

  return {
    id: `AST_${String(index + 1).padStart(3, '0')}`,
    index,
    starter,
    type: typeKey,
    typeLabel: type.label,
    composition: type.composition.map(([id, weight]) => ({ id, weight })),
    initial: richness,
    remaining: richness,
    position: [
      center[0] + Math.cos(angle) * radius,
      center[1] + dz,
      center[2] - Math.sin(angle) * radius,
    ],
    rotation: [
      spin.frandRange(-180, 180) * (Math.PI / 180),
      spinY.frandRange(0, 360) * (Math.PI / 180),
      spinZ.frandRange(-180, 180) * (Math.PI / 180),
    ],
    scale,
    radius: BASE_ROCK_RADIUS * scale,
    variant: index % 5,
  };
}

/** Weighted resource pick, matching AFSAsteroid::Extract. */
export function pickResource(asteroid, random = Math.random) {
  let total = 0;
  for (const entry of asteroid.composition) total += Math.max(0, entry.weight);
  if (total <= 0) return asteroid.composition[0].id;
  let roll = random() * total;
  for (const entry of asteroid.composition) {
    roll -= Math.max(0, entry.weight);
    if (roll <= 0) return entry.id;
  }
  return asteroid.composition[0].id;
}
