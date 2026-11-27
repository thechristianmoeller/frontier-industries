/**
 * In-page self test. Runs with ?selftest=1 and writes a PASS/FAIL report into
 * #probe (and window.__FS_SELFTEST) so a headless browser can verify the build
 * without a human at the keyboard.
 */
import * as THREE from '../vendor/three.module.js';
import { GAME_DATA, LAYOUT, MODULE_BY_ID, RESOURCE_BY_ID, TUNING } from './gamedata.js';
import { SAVE_KEY } from './state.js';

export function runSelfTest(game) {
  const results = [];
  const { state, ship, world } = game;
  const before = state.snapshot(ship.serialize());
  const previousSave = safeGet(SAVE_KEY);
  const beforePose = ship.serialize();
  const beforeModules = state.modules.map((m) => ({ ...m }));

  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name, ok: true, detail: detail || '' });
    } catch (err) {
      results.push({ name, ok: false, detail: err.message });
    }
  };
  const assert = (cond, message) => {
    if (!cond) throw new Error(message);
  };

  check('field: 54 asteroids, 6 starter, unique ids', () => {
    assert(game.asteroids.length === 54, `expected 54, got ${game.asteroids.length}`);
    const starter = game.asteroids.filter((a) => a.starter).length;
    assert(starter === 6, `expected 6 starter, got ${starter}`);
    const ids = new Set(game.asteroids.map((a) => a.id));
    assert(ids.size === 54, 'ids are not unique');
    for (const a of game.asteroids) {
      assert(a.id.startsWith('AST_'), `bad id ${a.id}`);
      assert(a.remaining > 0 && a.remaining <= 320, `bad richness ${a.remaining}`);
      assert(a.composition.length === 3, 'composition should have 3 resources');
    }
    return 'AST_001..AST_054, richness 70..320, 3-part compositions';
  });

  check('cargo: 60 m3 cap is enforced by volume', () => {
    state.cargo = {};
    const accepted = state.addUnits('iron_ore', 100);
    assert(accepted === 60, `accepted ${accepted}, expected 60`);
    assert(Math.abs(state.usedVolume() - 60) < 1e-6, `used ${state.usedVolume()}`);
    state.cargo = {};
    state.addUnits('iron_ingot', 10);
    assert(Math.abs(state.usedVolume() - 8) < 1e-6, `ingot volume ${state.usedVolume()}`);
    state.cargo = {};
    return 'iron_ore 1.0 m3/u, iron_ingot 0.8 m3/u, cap 60';
  });

  check('market: selling pays base price and depresses the index', () => {
    state.cargo = { iron_ore: 10 };
    state.credits = 0;
    state.priceIndex = {};
    const result = state.sell('iron_ore', 10);
    assert(result.sold === 10, 'did not sell all');
    assert(Math.abs(result.revenue - 140) < 0.01, `revenue ${result.revenue}`);
    assert(Math.abs(result.index - (1 - 0.035)) < 1e-6, `index ${result.index}`);
    assert(Math.abs(state.credits - 140) < 0.01, `credits ${state.credits}`);
    const beforeRecovery = state.indexOf('iron_ore');
    state.tick(1);
    const after = state.indexOf('iron_ore');
    assert(after > beforeRecovery, 'index did not recover');
    assert(Math.abs(after - (beforeRecovery + 0.012)) < 1e-6, `recovery step ${after}`);
    state.tick(10);
    assert(Math.abs(state.indexOf('iron_ore') - 1) < 1e-9, 'index did not clamp at 1.0');
    state.cargo = {};
    state.credits = GAME_DATA.settings.starting_credits;
    state.priceIndex = {};
    return '10 iron @14 = 140 cr, index 1.00 -> 0.965, +0.012/s recovery';
  });

  check('mining: laser extracts ore and depletes the rock', () => {
    const rock = game.asteroids.find((a) => a.starter);
    const st = state.asteroid(rock.id);
    st.remaining = st.initial;
    state.cargo = {};
    state.credits = 5000;
    const target = new THREE.Vector3(...rock.position);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion());
    const from = target.clone().addScaledVector(new THREE.Vector3(1, 0, 0), 40);
    const forward = target.clone().sub(from).normalize();
    ship.position.copy(from);
    ship.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), forward);
    ship.energy = TUNING.maxEnergy;
    ship.updateMining(0.05, false);
    const hit = ship.computeBeam().asteroid;
    assert(hit, 'beam found no asteroid in the starter cluster');
    const hitState = state.asteroid(hit.id);
    hitState.remaining = hitState.initial;
    const startRemaining = hitState.remaining;
    let mined = 0;
    for (let i = 0; i < 300; i += 1) {
      const events = ship.updateMining(0.05, true);
      for (const event of events) if (event.type === 'mined') mined += event.units;
    }
    assert(mined > 0, 'laser extracted nothing');
    assert(hitState.remaining < startRemaining, `asteroid ${hit.id} did not deplete`);
    assert(state.usedVolume() > 0, 'cargo stayed empty');
    assert(ship.beamHit?.asteroid?.id === hit.id, `beam hit ${ship.beamHit?.asteroid?.id}`);
    ship.updateMining(0.05, false);
    const endRemaining = hitState.remaining;
    state.cargo = {};
    hitState.remaining = hitState.initial;
    void dir;
    return `${mined} units in 15 s from ${hit.id}, ${startRemaining.toFixed(0)} -> ${endRemaining.toFixed(0)} left`;
  });

  check('refining: consumes inputs, finishes on sim time, respects modules', () => {
    state.cargo = { iron_ore: 6 };
    state.credits = 1000;
    state.modules = [];
    state.jobs = [];
    state.time = 100;
    const start = state.startRefine('refine_iron');
    assert(start.ok, start.error);
    assert(state.amount('iron_ore') === 0, 'inputs not consumed');
    assert(Math.abs(state.jobs[0].duration - 18) < 1e-6, `duration ${state.jobs[0].duration}`);
    state.tick(19);
    assert(state.jobs.length === 0, 'job did not complete');
    assert(state.amount('iron_ingot') === 3, `ingots ${state.amount('iron_ingot')}`);

    state.cargo = { iron_ore: 6 };
    state.modules = [
      { moduleId: 'refinery_module', siteId: 'SITE_B', y: 9, z: 0 },
      { moduleId: 'refinery_module', siteId: 'SITE_C', y: 9, z: -16 },
    ];
    const start2 = state.startRefine('refine_iron');
    assert(start2.ok, start2.error);
    assert(Math.abs(state.jobs[0].duration - 9) < 1e-6, `boosted duration ${state.jobs[0].duration}`);
    state.jobs = [];
    state.modules = [];
    state.cargo = {};
    return '6 iron_ore -> 3 iron_ingot in 18 s; 2 refineries -> 9 s';
  });

  check('construction: grid snap, berth bounds, overlap, credits', () => {
    state.modules = [];
    state.credits = 10000;
    const berth = state.berthById('SITE_A');
    const snapped = state.snap(10.9, 17.1, berth);
    assert(snapped.y === 11 && snapped.z === 18, `snap ${snapped.y},${snapped.z}`);
    assert(state.placementCheck('solar_array', berth, 9, 16).ok, 'centre berth rejected');
    const placed = state.placeModule('solar_array', berth, 9, 16);
    assert(placed.ok, placed.reason);
    assert(Math.abs(state.credits - 8400) < 1e-6, `credits ${state.credits}`);
    const overlap = state.placementCheck('storage_module', berth, 9, 16);
    assert(!overlap.ok && /occupied/.test(overlap.reason), `overlap: ${overlap.reason}`);
    const overhang = state.placementCheck('solar_array', berth, 15, 16);
    assert(!overhang.ok && /overhang/.test(overhang.reason), `overhang: ${overhang.reason}`);
    const outside = state.placementCheck('solar_array', state.berthById('SITE_C'), 9, 20);
    assert(!outside.ok, 'outside berth accepted');
    const poor = state.placementCheck('solar_array', state.berthById('SITE_B'), 9, 0);
    state.credits = 100;
    const broke = state.placementCheck('solar_array', state.berthById('SITE_B'), 9, 0);
    assert(poor.ok && !broke.ok, 'credit gate failed');
    state.credits = 10000;
    return 'snap 2 m; SITE_A centre ok; duplicate + overhang + out-of-berth rejected';
  });

  check('save/load: credits, cargo, modules, index, ship pose round-trip', () => {
    state.credits = 4242;
    state.cargo = { iron_ore: 7, glass: 2 };
    state.priceIndex = { iron_ore: 0.91, glass: 1.14 };
    state.modules = [{ moduleId: 'solar_array', siteId: 'SITE_A', y: 9, z: 16 }];
    state.time = 321.5;
    ship.position.set(12.5, -4, -77);
    ship.quaternion.setFromEuler(new THREE.Euler(0.2, 0.4, -0.1));
    const saved = state.save(ship.serialize());
    assert(saved, 'save returned null');
    state.credits = 1;
    state.cargo = {};
    state.modules = [];
    state.priceIndex = {};
    assert(state.load(), 'load returned false');
    assert(Math.abs(state.credits - 4242) < 0.01, `credits ${state.credits}`);
    assert(state.amount('iron_ore') === 7 && state.amount('glass') === 2, 'cargo mismatch');
    assert(state.modules.length === 1 && state.modules[0].siteId === 'SITE_A', 'modules mismatch');
    assert(Math.abs(state.indexOf('iron_ore') - 0.91) < 1e-6, 'index mismatch');
    assert(Math.abs(state.time - 321.5) < 1e-6, 'time mismatch');
    assert(Math.abs(state.ship.position[0] - 12.5) < 1e-6, 'ship position mismatch');
    world.syncModules();
    return 'localStorage round-trip: 4242 cr, 2 cargo lines, 1 module, index 0.91';
  });

  check('render: scene draws geometry (WebGL alive)', () => {
    world.update(0.016);
    const info = world.renderer.info.render;
    assert(info.calls > 5, `draw calls ${info.calls}`);
    assert(info.triangles > 1000, `triangles ${info.triangles}`);
    assert(!world.renderer.getContext().isContextLost(), 'GL context lost');
    return `${info.calls} draw calls, ${info.triangles} triangles`;
  });

  // ---- restore the pre-test state ----------------------------------------
  try {
    state.applySnapshot(before);
    state.jobs = [];
    state.modules = beforeModules.map((m) => ({ ...m }));
    state.credits = before.credits;
    for (const a of game.asteroids) {
      const saved = before.asteroids[a.id];
      const st = state.asteroid(a.id);
      if (st && saved !== undefined) st.remaining = saved;
    }
  } catch (err) {
    results.push({ name: 'restore', ok: false, detail: err.message });
  }
  ship.applyPose(beforePose);
  world.syncModules();
  world.updateAsteroids();
  game.ui.close();
  game.ui.setMode('menu');
  game.mode = 'menu';
  game.enterMenu();

  if (previousSave === null) safeRemove(SAVE_KEY);
  else safeSet(SAVE_KEY, previousSave);

  const failures = results.filter((r) => !r.ok);
  const lines = results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  -- ${r.detail}`);
  const text = `FRONTIER INDUSTRIES SELFTEST\n${lines.join('\n')}\nRESULT ${failures.length === 0 ? 'PASS' : 'FAIL'} (${results.length - failures.length}/${results.length})`;
  return { ok: failures.length === 0, results, text };
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage disabled */
  }
}

function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage disabled */
  }
}
