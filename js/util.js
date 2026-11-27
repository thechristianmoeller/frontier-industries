/** Small math, colour and canvas helpers shared by the rest of the game. */

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));

/** Frame-rate independent exponential smoothing (the UE VInterpTo feel). */
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * Math.max(0, dt)));

export const dampVec3 = (out, target, lambda, dt) => {
  const t = 1 - Math.exp(-lambda * Math.max(0, dt));
  out.x += (target.x - out.x) * t;
  out.y += (target.y - out.y) * t;
  out.z += (target.z - out.z) * t;
  return out;
};

export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const fmt = (n, digits = 0) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pad = (s, n) => String(s).padEnd(n, ' ');

/**
 * Unreal's FRandomStream is a 32-bit LCG. Reproducing it here keeps the
 * asteroid field deterministic across reloads (stable ids for the save file),
 * and keeps the distribution identical to the native build's generator.
 */
export class UEStream {
  constructor(seed) {
    this.seed = seed | 0;
  }

  getFraction() {
    // Top 23 bits of the unsigned seed, exactly as FRandomStream::GetFraction.
    return ((this.seed >>> 8) & 0xffffff) / 16777216;
  }

  frand() {
    this.seed = (Math.imul(this.seed, 196314165) + 907633515) | 0;
    return this.getFraction();
  }

  frandRange(min, max) {
    return min + (max - min) * this.frand();
  }

  randRange(min, max) {
    return min + Math.floor(this.frand() * (max - min + 1));
  }
}

/** Deterministic 0..1 hash, handy for per-instance art variation. */
export function hash01(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Radial soft sprite used for stars and engine glow (avoids a shader). */
export function glowSprite() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(210,240,255,0.75)');
  grad.addColorStop(1, 'rgba(120,200,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export function rgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
