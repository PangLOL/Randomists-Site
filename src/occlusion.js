import * as THREE from 'three';

// On foot, a wall, ceiling, roof, door, frame, glass pane, or drape fades
// when its face actually separates the lens from the figure. The whole face
// goes, so a ceiling cannot leave a solid strip and then a hole. A screen
// band used to do exactly that: it kept one horizontal slice and discarded
// the rest of the same slab. Floors, furniture, the avatar, and the car are
// not registered.

// How far past the crown the test point sits, so a wall through the body
// still counts as crossed. Short enough that the next wall in a small room
// stays solid.
const PAST_FIGURE = 0.32;
// The whole face eases out over this many metres as the test point reaches it.
const APPROACH = 0.18;

// House ceiling sheet, then the roof skin above it (including the vertical lip).
const HOUSE_SLAB_Y = 2.73;
const HOUSE_SLAB_LO = 2.71;
const HOUSE_SLAB_HI = 2.94;
// Garage roof box is centred at 4.85 with 0.16 of thickness.
const GARAGE_SLAB_Y = 4.85;
const GARAGE_SLAB_LO = 4.74;
const GARAGE_SLAB_HI = 4.96;

const uOccOn = { value: 0 };
const uOccCam = { value: new THREE.Vector3() };
const uOccBack = { value: new THREE.Vector3() };
const uOccHouse = { value: new THREE.Vector3(HOUSE_SLAB_Y, HOUSE_SLAB_LO, HOUSE_SLAB_HI) };
const uOccGarage = { value: new THREE.Vector3(GARAGE_SLAB_Y, GARAGE_SLAB_LO, GARAGE_SLAB_HI) };

const _back = new THREE.Vector3();
const patched = new Set();

const FADE_CHUNK = /* glsl */ `
if (uOccOn > 0.5) {
  float occFade = 0.0;
  vec3 occN = normalize(vOccN);
  float occDc = dot(uOccCam - vOccWorld, occN);
  float occDb = dot(uOccBack - vOccWorld, occN);
  if (occDc < 0.0) {
    occDc = -occDc;
    occDb = -occDb;
  }
  occFade = 1.0 - smoothstep(-0.04, ${APPROACH.toFixed(2)}, occDb);
  occFade = max(occFade, occSlab(uOccHouse));
  occFade = max(occFade, occSlab(uOccGarage));
  if (occFade > 0.97) discard;
  gl_FragColor.a *= 1.0 - occFade;
}
`;

const SLAB_FN = /* glsl */ `
float occSlab(vec3 slab) {
  float hi = max(uOccCam.y, uOccBack.y) - slab.x;
  float lo = min(uOccCam.y, uOccBack.y) - slab.x;
  float lowSide = 1.0 - smoothstep(-0.03, 0.16, lo);
  float highSide = smoothstep(-0.10, 0.04, hi);
  float band = smoothstep(slab.y, slab.y + 0.02, vOccWorld.y)
    * (1.0 - smoothstep(slab.z, slab.z + 0.04, vOccWorld.y));
  return lowSide * highSide * band;
}
`;

function patchMaterial(material) {
  if (!material || patched.has(material)) return;
  patched.add(material);
  if (!material.transparent) {
    material.transparent = true;
    material.depthWrite = true;
  }
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${previousKey ? previousKey() : ''}|occ-plane`;
  };
  material.onBeforeCompile = (shader, renderer) => {
    if (previous) previous.call(material, shader, renderer);
    shader.uniforms.uOccOn = uOccOn;
    shader.uniforms.uOccCam = uOccCam;
    shader.uniforms.uOccBack = uOccBack;
    shader.uniforms.uOccHouse = uOccHouse;
    shader.uniforms.uOccGarage = uOccGarage;
    shader.vertexShader = `varying vec3 vOccWorld;\nvarying vec3 vOccN;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 occWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        occWorld = instanceMatrix * occWorld;
      #endif
      vOccWorld = (modelMatrix * occWorld).xyz;
      vOccN = normalize(mat3(modelMatrix) * normal);`,
    );
    shader.fragmentShader = `varying vec3 vOccWorld;\nvarying vec3 vOccN;\nuniform float uOccOn;\nuniform vec3 uOccCam;\nuniform vec3 uOccBack;\nuniform vec3 uOccHouse;\nuniform vec3 uOccGarage;\n${SLAB_FN}\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>\n${FADE_CHUNK}`,
    );
  };
  material.needsUpdate = true;
}

export function markStructure(root, label = 'occluder') {
  if (!root) return root;
  root.traverse((node) => {
    if (!node.isMesh || node.userData.occlude) return;
    node.userData.occlude = 'structure';
    if (!node.name) node.name = label;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) patchMaterial(material);
  });
  return root;
}

export function updateOcclusion(camera, focus, enabled) {
  if (!enabled) {
    uOccOn.value = 0;
    return 0;
  }
  _back.copy(focus).sub(camera.position);
  const dist = Math.max(_back.length(), 0.4);
  _back.multiplyScalar((dist + PAST_FIGURE) / dist).add(camera.position);
  uOccOn.value = 1;
  uOccCam.value.copy(camera.position);
  uOccBack.value.copy(_back);
  return 1;
}
