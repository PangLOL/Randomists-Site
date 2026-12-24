import * as THREE from 'three';

// On foot, a wall, ceiling, roof, door, frame, glass pane, or drape fades
// when its face actually separates the lens from the figure. The whole face
// goes. Wall-mounted decor uses that same test, so it leaves with the wall.
// Ground items stay put until a fragment is close to the lens. Floors, the
// avatar, and the car are not registered.

// The test point stays this far on the camera side of the crown. A wall the
// figure is bumping — even if the origin has just reached it — is still in
// front of that point, so it stays solid. A wall between the lens and the
// body is past the point and fades.
const BODY_CLEAR = 0.26;
// The whole face eases out over this many metres as the test point reaches it.
const APPROACH = 0.18;
// Ground items stay visible until the lens is almost on them.
const NEAR_GONE = 0.4;
const NEAR_SOLID = 0.9;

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
const uOccWait = { value: 0 };
const uOccWaitOrigin = { value: new THREE.Vector3() };
const uOccAvatar = { value: new THREE.Vector3() };

const _back = new THREE.Vector3();
const patched = new Map();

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
  if (uOccKind > 0.5) {
    occFade = 1.0 - smoothstep(${NEAR_GONE.toFixed(2)}, ${NEAR_SOLID.toFixed(2)}, distance(vOccWorld, uOccCam));
  }
  if (uOccWait > 0.5) {
    occFade = max(occFade, waitWallFade());
    occFade = max(occFade, 1.0 - smoothstep(0.35, 1.05, distance(vOccWorld, uOccCam)));
  }
  if (occFade > 0.97) discard;
  gl_FragColor.a *= 1.0 - occFade;
}
`;

const WAIT_FN = /* glsl */ `
float waitWallFade() {
  vec2 frag = vOccWorld.xz - uOccWaitOrigin.xz;
  vec2 avatar = uOccAvatar.xz - uOccWaitOrigin.xz;
  vec2 cam = uOccCam.xz - uOccWaitOrigin.xz;
  float fragToX = 3.69 - abs(frag.x);
  float fragToZ = 3.69 - abs(frag.y);
  float avatarAlong;
  float camAlong;
  if (fragToX < fragToZ) {
    float side = frag.x >= 0.0 ? 1.0 : -1.0;
    avatarAlong = avatar.x * side;
    camAlong = cam.x * side;
  } else {
    float side = frag.y >= 0.0 ? 1.0 : -1.0;
    avatarAlong = avatar.y * side;
    camAlong = cam.y * side;
  }
  float avatarFade = 1.0 - smoothstep(0.85, 1.75, 3.60 - avatarAlong);
  float camFade = 1.0 - smoothstep(0.45, 1.35, 3.60 - camAlong);
  return max(avatarFade, camFade);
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

function patchMaterial(material, kind) {
  if (!material.transparent) {
    material.transparent = true;
    material.depthWrite = true;
  }
  material.userData.occKind = kind;
  const uKind = { value: kind === 'near' ? 1 : 0 };
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${previousKey ? previousKey() : ''}|occ-plane-wait`;
  };
  material.onBeforeCompile = (shader, renderer) => {
    if (previous) previous.call(material, shader, renderer);
    shader.uniforms.uOccOn = uOccOn;
    shader.uniforms.uOccCam = uOccCam;
    shader.uniforms.uOccBack = uOccBack;
    shader.uniforms.uOccHouse = uOccHouse;
    shader.uniforms.uOccGarage = uOccGarage;
    shader.uniforms.uOccWait = uOccWait;
    shader.uniforms.uOccWaitOrigin = uOccWaitOrigin;
    shader.uniforms.uOccAvatar = uOccAvatar;
    shader.uniforms.uOccKind = uKind;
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
    shader.fragmentShader = `varying vec3 vOccWorld;\nvarying vec3 vOccN;\nuniform float uOccOn;\nuniform float uOccKind;\nuniform float uOccWait;\nuniform vec3 uOccCam;\nuniform vec3 uOccBack;\nuniform vec3 uOccHouse;\nuniform vec3 uOccGarage;\nuniform vec3 uOccWaitOrigin;\nuniform vec3 uOccAvatar;\n${SLAB_FN}\n${WAIT_FN}\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>\n${FADE_CHUNK}`,
    );
  };
  material.needsUpdate = true;
}

function materialFor(material, kind) {
  if (!material) return material;
  const existing = patched.get(material);
  if (existing === kind) return material;
  if (existing != null) {
    const clone = material.clone();
    patched.set(clone, kind);
    patchMaterial(clone, kind);
    return clone;
  }
  patched.set(material, kind);
  patchMaterial(material, kind);
  return material;
}

function tagMeshes(root, kind, label) {
  if (!root) return root;
  root.traverse((node) => {
    if (!node.isMesh || node.userData.occlude) return;
    node.userData.occlude = kind === 'near' ? 'near' : 'structure';
    if (!node.name) node.name = label;
    if (Array.isArray(node.material)) {
      node.material = node.material.map((material) => materialFor(material, kind));
    } else {
      node.material = materialFor(node.material, kind);
    }
  });
  return root;
}

export function markStructure(root, label = 'occluder') {
  return tagMeshes(root, 'structure', label);
}

// Ground and floor items. They stay solid behind the figure and only
// dissolve when a fragment is close enough to sit on the lens.
export function markNear(root, label = 'item') {
  return tagMeshes(root, 'near', label);
}

export function updateOcclusion(camera, focus, enabled, wait = null) {
  if (!enabled) {
    uOccOn.value = 0;
    uOccWait.value = 0;
    return 0;
  }
  _back.copy(focus).sub(camera.position);
  const dist = Math.max(_back.length(), 0.4);
  const reach = Math.max(0.35, dist - BODY_CLEAR);
  _back.multiplyScalar(reach / dist).add(camera.position);
  uOccOn.value = 1;
  uOccCam.value.copy(camera.position);
  uOccBack.value.copy(_back);
  if (wait) {
    uOccWait.value = 1;
    uOccWaitOrigin.value.set(wait.origin.x, 0, wait.origin.z);
    uOccAvatar.value.copy(wait.avatar);
  } else {
    uOccWait.value = 0;
  }
  return 1;
}
