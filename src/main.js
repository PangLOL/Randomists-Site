import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============================================================
// BRAND COLORS AND LOGO ASSETS — edit these.
// ------------------------------------------------------------
// All brand colors and logo file paths live in this one block
// so you can change them without hunting through the file.
//
// Logo files are in public/assets/. Paths start with /assets/
// because Vite serves that folder at the site root.
//
//   markDark   — colorful punctuation-and-figure mark on black
//   markLight  — the same mark on white
//   markClay   — 3D clay version on a blue-to-purple gradient
//   wordmark   — black serif "RANDOMiSTS" (lowercase i)
//
// The Dreamcast VMU menu photo in public/assets/reference/ is
// an aesthetic reference only. Do not use it as the site logo.
// ============================================================
const BRAND = {
  hashMagenta: '#D946EF',
  atCyan: '#00B4E6',
  bangGreen: '#3DDC84',
  questionPink: '#F43F8C',
  figureGold: '#F5C518',
  wordmarkBlack: '#111111',
  clayTop: '#6B8CFF',
  clayBottom: '#5B4DC7',

  // Sky colors inspired by the Sega Dreamcast VMU / BIOS menu:
  // soft but saturated sky blue, with a hint of lavender at the horizon.
  skyTop: '#9DE0FF',
  skyMid: '#6BB8F5',
  skyHorizon: '#8A9EF0',
  skyBottom: '#7B7AE0',

  logos: {
    markDark: '/assets/logo-mark-dark.jpg',
    markLight: '/assets/logo-mark-light.jpg',
    markClay: '/assets/logo-mark-clay.jpg',
    wordmark: '/assets/wordmark.jpg',
  },
};

// Apply the logo paths from the BRAND block to the HUD images.
const hudMark = document.querySelector('.hud-mark');
const hudWordmark = document.querySelector('.hud-wordmark');
if (hudMark) hudMark.src = BRAND.logos.markDark;
if (hudWordmark) hudWordmark.src = BRAND.logos.wordmark;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = makeSkyTexture();
scene.fog = new THREE.Fog(new THREE.Color(BRAND.skyHorizon), 18, 55);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  120,
);
camera.position.set(6.5, 3.2, 7.5);

// Soft daylight: a cool sky, a slightly warm ground bounce, and one sun.
const hemi = new THREE.HemisphereLight(BRAND.skyTop, '#c9b07a', 0.7);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#fff4e0', 1.35);
sun.position.set(8, 12, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 40;
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
sun.shadow.bias = -0.0004;
scene.add(sun);

const fill = new THREE.DirectionalLight(BRAND.atCyan, 0.25);
fill.position.set(-6, 4, -4);
scene.add(fill);

// Ground plane (large circle so the edges fade into the sky fog).
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(28, 64),
  new THREE.MeshStandardMaterial({
    color: '#d8e4f6',
    roughness: 0.85,
    metalness: 0.05,
  }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// A slightly darker pad under the car, like a small showroom platter.
const pad = new THREE.Mesh(
  new THREE.CircleGeometry(4.2, 48),
  new THREE.MeshStandardMaterial({
    color: '#c5d0ea',
    roughness: 0.7,
    metalness: 0.08,
  }),
);
pad.rotation.x = -Math.PI / 2;
pad.position.y = 0.01;
pad.receiveShadow = true;
scene.add(pad);

// Placeholder GT coupe built from simple boxes and cylinders.
// Swap this whole group later for a real 3D model if you like.
const car = createPlaceholderCoupe();
scene.add(car);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(car.position).add(new THREE.Vector3(0, 0.7, 0));
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 4;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.update();

// Subtle bloom so highlights glow a little without washing out the colors.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.18, // strength — keep this low
  0.35, // radius
  0.85, // threshold — only the brightest bits bloom
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

function createPlaceholderCoupe() {
  const group = new THREE.Group();
  group.name = 'placeholderCoupe';
  group.position.y = 0;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    metalness: 0.5,
    roughness: 0.32,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: BRAND.wordmarkBlack,
    metalness: 0.6,
    roughness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#16324a',
    metalness: 0.85,
    roughness: 0.12,
    transparent: true,
    opacity: 0.82,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#1a1a1a',
    metalness: 0.1,
    roughness: 0.9,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#e8e4dc',
    metalness: 0.85,
    roughness: 0.25,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: '#f5fbff',
    emissive: BRAND.atCyan,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: BRAND.questionPink,
    emissive: BRAND.questionPink,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });

  function addMesh(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  // Main body (long, low, wide).
  addMesh(new THREE.BoxGeometry(4.1, 0.55, 1.85), bodyMat, 0, 0.58, 0);

  // Nose / front bumper, slightly lower and narrower.
  addMesh(new THREE.BoxGeometry(0.7, 0.38, 1.65), bodyMat, 2.2, 0.5, 0);

  // Rear haunches.
  addMesh(new THREE.BoxGeometry(0.55, 0.42, 1.75), bodyMat, -2.1, 0.55, 0);

  // Cabin / greenhouse, set back like a GT coupe.
  addMesh(new THREE.BoxGeometry(1.55, 0.52, 1.5), glassMat, -0.28, 1.08, 0);

  // Roof sliver so the cabin does not look like a single glass box.
  addMesh(new THREE.BoxGeometry(1.2, 0.08, 1.35), trimMat, -0.35, 1.36, 0);

  // Simple rear spoiler.
  addMesh(new THREE.BoxGeometry(0.12, 0.08, 1.35), trimMat, -2.28, 0.95, 0);
  addMesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), trimMat, -2.22, 0.8, 0.5);
  addMesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), trimMat, -2.22, 0.8, -0.5);

  // Headlights and taillights (brand cyan / pink).
  addMesh(new THREE.BoxGeometry(0.08, 0.14, 0.38), lightMat, 2.54, 0.56, 0.55);
  addMesh(new THREE.BoxGeometry(0.08, 0.14, 0.38), lightMat, 2.54, 0.56, -0.55);
  addMesh(new THREE.BoxGeometry(0.08, 0.14, 0.36), tailMat, -2.38, 0.58, 0.58);
  addMesh(new THREE.BoxGeometry(0.08, 0.14, 0.36), tailMat, -2.38, 0.58, -0.58);

  // Four wheels: a rubber cylinder with a smaller rim inside.
  const wheelPositions = [
    [1.35, 0.34, 0.95],
    [1.35, 0.34, -0.95],
    [-1.35, 0.34, 0.95],
    [-1.35, 0.34, -0.95],
  ];
  const tire = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 24);
  const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 20);
  for (const [x, y, z] of wheelPositions) {
    const wheel = new THREE.Group();
    const tireMesh = new THREE.Mesh(tire, rubberMat);
    const rimMesh = new THREE.Mesh(rim, rimMat);
    // Cylinders start upright (along Y). Rotate so the axle runs sideways.
    tireMesh.rotation.x = Math.PI / 2;
    rimMesh.rotation.x = Math.PI / 2;
    tireMesh.castShadow = true;
    rimMesh.castShadow = true;
    wheel.add(tireMesh, rimMesh);
    wheel.position.set(x, y, z);
    group.add(wheel);
  }

  return group;
}

// Screen-space sky gradient (Dreamcast BIOS-style painted backdrop).
function makeSkyTexture() {
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 8;
  skyCanvas.height = 256;
  const ctx = skyCanvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, BRAND.skyTop);
  gradient.addColorStop(0.45, BRAND.skyMid);
  gradient.addColorStop(0.78, BRAND.skyHorizon);
  gradient.addColorStop(1, BRAND.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(skyCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  composer.setSize(width, height);
}

window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  composer.render();
}

animate();
