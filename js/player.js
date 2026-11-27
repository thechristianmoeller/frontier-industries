/**
 * On-foot controller for the Port Haven hab deck.
 * WASD walk, mouse look, F interacts with the focused console, V returns to the
 * ship. Collision is a circle against the room's AABB list -- enough for one deck.
 */
import * as THREE from '../vendor/three.module.js';
import { LAYOUT } from './gamedata.js';
import { clamp } from './util.js';

const WALK_SPEED = 4.4;
const EYE_HEIGHT = 1.72;
const RADIUS = 0.42;

export class FootController {
  constructor(world) {
    this.world = world;
    this.camera = world.camera;
    this.position = new THREE.Vector3(
      LAYOUT.pilotSpawn[0],
      0,
      LAYOUT.pilotSpawn[2],
    );
    this.yaw = -1.92;
    this.pitch = 0;
    this.focus = null;
    this.bob = 0;
    this.mouseDelta = { x: 0, y: 0 };
    this.enabled = false;
    this.colliders = world.interiorColliders;
    this.lookAtCamera();
  }

  reset() {
    this.position.set(LAYOUT.pilotSpawn[0], 0, 2.2);
    this.yaw = -1.92;
    this.pitch = 0;
    this.focus = null;
    this.lookAtCamera();
  }

  addLook(dx, dy) {
    this.yaw -= dx * 0.0024;
    this.pitch = clamp(this.pitch - dy * 0.0024, -1.25, 1.25);
  }

  update(dt, input) {
    if (!this.enabled) return;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const move = new THREE.Vector3();
    move.addScaledVector(forward, input.forward);
    move.addScaledVector(right, input.strafe);
    if (move.lengthSq() > 1) move.normalize();
    const speed = WALK_SPEED * (input.sprint ? 1.7 : 1);
    const step = move.multiplyScalar(speed * dt);

    this.position.x += step.x;
    this.position.z += step.z;
    this.resolveCollisions();

    if (move.lengthSq() > 0.001) this.bob += dt * speed * 1.6;
    this.lookAtCamera();
    this.updateFocus();
  }

  resolveCollisions() {
    const room = { minX: -23.55, maxX: -0.45, minZ: -9.55, maxZ: 9.55 };
    this.position.x = clamp(this.position.x, room.minX + RADIUS, room.maxX - RADIUS);
    this.position.z = clamp(this.position.z, room.minZ + RADIUS, room.maxZ - RADIUS);

    for (const c of this.colliders) {
      const minX = c.minX - RADIUS;
      const maxX = c.maxX + RADIUS;
      const minZ = c.minZ - RADIUS;
      const maxZ = c.maxZ + RADIUS;
      if (
        this.position.x > minX &&
        this.position.x < maxX &&
        this.position.z > minZ &&
        this.position.z < maxZ
      ) {
        // push out along the shallowest axis
        const dxL = this.position.x - minX;
        const dxR = maxX - this.position.x;
        const dzL = this.position.z - minZ;
        const dzR = maxZ - this.position.z;
        const m = Math.min(dxL, dxR, dzL, dzR);
        if (m === dxL) this.position.x = minX;
        else if (m === dxR) this.position.x = maxX;
        else if (m === dzL) this.position.z = minZ;
        else this.position.z = maxZ;
      }
    }
  }

  lookAtCamera() {
    const bobY = Math.sin(this.bob * 2.4) * 0.025;
    this.camera.position.set(
      this.position.x,
      this.position.y + EYE_HEIGHT + bobY,
      this.position.z,
    );
    // yaw 0 looks toward -Z; the consoles sit along the +Z wall behind the spawn
    const look = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    this.camera.lookAt(
      this.camera.position.x + look.x,
      this.camera.position.y + look.y,
      this.camera.position.z + look.z,
    );
    this.camera.fov = 76;
    this.camera.updateProjectionMatrix();
  }

  updateFocus() {
    let best = null;
    let bestDist = 3.6;
    const forward = new THREE.Vector3(
      -Math.sin(this.yaw),
      0,
      -Math.cos(this.yaw),
    );
    for (const prop of this.world.interiorProps) {
      const to = new THREE.Vector3(
        prop.position.x - this.position.x,
        0,
        prop.position.z - this.position.z,
      );
      const dist = to.length();
      if (dist > bestDist) continue;
      const dot = to.normalize().dot(forward);
      if (dot < 0.15) continue;
      bestDist = dist;
      best = prop;
    }
    this.focus = best;
  }

  getPrompt() {
    if (!this.focus) return '';
    return `F  ${this.focus.label.toUpperCase()}`;
  }
}
