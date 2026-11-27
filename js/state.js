/**
 * GameState: the entire authoritative simulation outside flight physics.
 *
 * Credits, cargo volume, market price indices, refining jobs, placed station
 * modules and asteroid depletion all live here, so they can be saved, loaded and
 * unit-tested without touching three.js. Flight position is owned by the ship
 * controller and written in at save time.
 *
 * Numbers follow Systems/FSSimSubsystem.cpp and Core/FSInventoryComponent.cpp.
 */
import {
  GAME_DATA,
  RESOURCE_BY_ID,
  MODULE_BY_ID,
  RECIPE_BY_ID,
  LAYOUT,
  TUNING,
  TIERS,
} from './gamedata.js';

export const SAVE_KEY = 'frontier_industries_web_v1';

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export class GameState {
  constructor(asteroids) {
    this.asteroids = asteroids;
    this.reset();
  }

  reset() {
    this.credits = GAME_DATA.settings.starting_credits;
    this.cargo = {};
    this.modules = [];
    this.priceIndex = {};
    this.jobs = [];
    this.time = 0;
    this.energy = TUNING.maxEnergy;
    this.ship = { position: [...LAYOUT.shipSpawn], quaternion: [0, 0, 0, 1], docked: false };
    this.asteroidState = new Map(
      this.asteroids.map((a) => [a.id, { initial: a.initial, remaining: a.initial }]),
    );
  }

  // ---- cargo --------------------------------------------------------------
  resource(id) {
    return RESOURCE_BY_ID[id] || null;
  }

  volumeOf(id) {
    return this.resource(id)?.volume ?? 1;
  }

  usedVolume() {
    let total = 0;
    for (const [id, amount] of Object.entries(this.cargo)) {
      total += this.volumeOf(id) * amount;
    }
    return total;
  }

  freeVolume() {
    return Math.max(0, TUNING.cargoCapacity - this.usedVolume());
  }

  amount(id) {
    return this.cargo[id] || 0;
  }

  /** Adds as many units as physically fit; returns the accepted count. */
  addUnits(id, units) {
    if (!RESOURCE_BY_ID[id] || units <= 0) return 0;
    const perUnit = this.volumeOf(id);
    const fits = Math.floor(this.freeVolume() / perUnit + 1e-6);
    const accepted = Math.min(Math.floor(units), Math.max(0, fits));
    if (accepted <= 0) return 0;
    this.cargo[id] = (this.cargo[id] || 0) + accepted;
    return accepted;
  }

  removeUnits(id, units) {
    const have = this.cargo[id] || 0;
    const removed = Math.min(have, Math.max(0, Math.floor(units)));
    if (removed <= 0) return 0;
    this.cargo[id] = have - removed;
    if (this.cargo[id] <= 0) delete this.cargo[id];
    return removed;
  }

  sortedCargo() {
    return Object.entries(this.cargo)
      .filter(([, amount]) => amount > 0)
      .map(([id, amount]) => ({ id, amount, def: RESOURCE_BY_ID[id] }))
      .sort((a, b) => {
        const ca = a.def?.category || '';
        const cb = b.def?.category || '';
        if (ca !== cb) return ca < cb ? -1 : 1;
        return (a.def?.display || a.id).localeCompare(b.def?.display || b.id);
      });
  }

  // ---- market -------------------------------------------------------------
  indexOf(id) {
    return this.priceIndex[id] ?? 1;
  }

  moduleDemandBonus() {
    let bonus = 0;
    for (const placed of this.modules) {
      bonus += MODULE_BY_ID[placed.moduleId]?.price_bonus ?? 0;
    }
    return bonus;
  }

  price(id) {
    const def = RESOURCE_BY_ID[id];
    if (!def) return 0;
    return def.price * this.indexOf(id) * (1 + this.moduleDemandBonus());
  }

  addCredits(amount) {
    this.credits = Math.max(0, this.credits + amount);
  }

  spendCredits(amount) {
    if (amount <= 0) return true;
    if (this.credits + 1e-6 < amount) return false;
    this.credits -= amount;
    return true;
  }

  /** SellFromHold: revenue at the pre-sale price, then the local index drops. */
  sell(id, units) {
    const available = this.amount(id);
    const selling = Math.min(available, Math.max(0, Math.floor(units)));
    if (selling <= 0) return { sold: 0, revenue: 0, unitPrice: 0 };
    const unitPrice = this.price(id);
    const revenue = unitPrice * selling;
    this.removeUnits(id, selling);
    this.addCredits(revenue);
    const index = clampIndex(this.indexOf(id) - TUNING.sellPressure * selling);
    this.priceIndex[id] = index;
    return { sold: selling, revenue, unitPrice, index };
  }

  sellAll() {
    const sales = [];
    let total = 0;
    for (const item of this.sortedCargo()) {
      const result = this.sell(item.id, item.amount);
      if (result.sold > 0) {
        sales.push({ id: item.id, ...result });
        total += result.revenue;
      }
    }
    return { sales, total };
  }

  // ---- refining -----------------------------------------------------------
  refineMultiplier() {
    const refineries = this.modules.filter((m) => m.moduleId === 'refinery_module').length;
    return 1 + TUNING.refineBonusPerModule * refineries;
  }

  canRefine(recipeId) {
    const recipe = RECIPE_BY_ID[recipeId];
    if (!recipe) return { ok: false, error: 'Unknown recipe' };
    for (const input of recipe.inputs) {
      if (this.amount(input.id) < input.amount) {
        return {
          ok: false,
          error: `Need ${input.amount} ${RESOURCE_BY_ID[input.id].display} (have ${this.amount(input.id)})`,
        };
      }
    }
    const outDef = RESOURCE_BY_ID[recipe.output];
    const outputVolume = (outDef?.volume ?? 1) * recipe.output_amount;
    let inputVolume = 0;
    for (const input of recipe.inputs) {
      inputVolume += (RESOURCE_BY_ID[input.id]?.volume ?? 1) * input.amount;
    }
    // Space freed by consuming the inputs counts, exactly like the native check.
    if (this.freeVolume() + inputVolume + 1e-6 < outputVolume) {
      return { ok: false, error: 'Not enough cargo space for the output' };
    }
    return { ok: true, error: '' };
  }

  startRefine(recipeId) {
    const check = this.canRefine(recipeId);
    if (!check.ok) return check;
    const recipe = RECIPE_BY_ID[recipeId];
    for (const input of recipe.inputs) this.removeUnits(input.id, input.amount);
    this.jobs.push({
      recipeId,
      start: this.time,
      duration: recipe.seconds / this.refineMultiplier(),
      done: false,
    });
    return { ok: true, error: '' };
  }

  jobProgress(job) {
    if (!job.duration) return 1;
    return Math.min(1, Math.max(0, (this.time - job.start) / job.duration));
  }

  // ---- construction -------------------------------------------------------
  berthById(siteId) {
    return LAYOUT.berths.find((b) => b.id === siteId) || null;
  }

  moduleHalfExtent(moduleId) {
    const def = MODULE_BY_ID[moduleId];
    if (!def) return [0, 0, 0];
    // gamedata extents are UE half-extents in centimetres.
    return [def.extent[0] / 100, def.extent[1] / 100, def.extent[2] / 100];
  }

  /** Snap a berth-plane hit to the 2 m build grid, relative to the berth centre. */
  snap(y, z, berth) {
    const g = LAYOUT.gridSnap;
    return {
      y: berth.y + Math.round((y - berth.y) / g) * g,
      z: berth.z + Math.round((z - berth.z) / g) * g,
    };
  }

  placementCheck(moduleId, berth, y, z) {
    const def = MODULE_BY_ID[moduleId];
    if (!def) return { ok: false, reason: 'Unknown module' };
    if (!berth) return { ok: false, reason: 'no berth under the aim' };

    const half = this.moduleHalfExtent(moduleId);
    const dy = Math.abs(y - berth.y);
    const dz = Math.abs(z - berth.z);
    if (dy + half[1] > LAYOUT.berthHalf + 1e-6 || dz + half[2] > LAYOUT.berthHalf + 1e-6) {
      return { ok: false, reason: 'module overhangs the berth' };
    }

    for (const placed of this.modules) {
      if (placed.siteId !== berth.id) continue;
      const other = this.moduleHalfExtent(placed.moduleId);
      const oy = Math.abs(placed.y - y);
      const oz = Math.abs(placed.z - z);
      if (oy < (other[1] + half[1]) * 1.05 && oz < (other[2] + half[2]) * 1.05) {
        return { ok: false, reason: 'slot already occupied' };
      }
    }
    if (this.credits + 1e-6 < def.cost) {
      return { ok: false, reason: `need ${def.cost} cr - you have ${Math.floor(this.credits)}` };
    }
    return { ok: true, reason: `${berth.id} at ${y.toFixed(0)}, ${z.toFixed(0)}` };
  }

  placeModule(moduleId, berth, y, z) {
    const check = this.placementCheck(moduleId, berth, y, z);
    if (!check.ok) return check;
    if (!this.spendCredits(MODULE_BY_ID[moduleId].cost)) {
      return { ok: false, reason: 'Insufficient credits' };
    }
    const placed = { moduleId, siteId: berth.id, y, z };
    this.modules.push(placed);
    return { ok: true, reason: check.reason, placed };
  }

  countModules(moduleId) {
    return this.modules.filter((m) => m.moduleId === moduleId).length;
  }

  tierIndex() {
    const built = this.modules.length;
    if (built >= 3) return 3;
    if (built >= 2) return 2;
    if (built >= 1) return 1;
    return 0;
  }

  tier() {
    return TIERS[this.tierIndex()];
  }

  // ---- asteroids ----------------------------------------------------------
  asteroid(id) {
    return this.asteroidState.get(id) || null;
  }

  remainingOf(id) {
    return this.asteroidState.get(id)?.remaining ?? 0;
  }

  fractionOf(id) {
    const s = this.asteroid(id);
    if (!s || s.initial <= 0) return 0;
    return Math.min(1, Math.max(0, s.remaining / s.initial));
  }

  /** AFSAsteroid::Extract: take up to `units`, return what came out. */
  extract(id, units) {
    const st = this.asteroid(id);
    const def = this.asteroids.find((a) => a.id === id);
    if (!st || !def || st.remaining <= 0 || units <= 0) return null;
    const take = Math.min(Math.floor(units), Math.floor(st.remaining));
    if (take <= 0) return null;

    let total = 0;
    for (const entry of def.composition) total += Math.max(0, entry.weight);
    let roll = Math.random() * Math.max(1, total);
    let resourceId = def.composition[0].id;
    for (const entry of def.composition) {
      roll -= Math.max(0, entry.weight);
      if (roll <= 0) {
        resourceId = entry.id;
        break;
      }
    }

    st.remaining = Math.max(0, st.remaining - take);
    return { resourceId, units: take, depleted: st.remaining <= 0.01 };
  }

  putBack(id, units) {
    const st = this.asteroid(id);
    if (!st) return;
    st.remaining = Math.min(st.initial, st.remaining + units);
  }

  // ---- time ---------------------------------------------------------------
  /** Advances markets and refining. Returns events for the HUD/toasts. */
  tick(dt) {
    this.time += dt;
    const events = [];

    for (const id of Object.keys(this.priceIndex)) {
      const index = this.priceIndex[id];
      // FInterpConstantTo toward 1.0 at 0.012/s.
      const step = TUNING.priceRecovery * dt;
      this.priceIndex[id] =
        Math.abs(index - 1) <= step ? 1 : index + Math.sign(1 - index) * step;
    }

    for (const job of this.jobs) {
      if (job.done) continue;
      if (this.time - job.start >= job.duration) {
        job.done = true;
        const recipe = RECIPE_BY_ID[job.recipeId];
        if (recipe) {
          const added = this.addUnits(recipe.output, recipe.output_amount);
          events.push({
            type: 'refine',
            recipeId: job.recipeId,
            output: recipe.output,
            wanted: recipe.output_amount,
            added,
          });
        }
      }
    }
    this.jobs = this.jobs.filter((job) => !job.done);
    return events;
  }

  activeJobs() {
    return this.jobs.filter((job) => !job.done);
  }

  // ---- persistence --------------------------------------------------------
  snapshot(shipTransform = null) {
    const asteroids = {};
    for (const [id, st] of this.asteroidState) asteroids[id] = Math.round(st.remaining * 100) / 100;
    return {
      v: 1,
      savedAt: new Date().toISOString(),
      credits: this.credits,
      cargo: { ...this.cargo },
      modules: this.modules.map((m) => ({ ...m })),
      priceIndex: { ...this.priceIndex },
      jobs: this.jobs.map((j) => ({
        recipeId: j.recipeId,
        remaining: Math.max(0, j.duration - (this.time - j.start)),
        duration: j.duration,
      })),
      time: this.time,
      asteroids,
      ship: shipTransform
        ? { ...shipTransform, energy: this.energy }
        : { ...this.ship, energy: this.energy },
    };
  }

  applySnapshot(data) {
    if (!data || typeof data !== 'object') return false;
    if (!Array.isArray(data.modules)) return false;

    this.credits = Math.max(0, num(data.credits, GAME_DATA.settings.starting_credits));
    this.cargo = {};
    for (const [id, amount] of Object.entries(data.cargo || {})) {
      if (RESOURCE_BY_ID[id] && Number.isFinite(Number(amount)) && Number(amount) > 0) {
        this.cargo[id] = Math.floor(Number(amount));
      }
    }
    this.modules = data.modules
      .filter((m) => m && MODULE_BY_ID[m.moduleId] && this.berthById(m.siteId))
      .map((m) => ({
        moduleId: m.moduleId,
        siteId: m.siteId,
        y: num(m.y),
        z: num(m.z),
      }));
    this.priceIndex = {};
    for (const [id, value] of Object.entries(data.priceIndex || {})) {
      if (RESOURCE_BY_ID[id]) {
        this.priceIndex[id] = Math.min(TUNING.indexMax, Math.max(TUNING.indexMin, num(value, 1)));
      }
    }
    this.time = Math.max(0, num(data.time));
    this.jobs = Array.isArray(data.jobs)
      ? data.jobs
          .filter((j) => j && RECIPE_BY_ID[j.recipeId])
          .map((j) => {
            const duration = Math.max(
              0.1,
              num(j.duration, RECIPE_BY_ID[j.recipeId].seconds),
            );
            const remaining = Math.min(duration, Math.max(0, num(j.remaining, duration)));
            return {
              recipeId: j.recipeId,
              start: this.time - (duration - remaining),
              duration,
              done: false,
            };
          })
      : [];
    for (const a of this.asteroids) {
      const saved = data.asteroids?.[a.id];
      const st = this.asteroidState.get(a.id);
      if (st) st.remaining = Math.min(st.initial, Math.max(0, num(saved, st.initial)));
    }
    this.energy = Math.min(TUNING.maxEnergy, Math.max(0, num(data.ship?.energy, TUNING.maxEnergy)));
    if (data.ship && Array.isArray(data.ship.position)) this.ship = { ...data.ship };
    return true;
  }

  save(shipTransform = null) {
    try {
      const payload = this.snapshot(shipTransform);
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      return payload;
    } catch (err) {
      console.warn('Save failed', err);
      return null;
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      return this.applySnapshot(JSON.parse(raw));
    } catch (err) {
      console.warn('Load failed', err);
      return false;
    }
  }

  static hasSave() {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  static clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* storage disabled */
    }
  }

  static readSaveDate() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw).savedAt || null;
    } catch {
      return null;
    }
  }
}

function clampIndex(value) {
  return Math.min(TUNING.indexMax, Math.max(TUNING.indexMin, value));
}
