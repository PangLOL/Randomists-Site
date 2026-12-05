import * as THREE from 'three';
import { BRAND } from './brand.js';

// Four builds of the same placeholder coupe. Selecting one swaps body
// panels, suspension, tires, aero, and the engine hardware, and the
// pre-battle menu shows the matching stat bars.
export const BUILDS = [
  {
    id: 'street',
    name: 'Street',
    tag: 'Stock gold coupe',
    parts: {
      body: 'GT street panels',
      suspension: 'Sport springs',
      tires: 'Road radials',
      aero: 'Lip spoiler',
      engine: 'Street tune',
    },
    stats: { power: 62, grip: 70, aero: 35, ride: 42, offroad: 22 },
    tireR: 0.34,
    tireW: 0.28,
    wheelX: 1.35,
    axle: 0.95,
    bodyY: 0.58,
    halfW: 1.15,
    halfL: 2.45,
    collide: 1.7,
    tireRough: 0.9,
    flare: 0,
    wing: 'lip',
    scoop: false,
    snorkel: false,
    blower: false,
    vents: false,
    splitter: 0,
    skirts: false,
    diffuser: false,
    lightbar: false,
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
    snorkel: false,
    blower: true,
    vents: false,
    splitter: 0,
    skirts: false,
    diffuser: false,
    lightbar: false,
    shock: 0.42,
    accent: BRAND.bangGreen,
  },
  {
    id: 'monster',
    name: 'Monster',
    tag: '4×4 lift and mud tires',
    parts: {
      body: 'Lifted 4×4 panels',
      suspension: 'Solid-axle lift',
      tires: 'Mud terrains',
      aero: 'Light bar',
      engine: 'Low-end torque map',
    },
    stats: { power: 76, grip: 46, aero: 12, ride: 96, offroad: 95 },
    tireR: 0.78,
    tireW: 0.5,
    wheelX: 1.46,
    axle: 1.38,
    bodyY: 1.38,
    halfW: 2.05,
    halfL: 2.6,
    collide: 2.2,
    tireRough: 1,
    flare: 0.42,
    wing: 'none',
    scoop: false,
    snorkel: true,
    blower: true,
    vents: false,
    splitter: 0,
    skirts: false,
    diffuser: false,
    lightbar: true,
    shock: 0.85,
    accent: BRAND.wordmarkBlack,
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
    snorkel: false,
    blower: false,
    vents: true,
    splitter: 0.48,
    skirts: true,
    diffuser: true,
    lightbar: false,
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
      color: BRAND.figureGold,
      metalness: 0.5,
      roughness: 0.32,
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

  // Same gold coupe shell on every build. Panels, stance, and hardware change.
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
        build.id === 'monster' ? mat.trim : mat.body,
        1.15,
        y - 0.02,
        side * (0.95 + flare * 0.35),
      );
      add(
        new THREE.BoxGeometry(1.15, 0.28, 0.22 + flare),
        build.id === 'monster' ? mat.trim : mat.body,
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
  if (build.snorkel) {
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 10), mat.trim, 0.15, y + 0.7, -0.72);
    add(new THREE.BoxGeometry(0.28, 0.1, 0.16), mat.trim, 0.15, y + 1.12, -0.72);
  }
  if (build.lightbar) {
    add(new THREE.BoxGeometry(0.16, 0.1, 1.3), mat.trim, -0.35, y + 0.92, 0);
    add(new THREE.BoxGeometry(0.1, 0.08, 0.22), mat.light, -0.35, y + 0.98, 0.4);
    add(new THREE.BoxGeometry(0.1, 0.08, 0.22), mat.light, -0.35, y + 0.98, -0.4);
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
      group.add(shock);
    }

    if (build.id === 'rally') {
      add(new THREE.BoxGeometry(0.06, 0.22, 0.28), mat.trim, x - 0.22, build.tireR, z);
    }
  }

  group.userData.wheels = wheels;
  group.userData.spec = {
    id: build.id,
    tireR: build.tireR,
    halfW: build.halfW,
    halfL: build.halfL,
    collide: build.collide,
  };
  return group;
}

export function spinWheels(group, distance) {
  const spec = group.userData.spec;
  if (!spec) return;
  const spin = distance / spec.tireR;
  for (const wheel of group.userData.wheels) {
    wheel.rotation.z = spin;
  }
}
