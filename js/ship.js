/**
 * Flight model, mining laser, target lock and camera rig for the player craft.
 *
 * Follows AFSSpacecraftPawn: no rigid body, velocity is interpolated toward the
 * desired velocity with an exponential assist (AssistDamping 2.6), speed capped
 * at 120 m/s (264 with boost), energy 100 with 5/s recharge, 9/s mining drain.
 */
import * as THREE from '../vendor/three.module.js';
import { LAYOUT, TUNING, PALETTE } from './gamedata.js';
import { clamp, damp } from './util.js';

const FORWARD = new THREE.Vector3(0, 0, -1);

export class ShipController {
  constructor(world, state) {
    this.world = world;
    this.state = state;
    this.group = world.ship;
    this.position = new THREE.Vector3(...LAYOUT.shipSpawn);
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.energy = TUNING.maxEnergy;
    this.cameraMode = 'chase';
    this.camera = world.camera;
    this.cameraPosition = new THREE.Vector3();
    this.cameraTarget = new THREE.Vector3();
    this.target = null;
    this.targetInfo = null;
    this.beamHit = null;
    this.extraction = 0;
    this.cargoFullFlash = 0;
    this.mouseDelta = { x: 0, y: 0 };
    this.miningActive = false;
    this.boostActive = false;
    this.docked = false;
    this.placement = null;

    this._tmpForward = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpDesired = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();

    this.snapCamera();
    this.syncModel();
  }

  resetToSpawn() {
    this.position.set(...LAYOUT.shipSpawn);
    this.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.energy = TUNING.maxEnergy;
    this.extraction = 0;
    this.docked = false;
    this.snapCamera();
    this.syncModel();
  }

  applyPose(data) {
    if (!data) return;
    if (Array.isArray(data.position) && data.position.length === 3) {
      this.position.set(...data.position.map(Number));
    }
    if (Array.isArray(data.quaternion) && data.quaternion.length === 4) {
      this.quaternion.set(...data.quaternion.map(Number)).normalize();
    }
    this.velocity.set(0, 0, 0);
    this.energy = clamp(Number(data.energy ?? TUNING.maxEnergy), 0, TUNING.maxEnergy);
    this.docked = Boolean(data.docked);
    this.snapCamera();
    this.syncModel();
  }

  serialize() {
    return {
      position: [this.position.x, this.position.y, this.position.z],
      quaternion: [this.quaternion.x, this.quaternion.y, this.quaternion.z, this.quaternion.w],
      energy: this.energy,
      docked: this.docked,
    };
  }

  syncModel() {
    this.group.position.copy(this.position);
    this.group.quaternion.copy(this.quaternion);
    const { hull, cockpit } = this.group.userData;
    hull.visible = this.cameraMode !== 'cockpit';
    cockpit.visible = this.cameraMode === 'cockpit';
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.syncModel();
    if (mode === 'cockpit') {
      this.camera.fov = TUNING.camera.cockpitFov;
    } else {
      this.camera.fov = TUNING.camera.chaseFov;
    }
    this.camera.updateProjectionMatrix();
    this.snapCamera();
  }

  toggleCamera() {
    this.setCameraMode(this.cameraMode === 'chase' ? 'cockpit' : 'chase');
  }

  snapCamera() {
    if (this.cameraMode === 'cockpit') {
      this.camera.position
        .copy(this.position)
        .add(
          this._tmpVec
            .set(0, TUNING.camera.cockpitOffset[1], TUNING.camera.cockpitOffset[2])
            .applyQuaternion(this.quaternion),
        );
      this.camera.quaternion.copy(this.quaternion);
      return;
    }
    this.camera.position
      .copy(this.position)
      .add(
        this._tmpVec
          .set(0, TUNING.camera.chaseHeight, TUNING.camera.chaseDistance)
          .applyQuaternion(this.quaternion),
      );
    this.cameraTarget.copy(this.position).addScaledVector(this.forward(), 10);
    this.cameraTarget.y += 1.6;
    this.camera.lookAt(this.cameraTarget);
  }

  forward() {
    return this._tmpForward.copy(FORWARD).applyQuaternion(this.quaternion).clone();
  }

  /** Previous-frame key state drives discrete actions (dock, camera, placement). */
  update(dt, input) {
    if (this.docked) return;
    const boost = input.boost && this.energy > 0.5;
    this.boostActive = boost;

    // ---- rotation -----------------------------------------------------------
    const pitchInput = input.pitch;
    const yawInput = input.yaw;
    const mousePitch = this.mouseDelta.y * TUNING.mouseSensitivity;
    const mouseYaw = this.mouseDelta.x * TUNING.mouseSensitivity;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;

    const pitchRate = pitchInput * TUNING.pitchSpeed * dt + mousePitch;
    const yawRate = yawInput * TUNING.yawSpeed * dt + mouseYaw;
    const rollRate = input.roll * TUNING.rollSpeed * dt;

    const fwd = this._tmpForward.copy(FORWARD).applyQuaternion(this.quaternion);
    if (pitchRate !== 0) {
      // Soft pitch stop near the poles; the native pawn clamps to +-85 degrees.
      if (!(fwd.y > 0.985 && pitchRate > 0) && !(fwd.y < -0.985 && pitchRate < 0)) {
        this._tmpQuat.setFromAxisAngle(this._tmpRight.set(1, 0, 0), pitchRate);
        this.quaternion.multiply(this._tmpQuat);
      }
    }
    if (yawRate !== 0) {
      this._tmpQuat.setFromAxisAngle(this._tmpUp.set(0, 1, 0), yawRate);
      this.quaternion.multiply(this._tmpQuat);
    }
    if (rollRate !== 0) {
      this._tmpQuat.setFromAxisAngle(this._tmpVec.set(0, 0, 1), rollRate);
      this.quaternion.multiply(this._tmpQuat);
    }
    this.quaternion.normalize();

    // ---- translation --------------------------------------------------------
    const right = this._tmpRight.set(1, 0, 0).applyQuaternion(this.quaternion);
    const up = this._tmpUp.set(0, 1, 0).applyQuaternion(this.quaternion);
    const fwd2 = this._tmpVec.copy(FORWARD).applyQuaternion(this.quaternion);
    const desired = this._tmpDesired
      .set(0, 0, 0)
      .addScaledVector(fwd2, input.throttle)
      .addScaledVector(right, input.strafe)
      .addScaledVector(up, input.lift);
    if (desired.lengthSq() > 1) desired.normalize();
    const cap = TUNING.maxSpeed * (boost ? TUNING.boostMultiplier : 1);
    desired.multiplyScalar(cap);

    const lambda = TUNING.assistDamping;
    const t = 1 - Math.exp(-lambda * dt);
    this.velocity.lerp(desired, t);

    // Hard cap: the assist should never carry more than max speed (or boost),
    // whatever the frame time or collision response did.
    const speed = this.velocity.length();
    if (speed > cap) this.velocity.multiplyScalar(cap / speed);

    this.position.addScaledVector(this.velocity, dt);

    // Navigation boundary: the playable slice is a few hundred metres across.
    // Anything past 4 km is a runaway, not gameplay, so stop it dead.
    if (this.position.length() > 4000) {
      this.position.setLength(4000);
      this.velocity.set(0, 0, 0);
      this.navLimit = (this.navLimit || 0) + 1;
    }
    let hit = this.world.collide(this.position, 2.2, this.velocity);

    // Safety net: no collision response may ever add energy to the craft.
    const postSpeed = this.velocity.length();
    if (postSpeed > cap) this.velocity.multiplyScalar(cap / postSpeed);

    if (hit.hit) this.scrapeFlash = 0.3;

    // ---- energy -------------------------------------------------------------
    let drain = 0;
    if (boost) drain += TUNING.boostDrain;
    if (this.miningActive) drain += TUNING.miningDrain;
    if (drain > 0) {
      this.energy = Math.max(0, this.energy - drain * dt);
    } else {
      this.energy = Math.min(TUNING.maxEnergy, this.energy + TUNING.energyRecharge * dt);
    }
    this.state.energy = this.energy;

    this.syncModel();
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    if (this.cameraMode === 'cockpit') {
      this.camera.position
        .copy(this.position)
        .add(
          this._tmpVec
            .set(0, TUNING.camera.cockpitOffset[1], TUNING.camera.cockpitOffset[2])
            .applyQuaternion(this.quaternion),
        );
      this.camera.quaternion.copy(this.quaternion);
      return;
    }
    const desired = this._tmpVec
      .set(0, TUNING.camera.chaseHeight, TUNING.camera.chaseDistance)
      .applyQuaternion(this.quaternion)
      .add(this.position);
    const k = 1 - Math.exp(-6 * dt);
    this.camera.position.lerp(desired, k);
    // If the craft ever outruns the chase rig (long frame, collision shove),
    // snap rather than leave the player looking at empty space.
    if (this.camera.position.distanceTo(this.position) > 120) {
      this.camera.position.copy(desired);
    }
    this._tmpDesired.copy(this.position).addScaledVector(this.forward(), 12);
    this._tmpDesired.y += 2.0;
    this.cameraTarget.lerp(this._tmpDesired, 1 - Math.exp(-8 * dt));
    this.camera.lookAt(this.cameraTarget);
  }

  // ---- mining -------------------------------------------------------------
  /** Ray/sphere sweep along the nose, matching the 220 cm mining sphere. */
  computeBeam() {
    const origin = this._rayOrigin
      .copy(this.position)
      .addScaledVector(this.forward(), 7)
      .addScaledVector(this._tmpUp.set(0, 1, 0).applyQuaternion(this.quaternion).clone(), -0.3)
      .clone();
    const dir = this._rayDir.copy(this.forward());
    const range = TUNING.miningRange;
    let best = null;
    let bestT = range;

    for (const a of this.world.asteroids) {
      const fraction = this.state.fractionOf(a.id);
      if (fraction <= 0.01) continue;
      const radius =
        a.radius * (0.55 + 0.45 * fraction) + TUNING.beamRadius;
      const oc = this._tmpVec.set(
        origin.x - a.position[0],
        origin.y - a.position[1],
        origin.z - a.position[2],
      );
      const b = oc.dot(dir);
      const c = oc.dot(oc) - radius * radius;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.5 && t < bestT) {
        bestT = t;
        best = a;
      }
    }

    if (best) {
      const point = origin.clone().addScaledVector(dir, bestT);
      return { asteroid: best, point, origin, distance: bestT };
    }
    return {
      asteroid: null,
      point: origin.clone().addScaledVector(dir, range),
      origin,
      distance: range,
    };
  }

  /** Nearest rock inside a narrow reticle cone, for the HUD target readout. */
  acquireTarget() {
    const origin = this.position;
    const dir = this.forward();
    let best = null;
    let bestScore = Infinity;
    for (const a of this.world.asteroids) {
      const to = this._tmpVec.set(
        a.position[0] - origin.x,
        a.position[1] - origin.y,
        a.position[2] - origin.z,
      );
      const dist = to.length();
      if (dist > 700) continue;
      const cos = to.normalize().dot(dir);
      if (cos < 0.95) continue;
      const score = (1 - cos) * 400 + dist * 0.01;
      if (score < bestScore) {
        bestScore = score;
        best = { def: a, distance: dist };
      }
    }
    this.target = best ? best.def : null;
    if (best) {
      const fraction = this.state.fractionOf(best.def.id);
      this.targetInfo = {
        id: best.def.id,
        type: best.def.type,
        label: best.def.typeLabel,
        distance: best.distance,
        fraction,
        dominant: dominantResource(best.def),
        depleted: fraction <= 0.01,
      };
    } else {
      this.targetInfo = null;
    }
    return this.targetInfo;
  }

  /**
   * Mining tick. Returns events the caller can toast:
   * {mined:{id,units}, cargoFull, depleted}.
   */
  updateMining(dt, active) {
    this.miningActive = Boolean(active) && this.energy > 0 && !this.docked;
    const events = [];
    this.cargoFullFlash = Math.max(0, this.cargoFullFlash - dt);
    this.acquireTarget();
    const beam = this.computeBeam();
    this.beamHit = beam;

    if (!this.miningActive) {
      this.extraction = 0;
      this.world.setBeam(false);
      this.world.miningLight = 0;
      return events;
    }

    this.world.setBeam(true, beam.origin, beam.point, 1);
    this.world.miningLight = 1.4;

    if (!beam.asteroid) {
      this.extraction = 0;
      return events;
    }

    this.extraction += TUNING.miningRate * dt;
    const whole = Math.floor(this.extraction);
    if (whole <= 0) return events;
    this.extraction -= whole;

    const extracted = this.state.extract(beam.asteroid.id, whole);
    if (!extracted) {
      this.extraction = 0;
      return events;
    }
    const stored = this.state.addUnits(extracted.resourceId, extracted.units);
    if (stored < extracted.units) {
      this.state.putBack(beam.asteroid.id, extracted.units - stored);
      this.cargoFullFlash = 1.5;
      events.push({ type: 'cargoFull' });
    }
    if (stored > 0) {
      events.push({
        type: 'mined',
        resourceId: extracted.resourceId,
        units: stored,
        asteroidId: beam.asteroid.id,
      });
    }
    if (extracted.depleted) events.push({ type: 'depleted', asteroidId: beam.asteroid.id });
    return events;
  }

  // ---- docking ------------------------------------------------------------
  dockDistance() {
    return this.position.distanceTo(new THREE.Vector3(...LAYOUT.dockPoint));
  }

  inDockRange() {
    return this.dockDistance() <= LAYOUT.dockRadius;
  }

  // ---- turret -------------------------------------------------------------
  aimTurret(dt, target) {
    const { turretYaw, gimbal } = this.group.userData;
    let targetYaw = 0;
    let targetPitch = 0;
    if (target) {
      this._tmpVec
        .set(
          target.position[0] - this.position.x,
          target.position[1] - this.position.y,
          target.position[2] - this.position.z,
        )
        .normalize();
      // to ship-local space
      this._tmpQuat.copy(this.quaternion).invert();
      this._tmpVec.applyQuaternion(this._tmpQuat);
      targetYaw = Math.atan2(-this._tmpVec.x, -this._tmpVec.z);
      targetPitch = Math.asin(clamp(this._tmpVec.y, -0.6, 0.6));
    }
    turretYaw.rotation.y = damp(turretYaw.rotation.y, targetYaw, 2.2, dt);
    gimbal.rotation.x = damp(gimbal.rotation.x, targetPitch, 2.2, dt);
  }

  // ---- construction ghost -------------------------------------------------
  /**
   * Cast the camera centre ray at the berth plane x = 42 and evaluate a ghost.
   * Returns {berth, y, z, valid, reason, point} or null when off the berths.
   */
  evaluatePlacement(moduleId, ndc = null) {
    let origin;
    let dir;
    if (ndc) {
      this._raycaster.setFromCamera(ndc, this.camera);
      origin = this._raycaster.ray.origin;
      dir = this._raycaster.ray.direction;
    } else {
      origin = this.camera.position;
      dir = this.camera.getWorldDirection(new THREE.Vector3());
    }
    if (Math.abs(dir.x) < 0.12) {
      return { berth: null, valid: false, reason: 'aim is parallel to the berth plane', point: null };
    }
    const t = (LAYOUT.buildPlaneX - origin.x) / dir.x;
    if (t < 1 || t > 600) {
      return { berth: null, valid: false, reason: 'berth out of reach', point: null };
    }
    const hit = origin.clone().addScaledVector(dir, t);
    let berth = null;
    let best = Infinity;
    for (const candidate of LAYOUT.berths) {
      const dy = Math.abs(hit.y - candidate.y);
      const dz = Math.abs(hit.z - candidate.z);
      if (dy <= LAYOUT.berthHalf && dz <= LAYOUT.berthHalf && dy + dz < best) {
        best = dy + dz;
        berth = candidate;
      }
    }
    if (!berth) {
      return { berth: null, valid: false, reason: 'aim missed every berth', point: hit };
    }
    const snapped = this.state.snap(hit.y, hit.z, berth);
    const check = this.state.placementCheck(moduleId, berth, snapped.y, snapped.z);
    return {
      berth,
      y: snapped.y,
      z: snapped.z,
      valid: check.ok,
      reason: check.reason,
      point: new THREE.Vector3(LAYOUT.buildPlaneX, snapped.y, snapped.z),
    };
  }
}

function dominantResource(def) {
  let best = def.composition[0];
  for (const entry of def.composition) if (entry.weight > best.weight) best = entry;
  return best.id;
}
