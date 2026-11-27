/**
 * Frontier Industries — browser build entry point.
 *
 * Wires the simulation (GameState), the scene (World), the flight and on-foot
 * controllers, the menu/HUD (UI) and the input map together, and runs the loop.
 * No build step, no dependencies beyond the vendored three.js module.
 */
import * as THREE from '../vendor/three.module.js';
import { LAYOUT, MODULE_BY_ID, TUNING, GAME_DATA } from './gamedata.js';
import { generateAsteroids } from './asteroids.js';
import { GameState } from './state.js';
import { World } from './world.js';
import { ShipController } from './ship.js';
import { FootController } from './player.js';
import { UI } from './ui.js';
import { bindTouch } from './touch.js';
import { buildModule } from './models.js';

const params = new URLSearchParams(location.search);

class Game {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.asteroids = generateAsteroids();
    this.state = new GameState(this.asteroids);
    this.world = new World(this.canvas, this.asteroids);
    this.world.setState(this.state);
    this.ship = new ShipController(this.world, this.state);
    this.foot = new FootController(this.world);
    this.ui = new UI(this);

    this.mode = 'menu'; // menu | flight | station | build | paused
    this.keys = new Set();
    this.input = emptyInput();
    this.touch = { throttle: 0, strafe: 0, lift: 0, boost: false };
    this.touchActive = false;
    this.mouseNdc = new THREE.Vector2(0, 0);
    this.mouseInside = false;
    this.ghost = null;
    this.ghostMat = null;
    this.buildModuleId = null;
    this.buildCheck = null;
    this.lastTime = performance.now();
    this.frame = 0;
    this.lastMinedToast = 0;
    this.menuAngle = 0.4;

    this.bindInput();
    this.touchActive = bindTouch(this);
    this.enterMenu();
    window.__frontier = this;
    window.__FS_STATUS = 'booted';
    window.__fsDebug = () => this.debugState();
    window.__fsAimAt = (id, distance = 55) => this.debugAimAt(id, distance);
    window.__fsSetPose = (x, y, z, yaw = 0, pitch = 0) => this.debugSetPose(x, y, z, yaw, pitch);
    window.__fsScreenOf = (siteId) => this.debugScreenOf(siteId);
    window.__fsMine = (on) => {
      this.input.mining = Boolean(on);
      return this.input.mining;
    };

    requestAnimationFrame((t) => this.loop(t));

    if (params.get('selftest') === '1') {
      import('./selftest.js')
        .then(({ runSelfTest }) => runSelfTest(this))
        .then((report) => {
          this.ui.probe(report.text);
          console.log('SELFTEST', report.text);
          window.__FS_SELFTEST = report;
        })
        .catch((err) => {
          this.ui.probe('SELFTEST ERROR ' + err.message);
          console.error(err);
        });
    }

    if (params.get('auto')) this.applyAuto(params.get('auto'));
  }

  // -------------------------------------------------------------------------
  // input
  // -------------------------------------------------------------------------
  bindInput() {
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
      this.refreshInput();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.refreshInput();
    });

    // Mining is a held left button, NOT gated on pointer lock: pointer lock can
    // be denied (embedded browsers, automation, macOS permissions) and the laser
    // must still fire. We ask for the lock as a convenience, and ignore refusal.
    const primaryDown = (event) => {
      if (event.button !== 0 && event.pointerType !== 'mouse') return;
      if (this.ui.page) return;
      if (this.mode === 'flight') {
        this.input.mining = true;
        if (document.pointerLockElement !== this.canvas) this.requestLock();
        event.preventDefault();
      } else if (this.mode === 'station') {
        if (document.pointerLockElement !== this.canvas) this.requestLock();
      }
    };
    this.canvas.addEventListener('pointerdown', primaryDown);
    this.canvas.addEventListener('mousedown', primaryDown);
    window.addEventListener('pointerup', (event) => {
      if (event.button === 0) this.input.mining = false;
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.input.mining = false;
    });
    this.canvas.addEventListener('mouseleave', () => {
      // keep mining while the pointer is captured; only release if it is not
      if (document.pointerLockElement !== this.canvas) this.input.mining = false;
    });

    window.addEventListener('mousemove', (event) => {
      if (this.mode === 'build') {
        this.mouseNdc.set(
          (event.clientX / window.innerWidth) * 2 - 1,
          -(event.clientY / window.innerHeight) * 2 + 1,
        );
        return;
      }
      if (document.pointerLockElement !== this.canvas) return;
      if (this.mode === 'flight') {
        this.ship.mouseDelta.x += event.movementX;
        this.ship.mouseDelta.y += event.movementY;
      } else if (this.mode === 'station') {
        this.foot.addLook(event.movementX, event.movementY);
      }
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      this.ui.setPointerHint(!locked && !this.ui.page && (this.mode === 'flight' || this.mode === 'station'));
    });

    this.canvas.addEventListener('click', () => {
      if (this.mode === 'build' || this.ui.page) return;
      if (this.mode === 'flight' || this.mode === 'station') this.requestLock();
    });
  }

  requestLock() {
    if (this.touchActive) return;
    if (document.pointerLockElement === this.canvas) return;
    const promise = this.canvas.requestPointerLock?.();
    if (promise && promise.catch) promise.catch(() => {});
  }

  onKeyDown(event) {
    if (event.repeat && !['ShiftLeft', 'ShiftRight'].includes(event.code)) {
      // Menus and discrete actions ignore auto-repeat; held flight keys are read
      // from the key set instead.
    }
    this.keys.add(event.code);
    this.refreshInput();

    if (this.ui.page) {
      this.ui.handleKey(event.key);
      event.preventDefault();
      return;
    }

    if (this.mode === 'build') {
      if (event.key === 'f' || event.key === 'F' || event.key === 'Enter') {
        this.confirmBuild();
      } else if (event.key === 'q' || event.key === 'Q' || event.key === 'Escape') {
        this.cancelBuild();
      }
      event.preventDefault();
      return;
    }

    if (event.code === 'Tab') {
      event.preventDefault();
      this.openContextMenu();
      return;
    }
    if (event.code === 'Escape') {
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
        return;
      }
      this.openContextMenu();
      return;
    }

    if (this.mode === 'flight') {
      if (event.code === 'KeyY') this.ship.toggleCamera();
      if (event.code === 'KeyF') this.tryDock();
      if (event.code === 'Space') event.preventDefault();
    } else if (this.mode === 'station') {
      if (event.code === 'KeyF') this.interact();
      if (event.code === 'KeyV') this.undock('Returned to the ship.');
      if (event.code === 'KeyY') this.foot.lookAtCamera();
    }
  }

  refreshInput() {
    const k = this.keys;
    const pressed = (...codes) => codes.some((c) => k.has(c));
    // Touch only overrides an axis it is actually pushing; a resting stick reads
    // zero and leaves the keyboard value alone.
    const t = this.touchActive ? this.touch : { throttle: 0, strafe: 0, lift: 0, boost: false };
    const mix = (keyboard, touch) => (Math.abs(touch) > 0.02 ? touch : keyboard);
    if (this.mode === 'flight') {
      this.input.throttle = mix((pressed('KeyW') ? 1 : 0) - (pressed('KeyS') ? 1 : 0), t.throttle);
      this.input.strafe = mix((pressed('KeyD') ? 1 : 0) - (pressed('KeyA') ? 1 : 0), t.strafe);
      this.input.lift = mix((pressed('Space') ? 1 : 0) - (pressed('ControlLeft', 'ControlRight') ? 1 : 0), t.lift);
      this.input.roll = (pressed('KeyE') ? 1 : 0) - (pressed('KeyQ') ? 1 : 0);
      this.input.pitch = (pressed('ArrowUp') ? 1 : 0) - (pressed('ArrowDown') ? 1 : 0);
      this.input.yaw = (pressed('ArrowLeft') ? 1 : 0) - (pressed('ArrowRight') ? 1 : 0);
      this.input.boost = pressed('ShiftLeft', 'ShiftRight') || t.boost;
    } else if (this.mode === 'station') {
      this.input.forward = mix((pressed('KeyW') ? 1 : 0) - (pressed('KeyS') ? 1 : 0), t.throttle);
      this.input.strafe = mix((pressed('KeyD') ? 1 : 0) - (pressed('KeyA') ? 1 : 0), t.strafe);
      this.input.sprint = pressed('ShiftLeft', 'ShiftRight') || t.boost;
    }
  }

  // -------------------------------------------------------------------------
  // flow
  // -------------------------------------------------------------------------
  enterMenu() {
    this.mode = 'menu';
    this.foot.enabled = false;
    this.world.setMode('flight');
    this.world.ship.visible = true;
    this.ui.setMode('menu');
    this.ui.open('title');
    this.menuAngle = Math.atan2(this.world.camera.position.z, this.world.camera.position.x);
  }

  startNewCareer() {
    this.state.reset();
    this.ship.resetToSpawn();
    this.ship.setCameraMode('chase');
    this.world.setState(this.state);
    this.world.engineGlow = 0;
    this.mode = 'flight';
    this.foot.enabled = false;
    this.world.setMode('flight');
    this.ui.close();
    this.ui.setMode('flight');
    this.ui.toast(`Mining licence issued. ${GAME_DATA.settings.starting_credits} credits on account.`, 4.2);
    this.requestLock();
  }

  continueCareer() {
    if (!this.state.load()) {
      this.startNewCareer();
      this.ui.toast('No readable save — new career started.');
      return;
    }
    this.world.setState(this.state);
    this.world.syncModules();
    this.ship.applyPose(this.state.ship);
    this.ship.setCameraMode('chase');
    this.ui.close();
    if (this.state.ship.docked) {
      this.enterStation(false);
      this.ui.toast('Career loaded. Docked at Port Haven.');
    } else {
      this.mode = 'flight';
      this.foot.enabled = false;
      this.world.setMode('flight');
      this.ui.setMode('flight');
      this.ui.toast('Career loaded. Flight deck.');
    }
  }

  saveGame() {
    const payload = this.state.save(this.ship.serialize());
    if (!payload) {
      this.ui.toast('Save failed — browser storage unavailable.');
      return false;
    }
    this.ui.toast(`Career saved · ${Math.floor(this.state.credits)} cr · ${this.state.modules.length} module(s)`);
    this.ui.refresh();
    return true;
  }

  loadGame() {
    if (!this.state.load()) {
      this.ui.toast('No readable save in slot 0.');
      return false;
    }
    this.world.setState(this.state);
    this.world.syncModules();
    this.ship.applyPose(this.state.ship);
    this.ui.close();
    if (this.state.ship.docked) {
      this.enterStation(false);
      this.ui.toast('Career loaded. Docked at Port Haven.');
    } else {
      this.mode = 'flight';
      this.foot.enabled = false;
      this.world.setMode('flight');
      this.ui.setMode('flight');
      this.ui.toast('Career loaded. Flight deck.');
    }
    return true;
  }

  returnToMainMenu() {
    this.ship.docked = false;
    this.state.ship.docked = false;
    this.ship.resetToSpawn();
    this.removeGhost();
    this.mode = 'menu';
    this.foot.enabled = false;
    this.world.setMode('flight');
    this.world.ship.visible = true;
    this.ui.setMode('menu');
    this.ui.open('title');
    this.menuAngle = Math.atan2(this.world.camera.position.z, this.world.camera.position.x);
  }

  openContextMenu() {
    if (this.mode === 'flight' || this.mode === 'paused') {
      this.mode = 'paused';
      this.input = emptyInput();
      this.ui.open('pause');
    } else if (this.mode === 'station') {
      this.ui.open('dock');
    }
  }

  closeMenu() {
    this.ui.close();
    if (this.mode === 'paused') {
      this.mode = 'flight';
      this.world.setMode('flight');
      this.ui.setMode('flight');
      this.ship.snapCamera();
    } else if (this.mode === 'station') {
      this.ui.setMode('station');
      this.foot.lookAtCamera();
    } else if (this.mode === 'flight') {
      this.ui.setMode('flight');
    }
  }

  /** Menu actions come from UI, already filtered for disabled entries. */
  menuAction(action, entry) {
    switch (action) {
      case 'new':
        this.startNewCareer();
        break;
      case 'continue':
        this.continueCareer();
        break;
      case 'resume':
        this.closeMenu();
        break;
      case 'save':
        this.saveGame();
        break;
      case 'load':
        this.loadGame();
        break;
      case 'mainmenu':
        this.returnToMainMenu();
        break;
      case 'market':
        this.ui.open('market');
        break;
      case 'refinery':
        this.ui.open('refinery');
        break;
      case 'construction':
        this.ui.open('construction');
        break;
      case 'undock':
        this.undock();
        break;
      case 'back':
        this.ui.open('dock');
        break;
      case 'sellAll': {
        const result = this.state.sellAll();
        if (result.sales.length) {
          this.ui.toast(
            `Sold ${result.sales.length} line(s) for ${Math.round(result.total)} cr · demand now +${Math.round(this.state.moduleDemandBonus() * 100)}%`,
          );
        } else {
          this.ui.toast('Hold is empty.');
        }
        this.ui.refresh();
        break;
      }
      case 'sell': {
        const amount = this.state.amount(entry.resourceId);
        const result = this.state.sell(entry.resourceId, amount);
        if (result.sold > 0) {
          this.ui.toast(
            `Sold ${result.sold} ${entry.label.toLowerCase()} for ${Math.round(result.revenue)} cr · index ${result.index.toFixed(2)}`,
          );
        } else {
          this.ui.toast('Nothing to sell.');
        }
        this.ui.refresh();
        break;
      }
      case 'refine': {
        const result = this.state.startRefine(entry.recipeId);
        if (result.ok) {
          this.ui.toast(`Refining started: ${entry.label.toLowerCase()}`);
        } else {
          this.ui.toast(result.error);
        }
        this.ui.refresh();
        break;
      }
      case 'buy':
        this.beginBuild(entry.moduleId);
        break;
      case 'quit':
        this.ui.toast('Close the browser tab to quit — the career stays in storage if saved.');
        break;
      default:
        break;
    }
  }

  // -------------------------------------------------------------------------
  // docking / on foot
  // -------------------------------------------------------------------------
  tryDock() {
    if (this.ship.inDockRange()) {
      this.dock();
    } else {
      this.ui.toast(
        `Docking clamp out of range (${this.ship.dockDistance().toFixed(0)} m, need ${LAYOUT.dockRadius} m).`,
      );
    }
  }

  dock() {
    this.ship.docked = true;
    this.state.ship.docked = true;
    this.ship.velocity.set(0, 0, 0);
    this.ship.energy = TUNING.maxEnergy;
    this.state.energy = this.ship.energy;
    this.input = emptyInput();
    this.enterStation(true);
    this.ui.toast('Docked at Port Haven — docking bay 3. TAB opens the station menu.', 4.5);
  }

  enterStation(showToast) {
    this.mode = 'station';
    this.foot.enabled = true;
    this.foot.reset();
    this.world.setMode('station');
    this.ui.close();
    this.ui.setMode('station');
    if (showToast) this.ui.setPointerHint(true);
    if (document.pointerLockElement === this.canvas) {
      // keep the mouse captured across the transition
    } else {
      this.ui.setPointerHint(true);
    }
  }

  undock(message = 'Undocked. Clear of the station.') {
    this.removeGhost();
    this.ship.docked = false;
    this.state.ship.docked = false;
    this.foot.enabled = false;
    this.ship.applyPose({
      position: [...LAYOUT.shipSpawn],
      quaternion: [0, 0, 0, 1],
      energy: this.state.energy,
      docked: false,
    });
    this.ship.velocity.set(0, 0, 0);
    this.mode = 'flight';
    this.world.setMode('flight');
    this.ui.close();
    this.ui.setMode('flight');
    this.ui.toast(message);
    this.ui.setPointerHint(true);
    this.input = emptyInput();
  }

  interact() {
    const focus = this.foot.focus;
    if (!focus) {
      this.ui.toast('Nothing in reach — walk to a console.');
      return;
    }
    if (focus.kind === 'terminal') this.ui.open('market');
    else if (focus.kind === 'refinery') this.ui.open('refinery');
    else if (focus.kind === 'build') this.ui.open('construction');
  }

  // -------------------------------------------------------------------------
  // construction
  // -------------------------------------------------------------------------
  beginBuild(moduleId) {
    const def = MODULE_BY_ID[moduleId];
    if (!def) return;
    if (this.state.credits < def.cost) {
      this.ui.toast(`Need ${def.cost} cr — you have ${Math.floor(this.state.credits)}.`);
      return;
    }
    this.removeGhost();
    this.buildModuleId = moduleId;
    this.ghost = buildModule(moduleId, this.world.materials, true);
    this.ghost.traverse((child) => {
      if (!this.ghostMat && child.isMesh && child.material) this.ghostMat = child.material;
    });
    this.world.scene.add(this.ghost);
    this.mode = 'build';
    this.foot.enabled = false;
    this.ui.close();
    this.ui.setMode('build');
    this.world.setMode('build');
    this.world.camera.position.set(3, 26, 0);
    this.world.camera.fov = 58;
    this.world.camera.updateProjectionMatrix();
    this.world.camera.lookAt(40, 8, 0);
    this.mouseNdc.set(0, 0);
    this.ui.toast(`${def.display}: aim at a berth, F to build, Q to cancel.`, 5);
  }

  updateBuild() {
    const check = this.ship.evaluatePlacement(this.buildModuleId, this.mouseNdc);
    this.buildCheck = check;
    if (this.ghost) {
      this.ghost.visible = Boolean(check.berth);
      if (check.berth) {
        this.ghost.position.set(LAYOUT.buildPlaneX, check.y, check.z);
      }
      if (this.ghostMat) {
        const color = check.valid ? '#1AC8FF' : '#FF7314';
        this.ghostMat.color.set(color);
        this.ghostMat.emissive.set(color);
      }
    }
  }

  confirmBuild() {
    const check = this.buildCheck;
    if (!check || !check.valid || !check.berth) {
      this.ui.toast(check ? check.reason : 'no berth under the cursor');
      return;
    }
    const result = this.state.placeModule(this.buildModuleId, check.berth, check.y, check.z);
    if (!result.ok) {
      this.ui.toast(result.reason);
      return;
    }
    const def = MODULE_BY_ID[this.buildModuleId];
    this.world.syncModules();
    this.removeGhost();
    this.mode = 'station';
    this.world.setMode('station');
    this.ui.setMode('station');
    this.foot.lookAtCamera();
    this.ui.open('construction');
    this.ui.toast(
      `${def.display} online · station demand +${Math.round(this.state.moduleDemandBonus() * 100)}% · ${Math.floor(this.state.credits)} cr left`,
      5,
    );
  }

  cancelBuild() {
    this.removeGhost();
    this.mode = 'station';
    this.world.setMode('station');
    this.ui.setMode('station');
    this.foot.lookAtCamera();
    this.ui.open('construction');
    this.ui.toast('Construction cancelled — no charge.');
  }

  removeGhost() {
    if (this.ghost) {
      this.world.scene.remove(this.ghost);
      this.ghost.traverse((child) => {
        if (child.isMesh) child.geometry?.dispose?.();
      });
      this.ghost = null;
    }
    this.ghostMat = null;
    this.buildCheck = null;
    this.buildModuleId = null;
  }

  // -------------------------------------------------------------------------
  // prompts / hud support
  // -------------------------------------------------------------------------
  getPrompt() {
    if (this.mode === 'build') {
      const check = this.buildCheck;
      if (!check) return 'AIM AT A BERTH · F BUILD · Q CANCEL';
      if (check.valid) {
        return `${check.berth.id.replace('SITE_', 'BERTH ')} · ${MODULE_BY_ID[this.buildModuleId].cost} CR · F BUILD · Q CANCEL`;
      }
      return `${String(check.reason).toUpperCase()} · Q CANCEL`;
    }
    if (this.mode === 'flight') {
      if (this.ship.miningActive) return 'MINING LASER FIRING · RELEASE LMB TO STOP';
      if (this.ship.inDockRange()) return 'F  DOCK AT PORT HAVEN';
      return '';
    }
    if (this.mode === 'station') return this.foot.getPrompt();
    return '';
  }

  /** Compact state probe for automated play-tests (no effect on gameplay). */
  debugState() {
    const target = this.ship.target;
    return {
      mode: this.mode,
      credits: Math.round(this.state.credits * 100) / 100,
      cargo: { ...this.state.cargo },
      cargoM3: Math.round(this.state.usedVolume() * 100) / 100,
      energy: Math.round(this.ship.energy * 100) / 100,
      targetId: target ? target.id : null,
      targetDistance: target
        ? Math.round(this.ship.targetInfo?.distance ?? 0)
        : null,
      speed: Math.round(this.ship.velocity.length() * 10) / 10,
      frames: this.frame,
      navLimit: this.ship.navLimit || 0,

      velocity: [
        Math.round(this.ship.velocity.x * 10) / 10,
        Math.round(this.ship.velocity.y * 10) / 10,
        Math.round(this.ship.velocity.z * 10) / 10,
      ],
      position: [
        Math.round(this.ship.position.x * 10) / 10,
        Math.round(this.ship.position.y * 10) / 10,
        Math.round(this.ship.position.z * 10) / 10,
      ],
      mining: this.ship.miningActive,
      pointerLocked: Boolean(document.pointerLockElement),
      hullVisible: this.world.ship.userData.hull.visible,
      cameraMode: this.ship.cameraMode,
      docked: this.ship.docked,
      asteroids: this.asteroids.length,
      modules: this.state.modules.length,
      errors: window.__FS_ERRORS.slice(),
    };
  }

  /** Test helper: screen pixel position of a berth centre. */
  debugScreenOf(siteId) {
    const berth = LAYOUT.berths.find((b) => b.id === siteId) || LAYOUT.berths[0];
    const v = new THREE.Vector3(LAYOUT.buildPlaneX, berth.y, berth.z).project(this.world.camera);
    return {
      x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth),
      y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight),
      ndc: [Number(v.x.toFixed(2)), Number(v.y.toFixed(2))],
      build: this.buildCheck,
    };
  }

  /** Test helper: place the ship at an explicit pose in open space. */
  debugSetPose(x, y, z, yaw = 0, pitch = 0) {
    this.ship.position.set(Number(x), Number(y), Number(z));
    this.ship.quaternion.setFromEuler(new THREE.Euler(Number(pitch), Number(yaw), 0, 'YXZ'));
    this.ship.velocity.set(0, 0, 0);
    this.ship.energy = TUNING.maxEnergy;
    this.ship.snapCamera();
    this.ship.syncModel();
    return this.debugState();
  }

  /** Test helper: park the ship in front of a known rock and face it. */
  debugAimAt(id, distance = 55) {
    const rock = this.asteroids.find((a) => a.id === id) || this.asteroids[0];
    const from = new THREE.Vector3(rock.position[0] + distance, rock.position[1], rock.position[2]);
    const forward = new THREE.Vector3(...rock.position).sub(from).normalize();
    this.ship.position.copy(from);
    this.ship.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), forward);
    this.ship.velocity.set(0, 0, 0);
    this.ship.snapCamera();
    this.ship.syncModel();
    this.ship.acquireTarget();
    return { id: rock.id, distance, at: [from.x, from.y, from.z] };
  }

  hasSave() {
    return GameState.hasSave();
  }

  readSaveDate() {
    return GameState.readSaveDate();
  }

  toast(text, seconds) {
    this.ui.toast(text, seconds);
  }

  // -------------------------------------------------------------------------
  // loop
  // -------------------------------------------------------------------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.frame += 1;
    if (this.touchSync) this.touchSync();

    if (this.mode === 'menu') {
      this.menuAngle += dt * 0.045;
      const r = 68;
      const camera = this.world.camera;
      camera.position.set(
        Math.cos(this.menuAngle) * r,
        24 + Math.sin(this.menuAngle * 0.7) * 5,
        Math.sin(this.menuAngle) * r,
      );
      // Aim left of the station so it sits in the right third, clear of the
      // title copy.
      const toStation = new THREE.Vector3(0, 5, 0).sub(camera.position);
      const right = new THREE.Vector3().crossVectors(toStation, new THREE.Vector3(0, 1, 0)).normalize();
      const look = new THREE.Vector3(0, 5, 0).addScaledVector(right, -16);
      camera.lookAt(look);
      camera.fov = 55;
      camera.updateProjectionMatrix();
      this.world.update(dt);
      this.ui.update(dt);
      return;
    }

    if (this.mode === 'paused') {
      this.world.update(dt);
      this.ui.update(dt);
      return;
    }

    if (this.mode === 'flight' || this.mode === 'station' || this.mode === 'build') {
      const events = this.state.tick(dt);
      for (const event of events) this.handleSimEvent(event);
    }

    if (this.mode === 'flight') {
      this.ship.update(dt, this.input);
      const events = this.ship.updateMining(dt, this.input.mining);
      for (const event of events) this.handleMiningEvent(event);
      this.ship.aimTurret(dt, this.ship.beamHit?.asteroid || this.ship.target);
      this.world.setTarget(this.ship.target);
      this.world.engineGlow = Math.min(
        1,
        Math.abs(this.input.throttle) + (this.ship.boostActive ? 0.6 : 0),
      );
      if (!this.ship.miningActive) this.world.miningLight = 0;
    } else if (this.mode === 'station') {
      this.foot.update(dt, this.input);
      this.world.engineGlow = 0;
      this.world.miningLight = 0;
    } else if (this.mode === 'build') {
      this.updateBuild();
      this.world.engineGlow = 0;
    }

    this.world.update(dt);
    this.ui.update(dt);

    if (this.frame % 60 === 0) {
      this.ui.setPointerHint(
        !document.pointerLockElement &&
          !this.ui.page &&
          (this.mode === 'flight' || this.mode === 'station'),
      );
    }
  }

  handleSimEvent(event) {
    if (event.type !== 'refine') return;
    const def = this.state.resource(event.output);
    if (event.added > 0) {
      this.ui.toast(
        `Refine complete: +${event.added} ${def ? def.display : event.output} in the hold`,
        4,
      );
    } else {
      this.ui.toast('Refine complete but the hold is full — output lost.', 4.5);
    }
    if (this.ui.page === 'refinery') this.ui.refresh();
  }

  handleMiningEvent(event) {
    if (event.type === 'cargoFull') {
      this.ui.toast('Cargo hold full — ore left in the rock.', 3);
    } else if (event.type === 'depleted') {
      this.ui.toast(`${event.asteroidId} depleted.`);
    } else if (event.type === 'mined') {
      const now = this.state.time;
      if (now - this.lastMinedToast > 6) {
        this.lastMinedToast = now;
        const def = this.state.resource(event.resourceId);
        this.ui.toast(`Extracting ${def ? def.display : event.resourceId}`, 1.8);
      }
    }
  }

  /** Debug/verification hooks: ?auto=flight|dock|estation. */
  applyAuto(what) {
    if (what === 'flight') {
      this.startNewCareer();
    } else if (what === 'dock') {
      this.startNewCareer();
      this.ship.position.set(0, 0, 34);
      this.ship.syncModel();
      this.dock();
    } else if (what === 'station') {
      this.startNewCareer();
      this.dock();
    } else if (what === 'build') {
      this.startNewCareer();
      this.dock();
      this.state.addCredits(10000);
      this.beginBuild('solar_array');
    }
  }
}

function emptyInput() {
  return {
    throttle: 0,
    strafe: 0,
    lift: 0,
    roll: 0,
    pitch: 0,
    yaw: 0,
    boost: false,
    mining: false,
    forward: 0,
    sprint: false,
  };
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
try {
  const game = new Game();
  window.__game = game;
  window.__FS_STATUS = 'running';
} catch (err) {
  console.error(err);
  window.__FS_STATUS = 'fatal';
  const fatal = document.getElementById('fatal');
  if (fatal) {
    fatal.classList.remove('hidden');
    fatal.textContent = `FRONTIER INDUSTRIES FAILED TO START\n\n${err.message}\n\n${err.stack || ''}`;
  }
}
