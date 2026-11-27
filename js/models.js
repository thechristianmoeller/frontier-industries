/**
 * All geometry in the slice: ship, Port Haven exterior, the hab-deck interior,
 * asteroid variants, placed construction modules, and the nebula/star backdrop.
 *
 * Nothing here simulates: every builder returns a THREE.Group plus the handles
 * the game loop animates (nozzles, turret, dock ring, ghost material).
 */
import * as THREE from '../vendor/three.module.js';
import { PALETTE, MODULE_BY_ID } from './gamedata.js';
import { hash01, TAU } from './util.js';

const std = (color, metalness, roughness, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });

export function createMaterials() {
  return {
    hull: std('#1A2430', 0.8, 0.4),
    hullDark: std('#0C1219', 0.7, 0.55),
    aluminium: std(PALETTE.aluminium, 0.9, 0.32),
    aluminiumLight: std(PALETTE.aluminiumLight, 0.9, 0.28),
    orange: std(PALETTE.orange, 0.55, 0.55),
    orangeBright: std(PALETTE.orangeBright, 0.4, 0.45),
    orangeGlow: new THREE.MeshStandardMaterial({
      color: '#3a1403',
      emissive: PALETTE.orangeBright,
      emissiveIntensity: 1.8,
      metalness: 0.2,
      roughness: 0.5,
    }),
    cyanGlow: new THREE.MeshStandardMaterial({
      color: '#062430',
      emissive: PALETTE.cyan,
      emissiveIntensity: 2.6,
      metalness: 0.1,
      roughness: 0.4,
    }),
    cyanSoft: new THREE.MeshStandardMaterial({
      color: '#0b2c3a',
      emissive: PALETTE.cyan,
      emissiveIntensity: 0.9,
      metalness: 0.3,
      roughness: 0.5,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: PALETTE.glass,
      metalness: 0.6,
      roughness: 0.08,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
    }),
    canopy: new THREE.MeshPhysicalMaterial({
      color: '#123646',
      metalness: 0.2,
      roughness: 0.06,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide,
    }),
    rock: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      metalness: 0.06,
      roughness: 0.96,
      vertexColors: false,
    }),
    interiorFloor: std('#1B222B', 0.35, 0.72),
    interiorWall: std('#2A333D', 0.5, 0.6),
    interiorTrim: std('#4A5561', 0.8, 0.35),
    lamp: new THREE.MeshStandardMaterial({
      color: '#1b1b14',
      emissive: '#ffd9a0',
      emissiveIntensity: 2.2,
    }),
  };
}

// ---------------------------------------------------------------------------
// generic helpers
// ---------------------------------------------------------------------------
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

function cyl(rt, rb, h, seg, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

function rod(from, to, radius, mat, segments = 6) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, segments), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

// ---------------------------------------------------------------------------
// ship
// ---------------------------------------------------------------------------
/**
 * 14 m mining craft. Local axes: -Z forward, +Y up, +X starboard.
 * Hull blocks + greebles + a 3-segment turret with a gimbal + four engine
 * nacelles with emissive nozzles + a cockpit canopy the cockpit camera sits in.
 */
export function buildShip(mats) {
  const group = new THREE.Group();
  const hull = new THREE.Group(); // hidden in cockpit view
  const cockpit = new THREE.Group(); // shown only in cockpit view
  group.add(hull, cockpit);

  // --- central spine and nose ------------------------------------------------
  hull.add(box(2.4, 1.5, 8.6, mats.hull, 0, 0.15, 0.4));
  hull.add(box(2.7, 0.35, 6.4, mats.aluminium, 0, 0.95, 0.6));
  hull.add(box(2.2, 0.5, 5.2, mats.hullDark, 0, -0.75, 0.2));

  const nose = cyl(0.35, 1.25, 3.4, 4, mats.aluminium, 0, -0.05, -5.1);
  nose.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  nose.scale.set(1.25, 1, 0.95);
  hull.add(nose);

  // orange hazard band around the nose
  const band = cyl(1.28, 1.28, 0.34, 4, mats.orangeBright, 0, -0.05, -4.35);
  band.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  band.scale.set(1.2, 1, 0.9);
  hull.add(band);

  // mining emitter at the nose tip
  const emitter = cyl(0.28, 0.42, 0.6, 10, mats.cyanGlow, 0, -0.15, -6.9);
  emitter.rotation.x = Math.PI / 2;
  hull.add(emitter);
  const emitterLight = new THREE.PointLight(PALETTE.cyan, 0, 26, 2);
  emitterLight.position.set(0, -0.15, -7.2);
  hull.add(emitterLight);

  // --- side pods -------------------------------------------------------------
  for (const side of [-1, 1]) {
    hull.add(box(1.7, 1.8, 5.4, mats.hull, side * 2.45, -0.1, 0.7));
    hull.add(box(1.9, 0.28, 4.2, mats.aluminium, side * 2.45, 0.86, 0.5));
    hull.add(box(0.5, 0.5, 2.8, mats.orange, side * 3.35, -0.35, 0.9));
    // intake vent slats
    for (let i = 0; i < 4; i += 1) {
      hull.add(box(1.2, 0.06, 0.28, mats.hullDark, side * 2.45, 0.55 - i * 0.19, -1.4));
    }
    // stubby lateral thruster
    const pod = cyl(0.42, 0.5, 1.0, 8, mats.aluminium, side * 3.5, -0.1, -1.6);
    pod.rotation.z = Math.PI / 2;
    hull.add(pod);
    const cap = cyl(0.36, 0.36, 0.12, 8, mats.cyanGlow, side * 4.02, -0.1, -1.6);
    cap.rotation.z = Math.PI / 2;
    hull.add(cap);
  }

  // --- dorsal / ventral greebles --------------------------------------------
  for (let i = 0; i < 10; i += 1) {
    const w = 0.25 + hash01(i * 3.1) * 0.55;
    const h = 0.12 + hash01(i * 7.7) * 0.3;
    const d = 0.3 + hash01(i * 2.3) * 0.8;
    const side = i % 2 === 0 ? 1 : -1;
    hull.add(
      box(w, h, d, mats.aluminium, (hash01(i * 5.5) - 0.5) * 1.6, 0.78 + h * 0.5, -2.2 + i * 0.55),
    );
    if (i % 3 === 0) {
      hull.add(box(0.1, 0.1, 1.1, mats.cyanSoft, side * 1.05, 1.16, -2.4 + i * 0.5));
    }
  }
  // antenna
  hull.add(rod([0.7, 1.05, 2.6], [0.7, 2.4, 2.9], 0.035, mats.aluminiumLight, 4));
  hull.add(box(0.12, 0.12, 0.12, mats.orangeGlow, 0.7, 2.45, 2.9));

  // --- turret: base, yaw ring, twin barrels, gimbal --------------------------
  const turret = new THREE.Group();
  turret.position.set(0, 1.15, -1.1);
  const turretYaw = new THREE.Group();
  const base = cyl(0.55, 0.62, 0.28, 10, mats.aluminium);
  const ring = cyl(0.5, 0.5, 0.22, 10, mats.orange);
  ring.position.y = 0.22;
  const gimbal = new THREE.Group();
  gimbal.position.y = 0.36;
  const gimbalBall = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mats.orangeBright);
  const arm = box(0.16, 0.16, 0.9, mats.aluminiumLight, 0, 0.03, -0.5);
  const muzzleL = rod([-0.13, 0, -0.85], [-0.13, 0, -1.35], 0.045, mats.hullDark, 6);
  const muzzleR = rod([0.13, 0, -0.85], [0.13, 0, -1.35], 0.045, mats.hullDark, 6);
  gimbal.add(gimbalBall, arm, muzzleL, muzzleR);
  turretYaw.add(base, ring, gimbal);
  turret.add(turretYaw);
  hull.add(turret);

  // --- four engine nacelles --------------------------------------------------
  const nozzles = [];
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: '#0a2230',
    emissive: PALETTE.cyan,
    emissiveIntensity: 2.2,
    metalness: 0.2,
    roughness: 0.4,
  });
  for (const side of [-1, 1]) {
    for (const layer of [-1, 1]) {
      const x = side * 2.75;
      const y = layer * 0.95;
      const nacelle = cyl(0.62, 0.72, 3.4, 10, mats.hull, x, y, 4.3);
      nacelle.rotation.x = Math.PI / 2;
      hull.add(nacelle);
      const collar = cyl(0.78, 0.78, 0.35, 10, mats.orange, x, y, 3.1);
      collar.rotation.x = Math.PI / 2;
      hull.add(collar);
      const nozzle = cyl(0.52, 0.7, 0.4, 12, nozzleMat, x, y, 6.15);
      nozzle.rotation.x = Math.PI / 2;
      hull.add(nozzle);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 12), nozzleMat);
      glow.position.set(x, y, 6.36);
      hull.add(glow);
      nozzles.push({ nozzle, glow, x, y });

      hull.add(rod([x, y, 2.9], [side * 1.2, y * 0.4, 1.9], 0.09, mats.aluminium, 5));
    }
  }

  // --- cockpit canopy --------------------------------------------------------
  const canopyFrame = new THREE.Group();
  canopyFrame.position.set(0, 0.95, -3.35);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 8, 0, TAU, 0, Math.PI / 2), mats.canopy);
  glass.scale.set(0.9, 0.6, 1.55);
  glass.rotation.x = -0.18;
  canopyFrame.add(glass);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 6, 14), mats.aluminium);
  frame.rotation.x = Math.PI / 2;
  frame.scale.set(0.92, 1.5, 1);
  frame.position.z = -0.1;
  canopyFrame.add(frame);
  hull.add(canopyFrame);

  // cockpit interior (only visible from inside)
  cockpit.add(box(2.0, 0.14, 1.6, mats.hullDark, 0, 0.42, -3.1));
  cockpit.add(box(1.9, 0.5, 0.18, mats.aluminium, 0, 0.65, -2.32));
  const dash = box(1.7, 0.06, 0.5, mats.cyanSoft, 0, 0.74, -2.45);
  dash.rotation.x = -0.35;
  cockpit.add(dash);
  for (const side of [-1, 1]) {
    cockpit.add(rod([side * 0.85, 0.4, -2.6], [side * 0.55, 0.9, -4.1], 0.06, mats.aluminium, 5));
    cockpit.add(box(0.1, 0.35, 0.8, mats.aluminium, side * 0.98, 0.58, -3.4));
    cockpit.add(box(0.16, 0.1, 0.16, mats.orangeGlow, side * 0.62, 0.68, -2.8));
  }
  cockpit.add(box(2.0, 0.1, 0.9, mats.hullDark, 0, 0.5, -4.2));
  cockpit.visible = false;

  group.userData = { nozzles, turret, turretYaw, gimbal, emitterLight, hull, cockpit };
  return group;
}

// ---------------------------------------------------------------------------
// station exterior
// ---------------------------------------------------------------------------
export function buildStation(mats) {
  const group = new THREE.Group();
  const ringR = 30;
  const ringTube = 4.0;
  const hubR = 9.5;
  const ringAssembly = new THREE.Group();

  // Ring parts are laid out in the XZ plane then the whole assembly is tipped
  // up, so the hab wheel faces the -Z approach lane like a Ferris wheel.
  const place = (obj, angle, radius, y, parent = ringAssembly) => {
    obj.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    obj.rotation.y = Math.PI / 2 - angle; // local +Z points outward
    parent.add(obj);
    return obj;
  };

  // --- central hub and tower -------------------------------------------------
  group.add(cyl(hubR, hubR, 11, 18, mats.aluminium));
  group.add(cyl(hubR + 0.6, hubR + 0.6, 1.1, 18, mats.hull, 0, 3.9, 0));
  group.add(cyl(hubR + 0.6, hubR + 0.6, 1.1, 18, mats.hull, 0, -3.9, 0));
  group.add(cyl(7.6, 8.6, 1.8, 18, mats.orange, 0, 6.0, 0));
  group.add(cyl(5.4, 5.8, 0.6, 18, mats.hullDark, 0, 7.1, 0));
  group.add(cyl(2.6, 3.0, 7.0, 10, mats.aluminiumLight, 0, 10.6, 0));
  group.add(cyl(1.0, 1.4, 5.0, 8, mats.aluminium, 0, 16.2, 0));
  group.add(box(0.2, 0.2, 1.8, mats.cyanGlow, 0, 19.2, 0));

  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * TAU;
    const rib = box(0.34, 10.4, 0.62, mats.hullDark, Math.cos(a) * hubR, 0, Math.sin(a) * hubR);
    rib.rotation.y = -a;
    group.add(rib);
    if (i % 3 === 0) {
      const stripe = box(0.55, 0.6, 0.34, mats.orange, Math.cos(a) * (hubR + 0.3), 2.6, Math.sin(a) * (hubR + 0.3));
      stripe.rotation.y = -a;
      group.add(stripe);
    }
  }
  for (const y of [2.0, -1.8]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(hubR + 0.08, 0.14, 4, 44), mats.cyanGlow);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  }
  // upper work lights / sensor pods
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + 0.7;
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), mats.orangeGlow);
    pod.position.set(Math.cos(a) * 7.2, 7.0, Math.sin(a) * 7.2);
    group.add(pod);
  }

  // --- habitation wheel -----------------------------------------------------
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, ringTube, 12, 56), mats.aluminium);
  ringAssembly.add(ring);
  const keel = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.42, 4, 56), mats.orange);
  keel.scale.set(1.055, 1.055, 1);
  ringAssembly.add(keel);
  const keel2 = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.22, 4, 56), mats.cyanGlow);
  keel2.scale.set(1.07, 1.07, 1);
  ringAssembly.add(keel2);

  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * TAU;
    const plate = box(5.6, 3.6, 0.5, i % 3 === 0 ? mats.hull : mats.aluminiumLight);
    place(plate, a, ringR + ringTube - 0.3, 0);
    const stripe = box(5.6, 0.24, 0.18, i % 2 === 0 ? mats.orange : mats.hullDark);
    place(stripe, a, ringR + ringTube + 0.02, 1.5);
    const stripe2 = box(5.6, 0.24, 0.18, i % 2 === 0 ? mats.hullDark : mats.orange);
    place(stripe2, a, ringR + ringTube + 0.02, -1.5);
  }

  // habitat pods bulging off the wheel rim
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const pod = box(6.4, 4.6, 5.2, mats.hull);
    place(pod, a, ringR + ringTube + 1.6, 0);
    const trim = box(6.6, 0.36, 5.4, mats.orange);
    place(trim, a, ringR + ringTube + 1.65, 2.0);
    const lamp = box(5.8, 0.5, 0.2, mats.cyanGlow);
    place(lamp, a, ringR + ringTube + 4.25, 0);
    place(box(0.4, 3.2, 0.4, mats.aluminiumLight), a, ringR + ringTube + 4.1, 2.1);
  }

  // window strips on both faces of the wheel
  // Windows sit on the wheel faces (axial offset), not the outer rim, so they
  // face the approach lane: local Y is the axle, local Z is radial.
  const winGeo = new THREE.BoxGeometry(1.6, 0.2, 0.9);
  const windows = new THREE.InstancedMesh(winGeo, mats.cyanGlow, 72);
  const dimWindows = new THREE.InstancedMesh(winGeo, mats.cyanSoft, 44);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let wi = 0;
  let di = 0;
  for (let i = 0; i < 48; i += 1) {
    const a = (i / 48) * TAU + 0.015;
    for (const y of [3.82, -3.82]) {
      const r = ringR;
      q.setFromAxisAngle(up, Math.PI / 2 - a);
      m.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1));
      if ((i + (y > 0 ? 0 : 1)) % 3 === 0) {
        dimWindows.setMatrixAt(di, m);
        di += 1;
      } else {
        windows.setMatrixAt(wi, m);
        wi += 1;
      }
    }
  }
  windows.count = wi;
  dimWindows.count = di;
  windows.instanceMatrix.needsUpdate = true;
  dimWindows.instanceMatrix.needsUpdate = true;
  ringAssembly.add(windows, dimWindows);

  // radiators on the front face
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.2;
    const rad = box(6.2, 1.5, 3.0, mats.hullDark);
    place(rad, a, ringR, 5.2);
    const fin = box(5.6, 0.4, 0.3, mats.orangeBright);
    place(fin, a, ringR, 6.0);
  }

  // spokes from hub to wheel
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    const len = ringR - hubR;
    const spoke = box(len, 1.1, 1.8, mats.hull, Math.cos(a) * (hubR + len / 2), 0, Math.sin(a) * (hubR + len / 2));
    spoke.rotation.y = -a;
    ringAssembly.add(spoke);
    const pipe = box(len, 0.26, 0.36, mats.orangeBright, Math.cos(a) * (hubR + len / 2), 0.9, Math.sin(a) * (hubR + len / 2));
    pipe.rotation.y = -a;
    ringAssembly.add(pipe);
    const port = cyl(1.5, 1.7, 2.0, 10, mats.hullDark);
    port.rotation.x = Math.PI / 2;
    place(port, a, ringR + 1.6, 0);
    const portLamp = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.14, 4, 14), mats.cyanGlow);
    place(portLamp, a, ringR + 2.65, 0);
  }

  // tip the wheel upright: local Y becomes Z, so the ring faces the approach.
  ringAssembly.rotation.x = Math.PI / 2;
  group.add(ringAssembly);

  // --- solar wings ----------------------------------------------------------
  const wingSpecs = [
    [-33, 22, 4, 0.62],
    [33, -22, 4, -0.62],
  ];
  for (const [x, y, z, yaw] of wingSpecs) {
    const wing = new THREE.Group();
    wing.position.set(x, y, z);
    wing.rotation.y = yaw;
    wing.add(box(15.5, 0.45, 9.0, mats.hullDark));
    for (let i = 0; i < 8; i += 1) {
      wing.add(box(1.6, 0.14, 8.4, mats.cyanSoft, -6.6 + i * 1.88, 0.3, 0));
    }
    for (const zz of [-4.3, -1.45, 1.45, 4.3]) {
      wing.add(box(15.8, 0.2, 0.28, mats.orange, 0, 0.34, zz));
    }
    wing.add(cyl(1.2, 1.4, 2.0, 10, mats.aluminium, -7.9, 0, 0).rotateZ(Math.PI / 2));
    group.add(wing);

    // boom from the hub to the wing root
    const rx = Math.sign(x) * (hubR - 1.2);
    const ry = Math.sign(y) * 6.0;
    group.add(rod([rx, ry, 0], [x - Math.sign(x) * 8.6, y, z - Math.sign(z) * 1.2], 0.5, mats.aluminium, 6));
    group.add(rod([rx, ry + 1.2, 0], [x - Math.sign(x) * 8.6, y + 1.2, z - Math.sign(z) * 1.2], 0.15, mats.orangeBright, 5));
    const hinge = cyl(1.3, 1.3, 1.8, 10, mats.orange, x - Math.sign(x) * 7.4, y, z);
    hinge.rotation.z = Math.PI / 2;
    group.add(hinge);
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), mats.orangeGlow);
    strobe.position.set(x + Math.sign(x) * 6.4, y + 0.4, z - Math.sign(z) * 3.4);
    group.add(strobe);
  }

  // --- docking arm and collar ------------------------------------------------
  // Leaves the hub above the wheel rim, descends to the 32 m dock point.
  group.add(box(4.6, 2.4, 11, mats.aluminium, 0, 8.2, 14.5));
  group.add(box(5.0, 0.4, 11, mats.hull, 0, 9.5, 14.5));
  const lower = box(4.3, 2.2, 13.6, mats.aluminium, 0, 5.0, 25.4);
  lower.rotation.x = -0.30;
  group.add(lower);
  for (const x of [-2.35, 2.35]) {
    group.add(rod([x, 8.6, 19.4], [x, 3.4, 31.2], 0.17, mats.hullDark, 5));
    group.add(box(0.18, 0.14, 12.4, mats.cyanGlow, x, 6.05, 25.2).rotateX(-0.3));
    group.add(box(0.32, 0.32, 1.8, mats.orangeBright, x, 9.0, 11.6));
  }
  for (const z of [12, 16, 20]) {
    group.add(box(0.3, 2.6, 0.3, mats.orange, -3.0, 8.2, z));
    group.add(box(0.3, 2.6, 0.3, mats.orange, 3.0, 8.2, z));
    group.add(box(6.3, 0.28, 0.28, mats.orange, 0, 9.6, z));
    group.add(box(6.3, 0.09, 0.09, mats.cyanGlow, 0, 9.4, z));
  }

  const dockRing = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.62, 8, 26), mats.orangeBright);
  dockRing.position.set(0, 0, 32);
  group.add(dockRing);
  const dockGlow = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.14, 4, 26), mats.cyanGlow);
  dockGlow.position.set(0, 0, 32.15);
  group.add(dockGlow);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const jaw = box(1.25, 1.05, 1.8, mats.hullDark, Math.cos(a) * 5.6, Math.sin(a) * 5.6, 32);
    jaw.rotation.z = a;
    group.add(jaw);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 6, 5), mats.cyanGlow);
    lamp.position.set(Math.cos(a) * 5.6, Math.sin(a) * 5.6, 33.05);
    group.add(lamp);
  }
  // a lit collar throat so the dock reads as an opening
  const throat = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 2.4, 20, 1, true), mats.hullDark);
  throat.rotation.x = Math.PI / 2;
  throat.position.set(0, 0, 32.6);
  throat.material = mats.hullDark;
  group.add(throat);

  const beacons = [];
  for (const [x, y, z] of [
    [6.0, 0, 33.6],
    [-6.0, 0, 33.6],
    [6.0, 0, 23],
    [-6.0, 0, 23],
  ]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), mats.orangeGlow);
    b.position.set(x, y, z);
    group.add(b);
    beacons.push(b);
  }

  // --- industrial clutter ---------------------------------------------------
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + 0.4;
    const pod = cyl(2.0, 2.0, 4.8, 10, i % 2 === 0 ? mats.hull : mats.orange);
    pod.position.set(Math.cos(a) * 14.2, -8.0, Math.sin(a) * 14.2);
    group.add(pod);
    group.add(box(0.32, 2.4, 0.32, mats.aluminiumLight, Math.cos(a) * 14.2, -5.2, Math.sin(a) * 14.2));
  }
  for (const [x, y, z] of [
    [7.0, -4.0, 6.4],
    [-7.0, -4.0, 6.4],
    [-7.0, 3.0, -6.4],
  ]) {
    const tank = cyl(1.5, 1.5, 4.6, 12, mats.aluminium, x, y, z);
    tank.rotation.z = Math.PI / 2;
    group.add(tank);
    group.add(cyl(1.1, 1.1, 0.16, 12, mats.orangeBright, x, y, z + 0.12));
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(2.8, 12, 8, 0, TAU, 0, 1.1), mats.aluminiumLight);
  dish.position.set(-7.8, 12.4, -5.2);
  dish.rotation.set(0.9, 0.6, 0);
  group.add(dish);
  group.add(rod([-7.8, 10.4, -5.2], [-5.8, 7.6, -3.6], 0.24, mats.aluminium, 5));

  group.userData = { beacons, dockRing };
  return group;
}

// ---------------------------------------------------------------------------
// station interior (hab deck)
// ---------------------------------------------------------------------------
/**
 * One pressurised deck, 24 x 20 m, centred at LAYOUT.interior (-12, 0, 0).
 * Returns the collider boxes and the three interactable consoles.
 */
export function buildInterior(mats) {
  const group = new THREE.Group();
  const cx = -12;
  const cz = 0;
  const halfX = 12;
  const halfZ = 10;
  const height = 5.2;

  // floor plates with seams
  group.add(box(24, 0.4, 20, mats.interiorFloor, cx, -0.2, cz));
  for (let i = -5; i <= 5; i += 1) {
    group.add(box(0.08, 0.02, 19.6, mats.hullDark, cx + i * 2.2, 0.012, cz));
  }
  for (let i = -4; i <= 4; i += 1) {
    group.add(box(23.6, 0.02, 0.08, mats.hullDark, cx, 0.012, cz + i * 2.2));
  }

  // ceiling with light strips
  group.add(box(24, 0.4, 20, mats.interiorWall, cx, height, cz));
  for (let i = -2; i <= 2; i += 1) {
    group.add(box(16, 0.06, 0.5, mats.lamp, cx, height - 0.22, cz + i * 3.4));
  }

  // walls: back (behind consoles), front, and the two ends
  group.add(box(0.5, height, 20, mats.interiorWall, cx - halfX, height / 2, cz));
  group.add(box(0.5, height, 20, mats.interiorWall, cx + halfX, height / 2, cz));
  group.add(box(24, height, 0.5, mats.interiorWall, cx, height / 2, cz - halfZ));
  group.add(box(24, height, 0.5, mats.interiorWall, cx, height / 2, cz + halfZ));
  group.add(box(24, 0.5, 0.7, mats.interiorTrim, cx, height - 0.1, cz + halfZ - 0.3));

  // structural ribs
  for (const x of [cx - 8, cx - 4, cx, cx + 4, cx + 8]) {
    group.add(box(0.45, height, 0.45, mats.interiorTrim, x, height / 2, cz - halfZ + 0.45));
    group.add(box(0.45, height, 0.45, mats.interiorTrim, x, height / 2, cz + halfZ - 0.45));
  }

  // cyan skirting strip
  for (const z of [cz - halfZ + 0.3, cz + halfZ - 0.3]) {
    group.add(box(23.4, 0.08, 0.08, mats.cyanGlow, cx, 0.22, z));
  }

  // window to space on the outer wall (a lit starfield card; the room is sealed)
  const windowGroup = new THREE.Group();
  windowGroup.position.set(cx - halfX + 0.28, 2.6, cz - 2.4);
  windowGroup.rotation.y = Math.PI / 2;
  const frameOuter = box(7.6, 3.0, 0.18, mats.interiorTrim);
  windowGroup.add(frameOuter);
  const starCardMat = new THREE.MeshBasicMaterial({ color: '#05070c' });
  const starCard = box(7.0, 2.5, 0.06, starCardMat, 0, 0, 0.1);
  windowGroup.add(starCard);
  for (let i = 0; i < 40; i += 1) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 4, 3), mats.cyanSoft);
    dot.position.set((hash01(i * 3.7) - 0.5) * 6.6, (hash01(i * 9.1) - 0.5) * 2.2, 0.14);
    windowGroup.add(dot);
  }
  group.add(windowGroup);

  // --- ceiling structure, wall panelling and floor markings ------------------
  for (let i = -2; i <= 2; i += 1) {
    group.add(box(23.6, 0.34, 0.34, mats.interiorTrim, cx, height - 0.38, cz + i * 4.1));
    group.add(box(0.34, 0.34, 19.6, mats.interiorTrim, cx + i * 4.6, height - 0.38, cz));
  }
  for (let i = 0; i < 7; i += 1) {
    const x = cx - 10.4 + i * 3.5;
    group.add(box(2.6, 0.08, 0.5, mats.lamp, x, height - 0.5, cz - 5.5));
    group.add(box(2.6, 0.08, 0.5, mats.lamp, x, height - 0.5, cz + 5.5));
  }
  // wall panel insets on the long walls
  for (let i = 0; i < 6; i += 1) {
    const x = cx - 9.4 + i * 3.8;
    group.add(box(2.9, 2.6, 0.12, mats.interiorTrim, x, 2.1, cz + halfZ - 0.3));
    group.add(box(2.9, 2.6, 0.12, mats.interiorTrim, x, 2.1, cz - halfZ + 0.3));
    group.add(box(2.8, 0.06, 0.06, mats.cyanSoft, x, 3.42, cz + halfZ - 0.42));
    group.add(box(2.8, 0.06, 0.06, mats.cyanSoft, x, 3.42, cz - halfZ + 0.42));
  }
  // deck signage and a station plan display
  const deckSign = signPlane('PORT HAVEN · HAB DECK', 7.2, 1.1, '#7FE9FF');
  deckSign.position.set(cx + 5.4, 4.45, cz + halfZ - 0.34);
  deckSign.rotation.y = Math.PI;
  group.add(deckSign);

  const map = mapScreen();
  map.position.set(cx + 1.2, 2.35, cz + halfZ - 0.34);
  map.rotation.y = Math.PI;
  group.add(map);
  group.add(box(3.9, 2.55, 0.12, mats.hullDark, cx + 1.2, 2.35, cz + halfZ - 0.42));
  group.add(box(0.12, 0.12, 0.06, mats.cyanGlow, cx + 1.2, 3.7, cz + halfZ - 0.46));

  // visible ceiling light housings
  for (const x of [-18, -12, -6]) {
    for (const z of [cz - 5.5, cz + 5.5]) {
      group.add(box(2.9, 0.18, 0.7, mats.interiorTrim, x, height - 0.44, z));
      group.add(box(2.5, 0.06, 0.4, mats.lamp, x, height - 0.53, z));
    }
  }

  // hazard stripe down the deck and guide lines to each console
  for (let i = 0; i < 10; i += 1) {
    const z = cz - 9 + i * 2.0;
    group.add(box(0.32, 0.02, 1.0, i % 2 === 0 ? mats.orangeBright : mats.hullDark, cx + 4.6, 0.03, z));
    group.add(box(0.32, 0.02, 1.0, i % 2 === 0 ? mats.orangeBright : mats.hullDark, cx - 4.6, 0.03, z));
  }
  group.add(box(19.2, 0.02, 0.22, mats.cyanSoft, cx, 0.03, cz + 4.2));

  // airlock door on the -Z wall
  const airlock = new THREE.Group();
  airlock.position.set(cx, 0, cz - halfZ + 0.32);
  airlock.add(box(4.2, 4.0, 0.28, mats.hullDark, 0, 2.0, 0));
  airlock.add(box(3.4, 3.4, 0.14, mats.interiorTrim, 0, 1.85, 0.16));
  airlock.add(box(3.0, 0.16, 0.1, mats.orangeBright, 0, 3.3, 0.24));
  airlock.add(box(0.16, 3.0, 0.1, mats.orangeBright, -1.5, 1.85, 0.24));
  airlock.add(box(0.16, 3.0, 0.1, mats.orangeBright, 1.5, 1.85, 0.24));
  airlock.add(box(0.5, 0.5, 0.06, mats.cyanGlow, 1.9, 2.3, 0.24));
  const dockSign = signPlane('DOCKING BAY 3', 3.6, 0.6, '#FF8A3D');
  dockSign.position.set(0, 4.5, 0.2);
  airlock.add(dockSign);
  group.add(airlock);

  // lockers, tool bench and cable trays
  for (let i = 0; i < 4; i += 1) {
    group.add(box(1.1, 2.3, 0.9, mats.aluminium, cx + 10.0, 1.15, cz - 6.4 + i * 1.2));
    group.add(box(0.06, 0.1, 0.06, mats.orangeBright, cx + 9.45, 1.5, cz - 6.4 + i * 1.2));
  }
  group.add(box(4.6, 1.0, 0.9, mats.interiorTrim, cx + 6.4, 0.5, cz - 8.4));
  group.add(box(4.4, 0.1, 0.8, mats.hullDark, cx + 6.4, 1.05, cz - 8.4));
  for (let i = 0; i < 4; i += 1) {
    group.add(box(0.18, 0.5, 0.18, mats.aluminiumLight, cx + 4.6 + i * 1.2, 1.35, cz - 8.6));
  }
  group.add(rod([cx - 11.2, 4.3, cz + 8.8], [cx + 1.4, 4.3, cz + 8.8], 0.16, mats.orange, 8));
  group.add(rod([cx - 11.2, 4.0, cz - 8.8], [cx + 1.4, 4.0, cz - 8.8], 0.12, mats.aluminium, 8));

  // a few crates for the construction console
  for (let i = 0; i < 3; i += 1) {
    group.add(box(1.6, 1.2, 1.5, i % 2 ? mats.orange : mats.aluminium, cx + 8.0 + i * 1.7, 0.6, cz + 8.4));
  }

  // --- consoles ------------------------------------------------------------
  const props = [];
  const makeConsole = (kind, label, x, z, yaw, accentMat) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.add(box(1.9, 0.9, 1.0, mats.interiorTrim, 0, 0.45, 0));
    g.add(box(1.7, 0.1, 0.8, mats.hullDark, 0, 0.92, 0));
    const screen = box(1.5, 0.72, 0.08, accentMat, 0, 1.32, 0.18);
    screen.rotation.x = -0.28;
    g.add(screen);
    g.add(box(0.06, 0.4, 0.06, mats.aluminium, 0, 1.1, -0.25));
    g.add(box(0.5, 0.06, 0.3, mats.orange, 0.55, 0.98, -0.1));
    // hazard stripe on the base
    const sign = signPlane(label.toUpperCase(), 4.0, 0.8, kind === 'build' ? '#FF8A3D' : '#7FE9FF');
    sign.position.set(x, 3.55, z + (Math.cos(yaw) > 0 ? 0.06 : -0.06));
    sign.rotation.y = yaw;
    group.add(sign);
    g.add(box(1.5, 0.1, 0.06, mats.orangeBright, 0, 0.55, 0.52));
    group.add(g);
    props.push({ kind, label, group: g, position: new THREE.Vector3(x, 0, z), radius: 2.4 });
    return g;
  };

  makeConsole('terminal', 'Trade Terminal', -5, 5.7, Math.PI, mats.cyanGlow);
  makeConsole('refinery', 'Refinery', -16.5, 5.4, Math.PI, mats.cyanGlow);
  makeConsole('build', 'Construction Console', -12, -5.7, 0, mats.orangeGlow);

  // refinery machinery behind its console
  const refineryRig = new THREE.Group();
  refineryRig.position.set(-17.2, 0, 7.2);
  refineryRig.add(box(4.4, 3.0, 2.6, mats.aluminium, 0, 1.5, 0));
  for (const x of [-1.3, 0, 1.3]) {
    const stack = cyl(0.42, 0.5, 3.4, 10, mats.orange, x, 3.1, 0);
    refineryRig.add(stack);
    refineryRig.add(cyl(0.5, 0.5, 0.18, 10, mats.orangeGlow, x, 4.85, 0));
  }
  refineryRig.add(box(4.8, 0.22, 2.9, mats.hullDark, 0, 0.25, 0));
  refineryRig.add(box(0.2, 1.4, 0.2, mats.cyanGlow, -2.25, 1.6, 0));
  group.add(refineryRig);

  // cargo containers
  const crateMat = [mats.orange, mats.aluminium, mats.hull];
  for (let i = 0; i < 6; i += 1) {
    const x = -20.4 + (i % 2) * 2.6;
    const y = 0.9 + Math.floor(i / 2) * 1.8;
    const z = -3.8 + (i % 3) * 0.4;
    const crate = box(2.4, 1.7, 2.3, crateMat[i % 3], x, y, z);
    group.add(crate);
    group.add(box(2.45, 0.16, 2.35, mats.hullDark, x, y + 0.7, z));
  }

  // benches and pipes for scale
  group.add(box(5.0, 0.5, 1.0, mats.interiorTrim, -8.5, 0.55, -8.8));
  for (let i = 0; i < 4; i += 1) {
    group.add(box(0.25, 0.55, 0.8, mats.aluminium, -10.4 + i * 1.3, 0.28, -8.8));
  }
  const pipeRun = rod([cx - 11.4, 4.7, cz + 8.6], [cx + 11.4, 4.7, cz + 8.6], 0.16, mats.orange, 8);
  group.add(pipeRun);
  group.add(rod([cx - 11.4, 4.4, cz - 8.6], [cx + 11.4, 4.4, cz - 8.6], 0.11, mats.aluminium, 8));

  // interior lights: warm work lamps + cyan fill
  for (const x of [-18, -12, -6]) {
    const l = new THREE.PointLight('#ffcf9a', 70, 22, 2);
    l.position.set(x, 4.6, 0);
    group.add(l);
  }
  const fill = new THREE.PointLight(PALETTE.cyan, 60, 24, 2);
  fill.position.set(-5, 2.2, 6.5);
  group.add(fill);

  // collision boxes in world XZ (walls plus furniture the player can bump into)
  const colliders = [
    { minX: cx - 12.4, maxX: cx - 11.6, minZ: cz - 10.4, maxZ: cz + 10.4 },
    { minX: cx + 11.6, maxX: cx + 12.4, minZ: cz - 10.4, maxZ: cz + 10.4 },
    { minX: cx - 12.4, maxX: cx + 12.4, minZ: cz - 10.4, maxZ: cz - 9.6 },
    { minX: cx - 12.4, maxX: cx + 12.4, minZ: cz + 9.6, maxZ: cz + 10.4 },
    { minX: -21.6, maxX: -18.0, minZ: -5.0, maxZ: -2.6 }, // crates
    { minX: -18.5, maxX: -15.9, minZ: 6.0, maxZ: 8.6 }, // refinery rig
    { minX: -11.0, maxX: -8.2, minZ: -9.4, maxZ: -8.2 }, // bench
  ];

  group.userData = { props, colliders, center: new THREE.Vector3(cx, 0, cz) };
  return group;
}

// ---------------------------------------------------------------------------
// asteroids
// ---------------------------------------------------------------------------
/** Five flat-shaded, deformed icosahedra shared by all 54 rocks. */
export function buildAsteroidGeometries() {
  const geometries = [];
  for (let variant = 0; variant < 5; variant += 1) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      const n = hash01(i * 1.7 + variant * 13.3);
      const n2 = hash01(i * 0.31 + variant * 5.1);
      const radius = 0.72 + n * 0.42 + n2 * 0.12;
      v.multiplyScalar(radius);
      // flatten one face so the rock reads as fractured rather than a blob
      v.y *= 0.86 + hash01(variant * 4.4) * 0.2;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    geometries.push(geo);
  }
  return geometries;
}

// ---------------------------------------------------------------------------
// construction modules
// ---------------------------------------------------------------------------
/** A finished module, sized from its authored extent (metres, half extents). */
export function buildModule(moduleId, mats, ghost = false) {
  const def = MODULE_BY_ID[moduleId];
  const half = def ? def.extent.map((e) => e / 100) : [3, 3, 3];
  const [hx, hy, hz] = half;
  const group = new THREE.Group();
  const ghostMat = ghost ? ghostMaterial() : null;
  const pick = (key) => ghostMat || mats[key];

  if (moduleId === 'solar_array') {
    group.add(box(hx * 2 * 0.35, hy * 2, hz * 0.5, pick('aluminium'), 0, 0, 0));
    const panel = box(hx * 2, hy * 0.55, hz * 2, pick('hullDark'), 0, hy * 0.7, 0);
    panel.rotation.z = 0.32;
    group.add(panel);
    for (let i = -2; i <= 2; i += 1) {
      const cell = box(hx * 0.28, hy * 0.1, hz * 1.85, pick('cyanSoft'), i * hx * 0.34, hy * 0.82, 0);
      cell.rotation.z = 0.32;
      group.add(cell);
    }
    group.add(rod([0, -hy, hz * 0.8], [0, hy * 0.9, hz * 0.8], 0.18, pick('aluminium'), 6));
  } else if (moduleId === 'storage_module') {
    for (const z of [-hz * 0.45, hz * 0.45]) {
      const tank = cyl(hx * 0.62, hx * 0.62, hy * 1.7, 12, pick('aluminium'), 0, 0, z);
      tank.rotation.z = Math.PI / 2;
      group.add(tank);
    }
    group.add(box(hx * 1.9, hy * 0.5, hz * 1.9, pick('hull'), 0, -hy * 0.7, 0));
    group.add(box(hx * 0.4, hy * 1.5, hz * 1.9, pick('orange'), -hx * 0.55, 0.1, 0));
    group.add(box(0.25, 0.25, hz * 1.9, pick('cyanGlow'), hx * 0.7, hy * 0.8, 0));
  } else if (moduleId === 'refinery_module') {
    group.add(box(hx * 2, hy * 1.8, hz * 2, pick('aluminium'), 0, 0, 0));
    group.add(box(hx * 2.05, hy * 0.3, hz * 2.05, pick('hullDark'), 0, hy * 0.6, 0));
    for (const z of [-hz * 0.5, hz * 0.5]) {
      group.add(cyl(0.55, 0.65, hy * 2.4, 10, pick('orange'), 0, hy * 1.2, z));
      group.add(cyl(0.6, 0.6, 0.16, 10, pick('orangeGlow'), 0, hy * 2.4, z));
    }
    group.add(box(0.2, hy * 1.1, hz * 1.9, pick('cyanGlow'), hx * 1.0, 0, 0));
    group.add(rod([0, -hy, -hz], [0, -hy, hz], 0.22, pick('orange'), 8));
  } else {
    const hab = cyl(hx * 0.95, hx * 0.95, hy * 1.8, 14, pick('aluminium'));
    hab.rotation.z = Math.PI / 2;
    group.add(hab);
    group.add(cyl(hx * 1.0, hx * 1.0, 0.25, 14, pick('orange'), hx * 0.5, 0, 0).rotateZ(Math.PI / 2));
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU;
      group.add(
        box(0.18, 1.0, 0.5, pick('cyanGlow'), 0, Math.sin(a) * hx * 0.95, Math.cos(a) * hx * 0.95),
      );
    }
    group.add(box(hx * 0.5, hy * 1.8, hz * 1.9, pick('hull'), -hx * 0.7, 0, 0));
  }

  // common skid / mounting frame
  group.add(box(hx * 1.9, 0.18, hz * 1.9, pick('orange'), 0, -hy, 0));
  return group;
}

/** Small canvas sign, readable in-world, no external texture files. */
function signPlane(text, width, height, color = '#1AC8FF') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 128);
  g.fillStyle = 'rgba(4,10,14,0.85)';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = color;
  g.font = '600 42px ui-monospace, Menlo, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
}

/** Hab-deck plan, drawn once to canvas; sits on the wall as a lit display. */
function mapScreen() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#04121a';
  g.fillRect(0, 0, 512, 320);
  g.strokeStyle = 'rgba(26,200,255,0.55)';
  g.lineWidth = 2;
  g.strokeRect(10, 10, 492, 300);
  g.strokeStyle = 'rgba(26,200,255,0.85)';
  g.lineWidth = 4;
  // deck outline
  g.strokeRect(60, 70, 300, 180);
  g.strokeRect(360, 120, 100, 70);
  g.strokeStyle = 'rgba(255,115,20,0.9)';
  g.strokeRect(120, 120, 80, 60);
  g.strokeStyle = 'rgba(26,200,255,0.6)';
  g.beginPath();
  g.moveTo(210, 70);
  g.lineTo(210, 250);
  g.moveTo(60, 160);
  g.lineTo(360, 160);
  g.stroke();
  g.fillStyle = 'rgba(255,115,20,0.95)';
  g.fillRect(150, 145, 20, 10);
  g.fillStyle = '#7fe9ff';
  g.font = '600 20px ui-monospace, Menlo, monospace';
  g.fillText('PORT HAVEN · DECK 3', 60, 46);
  g.font = '18px ui-monospace, Menlo, monospace';
  g.fillStyle = '#9fc4d4';
  g.fillText('TRADE', 128, 205);
  g.fillText('REFINERY', 250, 205);
  g.fillText('BERTHS', 380, 205);
  g.fillStyle = '#ff8a3d';
  g.beginPath();
  g.arc(160, 150, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7fe9ff';
  g.font = '16px ui-monospace, Menlo, monospace';
  g.fillText('YOU', 178, 156);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.25),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
}

function ghostMaterial() {
  return new THREE.MeshStandardMaterial({
    color: '#1AC8FF',
    emissive: '#1AC8FF',
    emissiveIntensity: 0.8,
    transparent: true,
    opacity: 0.42,
    metalness: 0.2,
    roughness: 0.4,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// backdrop
// ---------------------------------------------------------------------------
export function buildNebula() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#03050A');
  bg.addColorStop(0.48, '#070C16');
  bg.addColorStop(0.72, '#0C1020');
  bg.addColorStop(1, '#04060C');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 512);

  // a broad milky band, then warm and cool nebula lobes
  const band = g.createLinearGradient(0, 120, 1024, 430);
  band.addColorStop(0, 'rgba(60,80,120,0.10)');
  band.addColorStop(0.35, 'rgba(140,120,160,0.20)');
  band.addColorStop(0.6, 'rgba(90,130,150,0.13)');
  band.addColorStop(1, 'rgba(40,60,100,0.05)');
  g.fillStyle = band;
  g.fillRect(0, 0, 1024, 512);

  const blob = (x, y, r, color, alpha) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color.replace('ALPHA', alpha));
    grad.addColorStop(1, color.replace('ALPHA', '0'));
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  blob(210, 210, 260, 'rgba(126,60,140,ALPHA)', '0.30');
  blob(300, 300, 200, 'rgba(80,40,110,ALPHA)', '0.28');
  blob(760, 180, 300, 'rgba(30,110,150,ALPHA)', '0.24');
  blob(820, 320, 220, 'rgba(20,140,160,ALPHA)', '0.18');
  blob(520, 400, 260, 'rgba(160,70,50,ALPHA)', '0.13');
  blob(640, 120, 170, 'rgba(200,120,80,ALPHA)', '0.10');

  // fine star dust
  for (let i = 0; i < 1600; i += 1) {
    const x = hash01(i * 3.1) * 1024;
    const y = hash01(i * 7.7) * 512;
    const a = 0.05 + hash01(i * 2.2) * 0.22;
    g.fillStyle = `rgba(200,220,255,${a})`;
    g.fillRect(x, y, 1.2, 1.2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(7000, 40, 24);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.userData.texture = texture;
  return mesh;
}

export function buildStars() {
  const count = 4200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const theta = hash01(i * 1.7) * TAU;
    const phi = Math.acos(2 * hash01(i * 4.3) - 1);
    const r = 2400 + hash01(i * 9.9) * 2600;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r * 0.7;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    const warmth = hash01(i * 2.1);
    colors[i * 3] = 0.65 + warmth * 0.35;
    colors[i * 3 + 1] = 0.72 + warmth * 0.2;
    colors[i * 3 + 2] = 0.85 + hash01(i * 5.3) * 0.15;
    sizes[i] = 1.2 + hash01(i * 6.1) * 2.6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 2.4,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.renderOrder = -9;
  return points;
}

export function buildPlanets() {
  const group = new THREE.Group();
  const specs = [
    { name: 'Elysia', r: 420, pos: [3200, -260, -2600], color: '#cfc3a4', atmo: '#e8dcbc' },
    { name: 'Titanis', r: 260, pos: [-2600, 900, -3800], color: '#4a6b58', atmo: '#6f9c7d' },
    { name: 'Cinder', r: 150, pos: [3800, 1500, 2400], color: '#7a4030', atmo: '#b4643a' },
    { name: 'Nivalis', r: 190, pos: [-3400, -1200, 2600], color: '#8fb4c6', atmo: '#c3e4ef' },
  ];
  for (const spec of specs) {
    const mat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: 0.95,
      metalness: 0,
      emissive: spec.atmo,
      emissiveIntensity: 0.06,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(spec.r, 40, 26), mat);
    sphere.position.set(...spec.pos);
    sphere.userData.spin = 0.002 + spec.r * 0.00001;
    group.add(sphere);

    // thin atmospheric rim, additive so it stays cheap
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(spec.r * 1.025, 32, 20),
      new THREE.MeshBasicMaterial({
        color: spec.atmo,
        transparent: true,
        opacity: 0.09,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    rim.position.copy(sphere.position);
    group.add(rim);
  }
  return group;
}
