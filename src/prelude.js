import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// The GLB's nose is +Z. The rig drives along -Z, so the street mesh yaws
// halfway around before it is parented.
export const STREET_NOSE_YAW = Math.PI;

// Sunlit fender on the owner's photo is about #F4F6F6. The scene has no
// environment map, so a higher metalness pulls that white toward gray.
// The albedo sits a step brighter than the sample, cool, and short of
// pure white; the sun still makes the gloss.
const FROST = '#FBFCFD';
const FROST_METAL = 0.22;
const FROST_ROUGH = 0.28;

const PAINT_MATERIAL = 'silver1';
const CABIN_GLASS = '[Translucent Glass Gray]';
const CORNERS = ['FL', 'FR', 'RL', 'RR'];

// Official body width, not the mirror-to-mirror 1.949 m, so the parked
// box still fits the garage. Mirrors overhang that box.
export const STREET_SPEC = {
  id: 'street',
  tireR: 0.285,
  halfW: 1.765 / 2,
  halfL: 4.44 / 2,
  collide: 1.6,
  spinAxis: 'x',
};

const slots = [];
let template = null;
let loading = null;

export function createStreetSlot() {
  const group = new THREE.Group();
  group.name = 'coupe-street';
  group.userData.spec = { ...STREET_SPEC };
  group.userData.wheels = [];
  if (template) mountStreet(group);
  else slots.push(group);
  return group;
}

export function loadStreetPrelude() {
  if (!loading) {
    loading = fetchPrelude().catch((error) => {
      console.error('Prelude mesh failed to load', error);
      throw error;
    });
  }
  return loading;
}

async function fetchPrelude() {
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  const gltf = await loader.loadAsync('/assets/cars/prelude-bb4.glb');
  template = prepareTemplate(gltf.scene);
  draco.dispose();
  for (const group of slots) mountStreet(group);
  slots.length = 0;
}

function prepareTemplate(scene) {
  const root = new THREE.Group();
  root.name = 'prelude-bb4';
  const buckets = Object.fromEntries(CORNERS.map((corner) => [corner, []]));
  for (const child of [...scene.children]) {
    const corner = cornerOf(child.name);
    if (corner) buckets[corner].push(child);
    else root.add(child);
  }
  for (const corner of CORNERS) {
    const parts = buckets[corner];
    if (!parts.length) continue;
    const hub = new THREE.Group();
    hub.name = `Wheel_${corner}`;
    hub.position.copy(parts[0].position);
    for (const part of parts) {
      part.position.set(0, 0, 0);
      hub.add(part);
    }
    root.add(hub);
  }
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const material = node.material;
    if (!material) return;
    if (material.name === PAINT_MATERIAL) {
      material.color.set(FROST);
      material.metalness = FROST_METAL;
      material.roughness = FROST_ROUGH;
    } else if (material.name === CABIN_GLASS) {
      // SketchUp left the cabin nearly opaque. Keep the tint, let the
      // interior read through.
      material.transparent = true;
      material.opacity = 0.28;
      material.depthWrite = false;
      material.roughness = 0.06;
    }
  });
  return root;
}

function cornerOf(name) {
  const match = /^Wheel_(FL|FR|RL|RR)_/.exec(name || '');
  return match ? match[1] : null;
}

function mountStreet(group) {
  const model = template.clone(true);
  const shadows = group.userData.castShadow !== false;
  const wheels = [];
  model.traverse((node) => {
    if (/^Wheel_(FL|FR|RL|RR)$/.test(node.name)) wheels.push(node);
    if (node.isMesh) node.castShadow = shadows;
  });
  group.add(model);
  group.userData.wheels = wheels;
}
