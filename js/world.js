/**
 * Scene assembly and per-frame visual updates.
 *
 * Owns: renderer/scene/camera, lights, nebula, stars, planets, the station and
 * its hab deck, the instanced asteroid field, the three construction berths, the
 * mining beam, and the placed-module meshes.
 */
import * as THREE from '../vendor/three.module.js';
import { LAYOUT, PALETTE, MODULE_BY_ID } from './gamedata.js';
import { glowSprite, hash01, TAU, clamp } from './util.js';
import {
  createMaterials,
  buildShip,
  buildStation,
  buildInterior,
  buildAsteroidGeometries,
  buildModule,
  buildNebula,
  buildStars,
  buildPlanets,
} from './models.js';

export class World {
  constructor(canvas, asteroids) {
    this.canvas = canvas;
    this.asteroids = asteroids;
    this.state = null;
    this.elapsed = 0;
    this.mode = 'menu';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#05070c', 0.00011);

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.5,
      20000,
    );
    this.camera.position.set(-40, 26, 70);
    this.camera.lookAt(0, 4, 0);

    this.materials = createMaterials();
    this.buildLights();
    this.buildBackdrop();
    this.buildStation();
    this.buildBerths();
    this.buildAsteroidField();
    this.buildShip();
    this.buildInterior();
    this.buildBeam();
    this.buildTargetBracket();

    this.tmpMatrix = new THREE.Matrix4();
    this.tmpQuat = new THREE.Quaternion();
    this.tmpVec = new THREE.Vector3();
    this.tmpScale = new THREE.Vector3();

    window.addEventListener('resize', () => this.onResize());
  }

  // -------------------------------------------------------------------------
  // construction
  // -------------------------------------------------------------------------
  buildLights() {
    // Key from the -Z approach lane: the player looks at the station from there,
    // so the face they see is the one that must be lit.
    const key = new THREE.DirectionalLight('#fff0d8', 3.0);
    key.position.set(110, 150, -150);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#5C9EFF', 1.5);
    rim.position.set(-150, 40, 120);
    this.scene.add(rim);

    // Camera-side fill: the chase camera sits on the +Z side, so the surfaces
    // facing the player (ship rear, rock faces) need their own soft source.
    const fill = new THREE.DirectionalLight('#cfe2ff', 1.35);
    fill.position.set(40, 80, 160);
    this.scene.add(fill);

    // Docking floods: practical lights on the approach lane.
    const floods = new THREE.PointLight('#d8ecff', 320, 190, 2);
    floods.position.set(0, 14, 58);
    this.scene.add(floods);

    this.scene.add(new THREE.HemisphereLight('#5a7090', '#1a1210', 0.75));

    // work lights on the dock arm, so the clamp reads from the approach lane
    const stationGlow = new THREE.PointLight('#9fdcff', 220, 110, 2);
    stationGlow.position.set(0, 6, 34);
    this.scene.add(stationGlow);
    this.stationGlow = stationGlow;

    const hubGlow = new THREE.PointLight('#ffb066', 160, 80, 2);
    hubGlow.position.set(0, 10, 12);
    this.scene.add(hubGlow);
    this.hubGlow = hubGlow;
  }

  buildBackdrop() {
    this.nebula = buildNebula();
    this.scene.add(this.nebula);

    // Metals need something to reflect: bake the nebula canvas into an
    // environment map once (cheap, no external HDR, works offline).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.envMap = pmrem.fromEquirectangular(this.nebula.userData.texture).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 1.05;
    pmrem.dispose();
    this.stars = buildStars();
    this.scene.add(this.stars);
    this.planets = buildPlanets();
    this.scene.add(this.planets);

    // distant tumbling debris, cheap instanced pebbles for parallax
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: '#4b4640',
      roughness: 0.95,
      flatShading: true,
    });
    const count = 90;
    this.debris = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i += 1) {
      const a = hash01(i * 1.3) * TAU;
      const r = 260 + hash01(i * 4.4) * 900;
      const y = (hash01(i * 8.8) - 0.5) * 300;
      const s = 0.6 + hash01(i * 2.2) * 3.4;
      m.compose(
        new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(hash01(i) * TAU, hash01(i * 5) * TAU, hash01(i * 7) * TAU),
        ),
        new THREE.Vector3(s, s, s),
      );
      this.debris.setMatrixAt(i, m);
    }
    this.debris.instanceMatrix.needsUpdate = true;
    this.scene.add(this.debris);
  }

  buildStation() {
    this.station = buildStation(this.materials);
    this.scene.add(this.station);
    this.dockRing = this.station.userData.dockRing;
    this.beacons = this.station.userData.beacons;
  }

  buildBerths() {
    this.berths = new THREE.Group();
    for (const berth of LAYOUT.berths) {
      const g = new THREE.Group();
      g.position.set(LAYOUT.buildPlaneX, berth.y, berth.z);
      const half = LAYOUT.berthHalf;
      const frameMat = this.materials.orange;
      const bar = 0.22;
      // square aperture in the Y/Z plane, with short stand-offs along +X
      g.add(this.boxAt(bar, bar, half * 2, frameMat, 0, half, 0));
      g.add(this.boxAt(bar, bar, half * 2, frameMat, 0, -half, 0));
      g.add(this.boxAt(bar, half * 2, bar, frameMat, 0, 0, half));
      g.add(this.boxAt(bar, half * 2, bar, frameMat, 0, 0, -half));
      for (const [sy, sz] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        g.add(this.boxAt(2.4, bar, bar, frameMat, -1.2, sy * half, sz * half));
      }
      // cyan beacon above the berth
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 8, 6),
        this.materials.cyanGlow,
      );
      beacon.position.set(0, half + 2.2, 0);
      g.add(beacon);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(half * 0.55, 0.08, 4, 24),
        this.materials.cyanSoft,
      );
      g.add(halo);
      // faint berth grid
      for (let i = -3; i <= 3; i += 1) {
        g.add(this.boxAt(0.03, 0.03, half * 2, this.materials.cyanSoft, 0, i * 2, 0));
        g.add(this.boxAt(0.03, half * 2, 0.03, this.materials.cyanSoft, 0, 0, i * 2));
      }
      this.berths.add(g);
    }
    this.scene.add(this.berths);
  }

  boxAt(w, h, d, mat, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  buildAsteroidField() {
    const geometries = buildAsteroidGeometries();
    this.rockMeshes = [];
    this.rockLookup = new Map();
    const counts = [0, 0, 0, 0, 0];
    for (const a of this.asteroids) counts[a.variant] += 1;

    const materials = [
      new THREE.MeshStandardMaterial({
        color: '#7a6156',
        flatShading: true,
        roughness: 0.95,
        metalness: 0.08,
      }),
      new THREE.MeshStandardMaterial({
        color: '#6f7780',
        flatShading: true,
        roughness: 0.93,
        metalness: 0.1,
      }),
      new THREE.MeshStandardMaterial({
        color: '#93b6c6',
        flatShading: true,
        roughness: 0.78,
        metalness: 0.12,
      }),
      new THREE.MeshStandardMaterial({
        color: '#585044',
        flatShading: true,
        roughness: 0.97,
        metalness: 0.05,
      }),
      new THREE.MeshStandardMaterial({
        color: '#4c5158',
        flatShading: true,
        roughness: 0.95,
        metalness: 0.07,
      }),
    ];

    for (let v = 0; v < 5; v += 1) {
      const mesh = new THREE.InstancedMesh(geometries[v], materials[v], counts[v]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = true;
      this.rockMeshes.push(mesh);
      this.scene.add(mesh);
    }

    const cursors = [0, 0, 0, 0, 0];
    for (const a of this.asteroids) {
      const idx = cursors[a.variant];
      cursors[a.variant] += 1;
      this.rockLookup.set(a.id, { mesh: this.rockMeshes[a.variant], index: idx, def: a });
    }
    this.updateAsteroids();
  }

  buildShip() {
    this.ship = buildShip(this.materials);
    this.scene.add(this.ship);
  }

  buildInterior() {
    this.interior = buildInterior(this.materials);
    this.interior.visible = false;
    this.scene.add(this.interior);
    this.interiorProps = this.interior.userData.props;
    this.interiorColliders = this.interior.userData.colliders;
  }

  buildTargetBracket() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(26,200,255,0.95)';
    g.lineWidth = 4;
    const arm = 26;
    const pad = 10;
    for (const [x, y, dx, dy] of [
      [pad, pad, 1, 1],
      [128 - pad, pad, -1, 1],
      [pad, 128 - pad, 1, -1],
      [128 - pad, 128 - pad, -1, -1],
    ]) {
      g.beginPath();
      g.moveTo(x + dx * arm, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * arm);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: '#bff4ff',
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.targetBracket = new THREE.Sprite(mat);
    this.targetBracket.visible = false;
    this.scene.add(this.targetBracket);
  }

  setTarget(def) {
    if (!def) {
      this.targetBracket.visible = false;
      return;
    }
    this.targetBracket.visible = this.mode !== 'station';
    this.targetBracket.position.set(def.position[0], def.position[1], def.position[2]);
    const r = def.radius * 2.9;
    this.targetBracket.scale.set(r, r, 1);
  }

  buildBeam() {
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 1, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#bff6ff',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const flareMat = new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(glowSprite()),
      color: '#dffaff',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flare = new THREE.Sprite(flareMat);
    flare.scale.set(3.2, 3.2, 1);

    this.beam = new THREE.Group();
    this.beam.add(core, glow, flare);
    this.beamCore = core;
    this.beamGlow = glow;
    this.beamFlare = flare;
    this.beam.visible = false;
    this.scene.add(this.beam);

    // soft cyan spill light while mining
    this.beamLight = new THREE.PointLight(PALETTE.cyan, 0, 60, 2);
    this.scene.add(this.beamLight);
  }

  // -------------------------------------------------------------------------
  // state hooks
  // -------------------------------------------------------------------------
  setState(state) {
    this.state = state;
    this.syncModules();
    this.updateAsteroids();
  }

  /** Rebuild the placed-module meshes from state (after load, sell, place). */
  syncModules() {
    if (!this.state) return;
    if (!this.moduleGroup) {
      this.moduleGroup = new THREE.Group();
      this.scene.add(this.moduleGroup);
    }
    const keep = new Set();
    for (const placed of this.state.modules) {
      const key = `${placed.siteId}:${placed.y}:${placed.z}`;
      keep.add(key);
      if (this.moduleGroup.userData[key]) continue;
      const mesh = buildModule(placed.moduleId, this.materials);
      mesh.position.set(LAYOUT.buildPlaneX, placed.y, placed.z);
      this.moduleGroup.add(mesh);
      this.moduleGroup.userData[key] = mesh;
    }
    for (const key of Object.keys(this.moduleGroup.userData)) {
      if (!keep.has(key)) {
        const mesh = this.moduleGroup.userData[key];
        this.moduleGroup.remove(mesh);
        mesh.traverse((o) => {
          if (o.geometry && o.geometry !== undefined) o.geometry.dispose?.();
        });
        delete this.moduleGroup.userData[key];
      }
    }
  }

  updateAsteroids() {
    if (!this.state) return;
    const m = this.tmpMatrix;
    for (const a of this.asteroids) {
      const entry = this.rockLookup.get(a.id);
      if (!entry) continue;
      const fraction = this.state.fractionOf(a.id);
      const depleted = fraction <= 0.01;
      const scale = a.scale * (depleted ? 0.35 : 0.55 + 0.45 * fraction);
      this.tmpQuat.setFromEuler(new THREE.Euler(a.rotation[0], a.rotation[1], a.rotation[2]));
      this.tmpVec.set(a.position[0], a.position[1], a.position[2]);
      this.tmpScale.set(scale, scale, scale);
      m.compose(this.tmpVec, this.tmpQuat, this.tmpScale);
      entry.mesh.setMatrixAt(entry.index, m);
      const tint = depleted ? 0.35 : 0.62 + 0.38 * fraction;
      entry.mesh.setColorAt(entry.index, new THREE.Color(tint, tint * 0.97, tint * 0.92));
    }
    for (const mesh of this.rockMeshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // beam
  // -------------------------------------------------------------------------
  setBeam(active, from, to, intensity = 1) {
    if (!active || !from || !to) {
      this.beam.visible = false;
      this.beamLight.intensity = 0;
      return;
    }
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.2) {
      this.beam.visible = false;
      this.beamLight.intensity = 0;
      return;
    }
    this.beam.visible = true;
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    this.beam.position.copy(mid);
    this.beam.quaternion.copy(quat);
    this.beamCore.scale.set(1, len, 1);
    this.beamGlow.scale.set(1, len, 1);
    this.beamFlare.position.set(0, len / 2, 0);
    this.beamFlare.scale.setScalar(2.6 + intensity * 1.4);
    this.beamLight.position.copy(to);
    this.beamLight.intensity = 28 * intensity;
  }

  // -------------------------------------------------------------------------
  // modes
  // -------------------------------------------------------------------------
  setMode(mode) {
    this.mode = mode;
    const stationVisible = mode !== 'station';
    this.station.visible = stationVisible;
    this.berths.visible = stationVisible;
    if (this.moduleGroup) this.moduleGroup.visible = stationVisible;
    this.rockMeshes.forEach((mesh) => {
      mesh.visible = stationVisible;
    });
    this.debris.visible = stationVisible;
    this.stationGlow.intensity = stationVisible ? 120 : 0;
    this.interior.visible = mode === 'station';
    this.ship.visible = mode === 'flight' || mode === 'menu';
    if (mode !== 'flight') this.setBeam(false);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h);
  }

  update(dt) {
    this.elapsed += dt;
    const t = this.elapsed;

    // beacons pulse on alternate phases
    this.beacons.forEach((b, i) => {
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
      b.scale.setScalar(0.75 + pulse * 0.5);
    });
    if (this.dockRing) {
      this.dockRing.rotation.z = t * 0.15;
    }
    if (this.planets) {
      this.planets.children.forEach((child, i) => {
        if (child.userData && child.userData.spin) child.rotation.y += child.userData.spin * dt;
      });
    }
    if (this.debris) this.debris.rotation.y = t * 0.004;

    this.updateAsteroids();

    // engine nozzles flare with throttle (set from the ship controller)
    if (this.ship) {
      const nozzles = this.ship.userData.nozzles;
      const throttle = this.engineGlow || 0;
      for (const n of nozzles) {
        n.glow.material.emissiveIntensity = 0.5 + throttle * 3.2;
        n.glow.scale.setScalar(1 + throttle * 0.45);
      }
      if (this.ship.userData.emitterLight) {
        this.ship.userData.emitterLight.intensity = this.miningLight || 0;
      }
    }

    if (this.interior.visible) {
      const flicker = 0.94 + 0.06 * Math.sin(t * 9.3) * Math.sin(t * 3.1);
      this.materials.lamp.emissiveIntensity = 2.2 * flicker;
      this.materials.cyanGlow.emissiveIntensity = 2.6;
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Clamp + slide a sphere against station and asteroids. Returns hit info. */
  collide(position, radius, velocity) {
    let hit = false;
    // Stops the craft just outside the dock collar at z=32, not inside the hub.
    const stationR = 34;
    const stationDist = position.length();
    if (stationDist < stationR + radius) {
      // Keep the normal unit-length: it is reused by the scrape response, and
      // scaling it here would multiply the velocity by the clamp distance.
      const normal = position.clone().normalize();
      position.copy(normal).multiplyScalar(stationR + radius + 0.2);
      this.scrape(velocity, normal);
      hit = true;
      return { hit, normal, what: 'station' };
    }

    for (const a of this.asteroids) {
      const center = this.tmpVec.set(a.position[0], a.position[1], a.position[2]);
      const fraction = this.state ? this.state.fractionOf(a.id) : 1;
      const r = a.radius * (fraction <= 0.01 ? 0.35 : 0.55 + 0.45 * fraction);
      const d = position.distanceTo(center);
      if (d < r + radius) {
        const normal = new THREE.Vector3().subVectors(position, center).normalize();
        position.copy(center).addScaledVector(normal, r + radius + 0.1);
        this.scrape(velocity, normal);
        hit = true;
        return { hit, normal, what: a.id };
      }
    }
    return { hit, normal: null, what: null };
  }

  scrape(velocity, normal) {
    if (!velocity) return;
    const into = velocity.dot(normal);
    if (into < 0) velocity.addScaledVector(normal, -into);
    velocity.multiplyScalar(0.85);
  }
}
