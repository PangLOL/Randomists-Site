import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { markNear } from './occlusion.js';
import { vaultEntryError, vaultItems, vaultMeshPath } from './furnitureVault.js';

// Placeable props. The authored lounge in home.js stays where it is.
// Stand-ins are procedural so the mode works before Shapr GLBs arrive.
// Files dropped in public/assets/furniture/*.glb are listed by the Vite
// manifest and show up in the palette without a code change.

const catalog = new Map();
const templates = new Map();
let loader;

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.74, metalness: 0, ...extra });
}

function addBox(group, w, h, d, x, y, z, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function leg(group, x, z, h, mat) {
  addBox(group, 0.06, h, 0.06, x, 0, z, mat);
}

function buildSofa() {
  const group = new THREE.Group();
  const tan = material('#c4a27a');
  const dark = material('#8d6844');
  addBox(group, 2.05, 0.4, 0.86, 0.15, 0, 0.22, tan);
  addBox(group, 2.05, 0.42, 0.16, 0.15, 0.4, 0.57, dark);
  addBox(group, 0.16, 0.42, 0.7, 1.1, 0.4, 0.14, dark);
  addBox(group, 0.82, 0.4, 1.15, -0.76, 0, -0.28, tan);
  addBox(group, 0.16, 0.42, 1.15, -1.09, 0.4, -0.28, dark);
  addBox(group, 0.4, 0.1, 0.36, 0.45, 0.4, 0.12, material('#efe6d6'));
  return group;
}

function buildArmchair() {
  const group = new THREE.Group();
  const tan = material('#b98960');
  const dark = material('#6e5138');
  addBox(group, 0.78, 0.4, 0.78, 0, 0, 0, tan);
  addBox(group, 0.78, 0.42, 0.12, 0, 0.4, -0.33, dark);
  addBox(group, 0.1, 0.28, 0.66, -0.34, 0.4, 0.04, dark);
  addBox(group, 0.1, 0.28, 0.66, 0.34, 0.4, 0.04, dark);
  return group;
}

function buildDiningTable() {
  const group = new THREE.Group();
  const wood = material('#a97445');
  const dark = material('#5c3d28');
  addBox(group, 1.45, 0.07, 0.82, 0, 0.72, 0, wood);
  for (const x of [-0.62, 0.62]) {
    for (const z of [-0.3, 0.3]) leg(group, x, z, 0.72, dark);
  }
  return group;
}

function buildDiningChair() {
  const group = new THREE.Group();
  const wood = material('#c4a27a');
  const dark = material('#5c3d28');
  addBox(group, 0.42, 0.05, 0.42, 0, 0.44, 0, wood);
  addBox(group, 0.42, 0.46, 0.05, 0, 0.49, -0.18, dark);
  for (const x of [-0.16, 0.16]) {
    for (const z of [-0.16, 0.16]) leg(group, x, z, 0.44, dark);
  }
  return group;
}

function buildBed() {
  const group = new THREE.Group();
  const frame = material('#6d6258');
  const linen = material('#efe6d8');
  const pillow = material('#f7f3ea');
  addBox(group, 2.1, 0.28, 1.55, 0, 0, 0, frame);
  addBox(group, 1.96, 0.18, 1.4, 0, 0.28, 0.04, linen);
  addBox(group, 0.08, 0.55, 1.48, -1.01, 0.28, 0, frame);
  addBox(group, 0.42, 0.12, 0.62, -0.62, 0.46, -0.28, pillow);
  addBox(group, 0.42, 0.12, 0.62, -0.62, 0.46, 0.28, pillow);
  return group;
}

function buildDesk() {
  const group = new THREE.Group();
  const top = material('#d8d2c6');
  const legMat = material('#2c2c2c');
  addBox(group, 1.28, 0.05, 0.62, 0, 0.72, 0, top);
  addBox(group, 0.04, 0.72, 0.56, -0.6, 0, 0, legMat);
  addBox(group, 0.04, 0.72, 0.56, 0.6, 0, 0, legMat);
  return group;
}

function buildOfficeChair() {
  const group = new THREE.Group();
  const shell = material('#4d5562');
  const metal = material('#c5c8ce', { metalness: 0.55, roughness: 0.35 });
  addBox(group, 0.5, 0.08, 0.5, 0, 0.46, 0, shell);
  addBox(group, 0.46, 0.5, 0.06, 0, 0.54, -0.22, shell);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.28, 10), metal);
  pole.position.set(0, 0.32, 0);
  pole.castShadow = true;
  group.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16), metal);
  base.position.set(0, 0.16, 0);
  base.castShadow = true;
  group.add(base);
  return group;
}

function buildCabinet() {
  const group = new THREE.Group();
  const body = material('#3e4450');
  const face = material('#2a2e36');
  addBox(group, 0.92, 0.86, 0.42, 0, 0, 0, body);
  addBox(group, 0.4, 0.72, 0.02, -0.22, 0.07, 0.21, face);
  addBox(group, 0.4, 0.72, 0.02, 0.22, 0.07, 0.21, face);
  return group;
}

function buildTelevision() {
  const group = new THREE.Group();
  const wood = material('#6a543c');
  const bezel = material('#1a1a1a');
  const screen = material('#8fb8d8', { emissive: '#6aa4c8', emissiveIntensity: 0.35, roughness: 0.25 });
  addBox(group, 1.35, 0.42, 0.4, 0, 0, 0, wood);
  addBox(group, 1.22, 0.7, 0.05, 0, 0.5, 0, bezel);
  addBox(group, 1.1, 0.58, 0.02, 0, 0.56, 0.03, screen);
  return group;
}

function buildRug() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.45),
    material('#8f3d4a', { roughness: 0.95, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function buildPlant() {
  const group = new THREE.Group();
  const potMat = material('#c4553a');
  const leaf = material('#2f7a45');
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 12), potMat);
  pot.position.y = 0.11;
  pot.castShadow = true;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), leaf);
  crown.position.y = 0.46;
  crown.castShadow = true;
  group.add(pot, crown);
  return group;
}

function buildFridge() {
  const group = new THREE.Group();
  const body = material('#e7e4de', { roughness: 0.35, metalness: 0.18 });
  const seam = material('#b9b6b0', { roughness: 0.4, metalness: 0.2 });
  addBox(group, 0.7, 1.7, 0.68, 0, 0, 0, body);
  addBox(group, 0.62, 0.02, 0.02, 0, 1.05, 0.34, seam);
  return group;
}

const BUILTINS = [
  ['builtin:sofa', 'Corner sofa', buildSofa],
  ['builtin:armchair', 'Armchair', buildArmchair],
  ['builtin:dining-table', 'Dining table', buildDiningTable],
  ['builtin:dining-chair', 'Dining chair', buildDiningChair],
  ['builtin:bed', 'Bed', buildBed],
  ['builtin:desk', 'Desk', buildDesk],
  ['builtin:office-chair', 'Office chair', buildOfficeChair],
  ['builtin:cabinet', 'Cabinet', buildCabinet],
  ['builtin:television', 'Television', buildTelevision],
  ['builtin:rug', 'Rug', buildRug],
  ['builtin:plant', 'Plant', buildPlant],
  ['builtin:fridge', 'Fridge', buildFridge],
];

for (const [asset, name, create] of BUILTINS) {
  catalog.set(asset, { asset, name, kind: 'stand-in', create });
}

function getLoader() {
  if (!loader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
  }
  return loader;
}

function seatOnFloor(root) {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
}

async function instantiateGlb(asset, transform) {
  const cacheKey = transform ? `${asset}\n${JSON.stringify(transform)}` : asset;
  let template = templates.get(cacheKey);
  if (!template) {
    const gltf = await getLoader().loadAsync(`/${asset}`);
    template = gltf.scene;
    template.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
    });
    if (transform) {
      template.rotation.set(transform.rotation[0], transform.rotation[1], transform.rotation[2]);
      template.scale.set(transform.scale[0], transform.scale[1], transform.scale[2]);
    }
    // Position from a vault transform is not applied. seatOnFloor puts the
    // bounding-box bottom on y = 0 and centers X/Z, which is how /furnish
    // sits every GLB before the placement pass drops the group on the floor.
    // This table's cabinet bottom is 0.38 m below the file origin; seating
    // lifts it. Adding that offset in the catalog would float the top.
    seatOnFloor(template);
    templates.set(cacheKey, template);
  }
  return template.clone(true);
}

export function furnitureName(asset) {
  return catalog.get(asset)?.name || asset.split('/').pop();
}

export async function loadFurnitureCatalog() {
  const covered = new Set();
  let vault = [];
  try {
    const response = await fetch('/assets/furniture/vault.json');
    if (response.ok) vault = vaultItems(await response.json());
  } catch (error) {
    console.warn('Furniture vault unavailable', error);
  }
  for (const item of vault) {
    const problem = vaultEntryError(item);
    if (problem) {
      console.warn('Skipping vault furniture', item?.id || item, problem);
      continue;
    }
    const mesh = vaultMeshPath(item.mesh.glb_path);
    covered.add(mesh);
    // material_id is stored on the entry and not applied. A vault_glb keeps
    // the materials embedded in the file. There is no material library.
    catalog.set(item.id, {
      asset: item.id,
      name: item.name,
      kind: 'glb',
      tags: item.tags,
      materialId: item.material_id,
      create: () => instantiateGlb(mesh, item.transform),
    });
  }

  let files = [];
  try {
    const response = await fetch('/assets/furniture/manifest.json');
    if (response.ok) files = await response.json();
  } catch (error) {
    console.warn('Furniture manifest unavailable', error);
  }
  if (!Array.isArray(files)) files = [];
  for (const file of files) {
    if (!file?.asset || covered.has(file.asset)) continue;
    catalog.set(file.asset, {
      asset: file.asset,
      name: file.name || file.asset.split('/').pop(),
      kind: 'glb',
      create: () => instantiateGlb(file.asset),
    });
  }
  return [...catalog.values()];
}

export async function createProp(asset, { near = true } = {}) {
  const entry = catalog.get(asset);
  if (!entry) throw new Error(`Unknown furniture asset ${asset}`);
  const group = await entry.create();
  group.name = 'placed-prop';
  group.userData.asset = asset;
  group.rotation.order = 'XYZ';
  if (near) markNear(group, 'placed-item');
  return group;
}
