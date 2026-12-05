import * as THREE from 'three';
import { BRAND } from './brand.js';

// Three builds of the same placeholder coupe. Selecting one swaps body
// panels, suspension, tires, aero, and the engine hardware, and the
// pre-battle menu shows the matching stat bars.
export const BUILDS = [
  {
    id: 'street',
    name: 'Street',
    tag: 'Stock white coupe',
    parts: {
      body: 'GT street panels',
      suspension: 'Sport springs',
      tires: 'Road radials',
      aero: 'Lip spoiler',
      engine: 'Street tune',
    },
    stats: { power: 62, grip: 70, aero: 35, ride: 42, offroad: 22 },
    // 1991–1996 Prelude body (E-BB4 and the rest of that shell). Honda
    // type approval, shared by every trim: 4.440 × 1.765 × 1.290 m,
    // wheelbase 2.550, front track 1.525, rear track 1.515, minimum
    // ground clearance 0.145. The mesh stays the stylized coupe.
    bodyColor: '#f7f7f5',
    tireR: 0.305,
    tireW: 0.22,
    wheelX: 1.275,
    axle: 0.7625,
    bodyY: 0.58,
    halfW: 0.8825,
    halfL: 2.22,
    collide: 1.54,
    fit: {
      length: 4.44,
      width: 1.765,
      height: 1.29,
      clearance: 0.145,
      wheelbase: 2.55,
      trackFront: 1.525,
      trackRear: 1.515,
    },
    tireRough: 0.9,
    flare: 0,
    wing: 'lip',
    scoop: false,
    blower: false,
    vents: false,
    splitter: 0,
    skirts: false,
    diffuser: false,
    shock: 0.16,
    accent: null,
  },
  {
    id: 'rally',
    name: 'Rally',
    tag: 'Raised gravel setup',
    parts: {
      body: 'Gravel arches',
      suspension: 'Long-travel rally',
      tires: 'Gravel knobbies',
      aero: 'Roof scoop',
      engine: 'Mid-range rally map',
    },
    stats: { power: 68, grip: 66, aero: 30, ride: 72, offroad: 80 },
    tireR: 0.46,
    tireW: 0.34,
    wheelX: 1.38,
    axle: 1.05,
    bodyY: 0.86,
    halfW: 1.35,
    halfL: 2.5,
    collide: 1.85,
    tireRough: 1,
    flare: 0.18,
    wing: 'lip',
    scoop: true,
    blower: true,
    vents: false,
    splitter: 0,
    skirts: false,
    diffuser: false,
    shock: 0.42,
    accent: BRAND.bangGreen,
  },
  {
    id: 'timeattack',
    name: 'Time attack',
    tag: 'Slammed aero package',
    parts: {
      body: 'Widebody panels',
      suspension: 'Slammed coilovers',
      tires: 'Slicks',
      aero: 'Wing, splitter, diffuser',
      engine: 'Qualifying map',
    },
    stats: { power: 90, grip: 88, aero: 94, ride: 16, offroad: 14 },
    tireR: 0.32,
    tireW: 0.4,
    wheelX: 1.4,
    axle: 1.12,
    bodyY: 0.5,
    halfW: 1.5,
    halfL: 2.85,
    collide: 1.95,
    tireRough: 0.45,
    flare: 0.22,
    wing: 'gt',
    scoop: false,
    blower: false,
    vents: true,
    splitter: 0.48,
    skirts: true,
    diffuser: true,
    shock: 0.12,
    accent: BRAND.questionPink,
  },
];

export const BUILD_BY_ID = Object.fromEntries(BUILDS.map((build) => [build.id, build]));

export const STAT_LABELS = [
  ['power', 'Power'],
  ['grip', 'Grip'],
  ['aero', 'Aero'],
  ['ride', 'Ride'],
  ['offroad', 'Off-road'],
];

function makeMaterials(build) {
  return {
    body: new THREE.MeshStandardMaterial({
      color: build.bodyColor || BRAND.figureGold,
      metalness: build.bodyColor ? 0.22 : 0.5,
      roughness: build.bodyColor ? 0.4 : 0.32,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: BRAND.wordmarkBlack,
      metalness: 0.6,
      roughness: 0.4,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: '#16324a',
      metalness: 0.85,
      roughness: 0.12,
      transparent: true,
      opacity: 0.82,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: '#1a1a1a',
      metalness: build.id === 'timeattack' ? 0.2 : 0.1,
      roughness: build.tireRough,
    }),
    rim: new THREE.MeshStandardMaterial({
      color: build.id === 'timeattack' ? '#d5d8de' : '#e8e4dc',
      metalness: 0.85,
      roughness: 0.25,
    }),
    light: new THREE.MeshStandardMaterial({
      color: '#f5fbff',
      emissive: BRAND.atCyan,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    }),
    tail: new THREE.MeshStandardMaterial({
      color: BRAND.questionPink,
      emissive: BRAND.questionPink,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: build.accent || BRAND.questionPink,
      metalness: 0.35,
      roughness: 0.4,
    }),
    shock: new THREE.MeshStandardMaterial({
      color: build.id === 'timeattack' ? BRAND.questionPink : '#c9ccd1',
      metalness: 0.7,
      roughness: 0.35,
    }),
  };
}

export function createCoupe(build) {
  const group = new THREE.Group();
  group.name = `coupe-${build.id}`;
  const mat = makeMaterials(build);

  function add(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  const y = build.bodyY;
  const flare = build.flare;

  // Same coupe shell on every build. Panels, stance, and hardware change.
  // The street car is fitted to Prelude proportions after this shell.
  add(new THREE.BoxGeometry(4.1, 0.55, 1.85 + flare), mat.body, 0, y, 0);
  add(new THREE.BoxGeometry(0.7, 0.38, 1.65 + flare * 0.6), mat.body, 2.2, y - 0.08, 0);
  add(new THREE.BoxGeometry(0.55, 0.42, 1.75 + flare), mat.body, -2.1, y - 0.03, 0);
  add(new THREE.BoxGeometry(1.55, 0.52, 1.5), mat.glass, -0.28, y + 0.5, 0);
  add(new THREE.BoxGeometry(1.2, 0.08, 1.35), mat.trim, -0.35, y + 0.78, 0);

  add(new THREE.BoxGeometry(0.08, 0.14, 0.38), mat.light, 2.54, y - 0.02, 0.55);
  add(new THREE.BoxGeometry(0.08, 0.14, 0.38), mat.light, 2.54, y - 0.02, -0.55);
  add(new THREE.BoxGeometry(0.08, 0.14, 0.36), mat.tail, -2.38, y, 0.58);
  add(new THREE.BoxGeometry(0.08, 0.14, 0.36), mat.tail, -2.38, y, -0.58);

  if (build.accent && build.id === 'rally') {
    add(new THREE.BoxGeometry(3.2, 0.08, 0.18), mat.accent, -0.1, y + 0.16, 0.96);
    add(new THREE.BoxGeometry(3.2, 0.08, 0.18), mat.accent, -0.1, y + 0.16, -0.96);
  }

  if (flare > 0) {
    for (const side of [1, -1]) {
      add(
        new THREE.BoxGeometry(1.35, 0.28, 0.22 + flare),
        mat.body,
        1.15,
        y - 0.02,
        side * (0.95 + flare * 0.35),
      );
      add(
        new THREE.BoxGeometry(1.15, 0.28, 0.22 + flare),
        mat.body,
        -1.25,
        y - 0.02,
        side * (0.95 + flare * 0.35),
      );
    }
  }

  if (build.wing === 'lip') {
    add(new THREE.BoxGeometry(0.12, 0.08, 1.35), mat.trim, -2.28, y + 0.37, 0);
    add(new THREE.BoxGeometry(0.08, 0.28, 0.08), mat.trim, -2.22, y + 0.22, 0.5);
    add(new THREE.BoxGeometry(0.08, 0.28, 0.08), mat.trim, -2.22, y + 0.22, -0.5);
  } else if (build.wing === 'gt') {
    add(new THREE.BoxGeometry(0.08, 0.62, 0.08), mat.accent, -2.15, y + 0.55, 0.55);
    add(new THREE.BoxGeometry(0.08, 0.62, 0.08), mat.accent, -2.15, y + 0.55, -0.55);
    add(new THREE.BoxGeometry(0.55, 0.06, 1.85), mat.accent, -2.28, y + 0.88, 0);
    add(new THREE.BoxGeometry(0.7, 0.05, 1.7), mat.accent, 2.15, build.splitter * 0.35 + 0.12, 0);
  }

  if (build.skirts) {
    add(new THREE.BoxGeometry(3.3, 0.1, 0.08), mat.accent, -0.1, 0.16, 1.02);
    add(new THREE.BoxGeometry(3.3, 0.1, 0.08), mat.accent, -0.1, 0.16, -1.02);
  }
  if (build.diffuser) {
    add(new THREE.BoxGeometry(0.4, 0.12, 1.4), mat.trim, -2.35, 0.2, 0);
  }
  if (build.scoop) {
    add(new THREE.BoxGeometry(0.55, 0.22, 0.7), mat.trim, 0.7, y + 0.34, 0);
  }
  if (build.blower) {
    add(new THREE.BoxGeometry(0.7, 0.16, 0.46), mat.trim, 1.15, y + 0.32, 0);
  }
  if (build.vents) {
    add(new THREE.BoxGeometry(0.35, 0.06, 0.16), mat.trim, 1.05, y + 0.3, 0.28);
    add(new THREE.BoxGeometry(0.35, 0.06, 0.16), mat.trim, 1.05, y + 0.3, -0.28);
  }
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(build.tireR, build.tireR, build.tireW, 20);
  const rimGeo = new THREE.CylinderGeometry(build.tireR * 0.58, build.tireR * 0.58, build.tireW + 0.02, 16);
  const positions = [
    [build.wheelX, build.axle],
    [build.wheelX, -build.axle],
    [-build.wheelX, build.axle],
    [-build.wheelX, -build.axle],
  ];
  for (const [x, z] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(x, build.tireR, z);
    const tire = new THREE.Mesh(tireGeo, mat.rubber);
    const rim = new THREE.Mesh(rimGeo, mat.rim);
    tire.rotation.x = Math.PI / 2;
    rim.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    rim.castShadow = true;
    pivot.add(tire, rim);
    group.add(pivot);
    wheels.push(pivot);

    const shockLen = Math.max(0.12, build.bodyY - build.tireR);
    if (build.shock > 0.1) {
      const shock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, shockLen, 8),
        mat.shock,
      );
      shock.position.set(x, build.tireR + shockLen / 2, z * 0.72);
      shock.castShadow = true;
      shock.userData.role = 'shock';
      shock.userData.wheel = pivot;
      group.add(shock);
    }

    if (build.id === 'rally') {
      add(new THREE.BoxGeometry(0.06, 0.22, 0.28), mat.trim, x - 0.22, build.tireR, z);
    }
  }

  group.userData.wheels = wheels;
  if (build.fit) fitCoupe(group, build);
  const fitted = build.fit ? bodyBounds(group) : null;
  group.userData.spec = {
    id: build.id,
    tireR: build.tireR,
    halfW: fitted ? Math.max(Math.abs(fitted.min.z), Math.abs(fitted.max.z)) : build.halfW,
    halfL: fitted ? Math.max(Math.abs(fitted.min.x), Math.abs(fitted.max.x)) : build.halfL,
    collide: build.collide,
  };
  return group;
}

function bodyBounds(group) {
  const box = new THREE.Box3();
  group.updateMatrixWorld(true);
  for (const child of group.children) {
    if (!child.isMesh || child.userData.role === 'shock') continue;
    box.expandByObject(child);
  }
  return box;
}

// Scale the shell (not the wheels) onto a real length, width, height, and
// ground clearance, then park the axles on the given wheelbase and tracks.
// Overhangs keep the shell's front/rear split. Rally and time attack skip this.
function fitCoupe(group, build) {
  const fit = build.fit;
  const wheels = group.userData.wheels;
  const before = bodyBounds(group);
  const size = before.getSize(new THREE.Vector3());
  const sx = fit.length / size.x;
  const sy = (fit.height - fit.clearance) / (before.max.y - before.min.y);
  const sz = fit.width / size.z;
  const lift = fit.clearance - before.min.y * sy;
  const frontWheelX = Math.max(...wheels.map((wheel) => wheel.position.x));
  const rearWheelX = Math.min(...wheels.map((wheel) => wheel.position.x));
  const frontOverhang = before.max.x - frontWheelX;
  const rearOverhang = rearWheelX - before.min.x;
  const overhang = fit.length - fit.wheelbase;
  const frontShare = frontOverhang / (frontOverhang + rearOverhang);
  const frontAxle = fit.length / 2 - overhang * frontShare;
  const rearAxle = -fit.length / 2 + overhang * (1 - frontShare);

  for (const child of group.children) {
    if (!child.isMesh || child.userData.role === 'shock') continue;
    child.position.x *= sx;
    child.position.y = child.position.y * sy + lift;
    child.position.z *= sz;
    child.scale.set(sx, sy, sz);
  }

  const fitted = bodyBounds(group);
  const shiftX = -((fitted.min.x + fitted.max.x) / 2);
  for (const child of group.children) {
    if (!child.isMesh || child.userData.role === 'shock') continue;
    child.position.x += shiftX;
  }

  for (const wheel of wheels) {
    const front = wheel.position.x >= 0;
    wheel.position.x = front ? frontAxle : rearAxle;
    const track = front ? fit.trackFront : fit.trackRear;
    wheel.position.z = Math.sign(wheel.position.z || 1) * (track / 2);
    wheel.position.y = build.tireR;
  }

  for (const child of group.children) {
    if (child.userData.role !== 'shock') continue;
    const wheel = child.userData.wheel;
    const length = child.geometry.parameters.height;
    child.position.set(wheel.position.x, build.tireR + length / 2, wheel.position.z * 0.72);
  }
}

export function spinWheels(group, distance) {
  const spec = group.userData.spec;
  if (!spec) return;
  const spin = distance / spec.tireR;
  for (const wheel of group.userData.wheels) {
    wheel.rotation.z = spin;
  }
}
