import * as THREE from 'three';
import { createProp } from './furniture.js';

// Product shots for the furnish palette. Each piece is built with createProp
// and drawn in a private scene. Nothing here is added to the lounge scene,
// and nothing here arms or places a prop.

const SIZE = 256;
const CLEAR = 0xd5dce8;
const VIEW = new THREE.Vector3(0.82, 0.94, 1.08).normalize();

let studio = null;
let chain = Promise.resolve();
let idleToken = 0;
let reported = false;

export function requestPaletteThumb(asset) {
  idleToken += 1;
  const token = idleToken;
  const job = chain
    .then(() => renderThumb(asset))
    .catch((error) => {
      if (!reported) {
        reported = true;
        console.warn('Furniture thumbnails unavailable', error);
      }
      return '';
    });
  chain = job.then(() => {
    if (token !== idleToken) return;
    disposeStudio();
  });
  return job;
}

async function renderThumb(asset) {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const current = getStudio();
  const prop = await createProp(asset, { near: false });
  current.scene.add(prop);
  try {
    const framed = frame(current.camera, prop);
    if (!framed) return '';
    placeShadow(current.shadow, framed);
    current.renderer.render(current.scene, current.camera);
    return current.renderer.domElement.toDataURL('image/png');
  } finally {
    releaseProp(prop, asset);
  }
}

function getStudio() {
  if (studio) return studio;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power',
  });
  if (!renderer.getContext()) {
    renderer.dispose();
    throw new Error('Thumbnail WebGL unavailable');
  }
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(CLEAR, 1);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0xc9b89a, 0.85));
  const key = new THREE.DirectionalLight(0xfff4e0, 1.35);
  key.position.set(3.4, 6.2, 4.1);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xd5e8f2, 0.38);
  fill.position.set(-4.2, 2.4, -2.2);
  scene.add(fill);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.visible = false;
  scene.add(shadow);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  studio = { renderer, scene, camera, shadow };
  return studio;
}

function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, 'rgba(40, 48, 64, 0.38)');
  fade.addColorStop(1, 'rgba(40, 48, 64, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function frame(camera, object) {
  object.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim < 1e-4) return null;
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const dist = ((maxDim / 2) / Math.tan(fov / 2)) * 1.62;
  camera.position.copy(center).addScaledVector(VIEW, dist);
  camera.near = Math.max(0.01, dist * 0.02);
  camera.far = dist + maxDim * 6;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  return { box, center, size };
}

function placeShadow(shadow, framed) {
  const { box, center, size } = framed;
  shadow.scale.set(Math.max(size.x, 0.18) * 1.08, Math.max(size.z, 0.18) * 1.08, 1);
  shadow.position.set(center.x, box.min.y - 0.012, center.z);
  shadow.visible = true;
}

function releaseProp(prop, asset) {
  prop.removeFromParent();
  if (studio) studio.shadow.visible = false;
  if (!String(asset).startsWith('builtin:')) return;
  prop.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) material?.dispose();
  });
}

function disposeStudio() {
  if (!studio) return;
  const current = studio;
  studio = null;
  current.shadow.geometry.dispose();
  current.shadow.material.map?.dispose();
  current.shadow.material.dispose();
  current.renderer.dispose();
}
