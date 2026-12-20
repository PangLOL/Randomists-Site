import * as THREE from 'three';

// Stacks sit on grass just outside the asphalt, plus one run across the
// southern infield. Each entry is world x, z, and a yaw for the stack.
const PERIMETER = [
  [142.78, 269.38, -0.911],
  [138.93, 262.96, -0.988],
  [135.3, 256.46, -1.064],
  [131.57, 249.96, -1.141],
  [129.02, 242.96, -1.217],
  [128.75, 235.53, -1.291],
  [130.22, 228.25, -1.363],
  [132.68, 221.22, -1.435],
  [135.33, 214.25, -1.512],
  [138.01, 207.25, -1.595],
  [139.01, 199.9, -1.685],
  [116.04, 183.08, -1.817],
  [112.81, 176.52, -1.866],
  [112.52, 169.17, -1.927],
  [114.01, 161.91, -1.99],
  [116.31, 154.81, -2.053],
  [118.7, 147.76, -2.115],
  [121.2, 140.77, -2.175],
  [123.87, 134.07, -2.233],
  [127.3, 127.5, -2.292],
  [131.02, 121.06, -2.35],
  [135.11, 114.88, -2.407],
  [139.28, 108.75, -2.463],
  [143.71, 102.84, -2.517],
  [148.27, 96.99, -2.571],
  [154.01, 92.29, -2.626],
  [160.75, 89.24, -2.681],
  [168.02, 88.14, -2.734],
  [175.37, 88.64, -2.785],
  [182.23, 91.19, -2.829],
  [188.37, 95.14, -2.868],
  [194.27, 99.41, -2.909],
  [200.08, 103.72, -2.952],
  [206.11, 107.93, -3.002],
  [212.06, 112.27, -3.056],
  [218.01, 116.64, -3.116],
  [224.05, 120.95, 3.1],
  [229.53, 125.89, 3.032],
  [233.42, 132.12, 2.974],
  [235.94, 190.27, 2.453],
  [240.22, 197.06, 2.12],
  [261.28, 201.43, 1.759],
  [267.84, 204.77, 1.665],
  [272.77, 210.42, 1.548],
  [275.87, 217.32, 1.426],
  [278.09, 224.56, 1.311],
  [279.93, 231.86, 1.208],
  [336.64, 218.8, 1.489],
  [342.33, 223.31, 1.456],
  [346.14, 229.55, 1.411],
  [347.7, 236.74, 1.358],
  [347.16, 244.1, 1.303],
  [345.49, 251.3, 1.247],
  [343.95, 258.55, 1.191],
  [342.29, 265.74, 1.137],
  // Grass in the southern infield, the red-and-white line visible inside the circuit.
  [190.0, 257.0, 0.4],
  [221.8, 241.1, 0.7],
  [228.2, 237.9, 0.8],
  [240.9, 231.5, 0.9],
  [247.3, 228.4, 1.0],
  [253.6, 225.2, 1.1],
];

// Outside the northern hairpin, beside the rounded infield. Pond 1 is the
// nearer pool; pond 2 sits further out and slightly west, matching the
// aerial pair. Sizes are metres.
const PONDS = [
  { x: 178, z: 80, rx: 7.2, rz: 4.8 },
  { x: 158, z: 72, rx: 5.6, rz: 4.2 },
];

const FOLIAGE = [
  // bushes, then medium trees. Heights stay under 7 m.
  { kind: 'bush', x: 168, z: 86, s: 1.1 },
  { kind: 'bush', x: 186, z: 86, s: 0.9 },
  { kind: 'bush', x: 172, z: 74, s: 1.0 },
  { kind: 'bush', x: 150, z: 78, s: 0.8 },
  { kind: 'bush', x: 164, z: 66, s: 1.15 },
  { kind: 'bush', x: 184, z: 74, s: 0.85 },
  { kind: 'bush', x: 152, z: 68, s: 0.7 },
  { kind: 'bush', x: 190, z: 78, s: 1.05 },
  { kind: 'tree', x: 148, z: 84, h: 5.2 },
  { kind: 'tree', x: 166, z: 62, h: 6.4 },
  { kind: 'tree', x: 188, z: 68, h: 4.8 },
  { kind: 'tree', x: 196, z: 84, h: 5.8 },
  { kind: 'tree', x: 154, z: 60, h: 6.6 },
  { kind: 'tree', x: 174, z: 60, h: 4.6 },
  { kind: 'tree', x: 142, z: 74, h: 5.5 },
  { kind: 'tree', x: 200, z: 74, h: 6.1 },
];

function addTireWalls(scene) {
  const geo = new THREE.TorusGeometry(0.32, 0.1, 8, 16);
  geo.rotateX(Math.PI / 2);
  const red = new THREE.MeshStandardMaterial({ color: '#c4453a', roughness: 0.86 });
  const white = new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.8 });
  for (const [x, z] of PERIMETER) {
    for (let layer = 0; layer < 3; layer += 1) {
      const mesh = new THREE.Mesh(geo, layer % 2 === 0 ? red : white);
      mesh.position.set(x, 0.2 + layer * 0.2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

function addPonds(scene) {
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#3e6f68',
    roughness: 0.28,
    metalness: 0.12,
  });
  for (const pond of PONDS) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 32), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.scale.set(pond.rx, pond.rz, 1);
    water.position.set(pond.x, 0.05, pond.z);
    water.receiveShadow = true;
    scene.add(water);
  }

  const leaf = new THREE.MeshStandardMaterial({ color: '#3f6b32', roughness: 0.9 });
  const leafDark = new THREE.MeshStandardMaterial({ color: '#2d5228', roughness: 0.9 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b5344', roughness: 0.9 });
  const bushGeo = new THREE.SphereGeometry(0.7, 10, 8);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 1, 6);
  const crownGeo = new THREE.ConeGeometry(1.15, 1, 8);
  for (const plant of FOLIAGE) {
    if (plant.kind === 'bush') {
      const bush = new THREE.Mesh(bushGeo, leaf);
      bush.scale.setScalar(plant.s);
      bush.position.set(plant.x, 0.45 * plant.s, plant.z);
      bush.castShadow = true;
      scene.add(bush);
    } else {
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.scale.y = plant.h * 0.38;
      trunk.position.set(plant.x, plant.h * 0.19, plant.z);
      trunk.castShadow = true;
      const crown = new THREE.Mesh(crownGeo, leafDark);
      crown.scale.set(1.15, plant.h * 0.62, 1.15);
      crown.position.set(plant.x, plant.h * 0.55, plant.z);
      crown.castShadow = true;
      scene.add(trunk, crown);
    }
  }
}

export function addCircuitDressing(scene) {
  addTireWalls(scene);
  addPonds(scene);
}
