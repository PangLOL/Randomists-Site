import * as THREE from 'three';

// On foot, structure in a band around the avatar stays solid. Outside that
// band — toward the top and bottom of the frame, and anything closer to
// the lens than the clear margin — walls, ceilings, and roofs fade out in
// the fragment shader. The screen edge of the band is horizontal, so a
// foreground wall is cut in a straight line instead of popping as a mesh.
// The clear margin is a fixed world distance, so the band's screen height
// shrinks as the boom gets longer and the space around the figure stays
// about the same size. Floors, furniture, the avatar, and the car are not
// registered.

const CLEAR_MARGIN = 1.65;
const BAND_MIN = 0.18;
const BAND_MAX = 0.78;
const BAND_SOFT = 0.12;
const DEPTH_SOFT = 0.7;

const uOccOn = { value: 0 };
const uOccCam = { value: new THREE.Vector3() };
const uOccForward = { value: new THREE.Vector3() };
const uOccDepth = { value: 4 };
const uOccDepthSoft = { value: DEPTH_SOFT };
const uOccBand = { value: 0.45 };
const uOccBandSoft = { value: BAND_SOFT };

const _focus = new THREE.Vector3();
const _forward = new THREE.Vector3();
const patched = new Set();

const FADE_CHUNK = /* glsl */ `
if (uOccOn > 0.5) {
  float occNdcY = vOccClip.y / max(abs(vOccClip.w), 0.0001);
  float occBandFade = smoothstep(uOccBand, uOccBand + uOccBandSoft, abs(occNdcY));
  float occAlong = dot(vOccWorld - uOccCam, uOccForward);
  float occDepthFade = 1.0 - smoothstep(uOccDepth - uOccDepthSoft, uOccDepth, occAlong);
  float occFade = max(occBandFade, occDepthFade);
  if (occFade > 0.985) discard;
  diffuseColor.a *= 1.0 - occFade;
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
    return `${previousKey ? previousKey() : ''}|occ-band`;
  };
  material.onBeforeCompile = (shader, renderer) => {
    if (previous) previous.call(material, shader, renderer);
    shader.uniforms.uOccOn = uOccOn;
    shader.uniforms.uOccCam = uOccCam;
    shader.uniforms.uOccForward = uOccForward;
    shader.uniforms.uOccDepth = uOccDepth;
    shader.uniforms.uOccDepthSoft = uOccDepthSoft;
    shader.uniforms.uOccBand = uOccBand;
    shader.uniforms.uOccBandSoft = uOccBandSoft;
    shader.vertexShader = `varying vec4 vOccClip;\nvarying vec3 vOccWorld;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 occWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        occWorld = instanceMatrix * occWorld;
      #endif
      vOccWorld = (modelMatrix * occWorld).xyz;
      vOccClip = gl_Position;`,
    );
    shader.fragmentShader = `varying vec4 vOccClip;\nvarying vec3 vOccWorld;\nuniform float uOccOn;\nuniform vec3 uOccCam;\nuniform vec3 uOccForward;\nuniform float uOccDepth;\nuniform float uOccDepthSoft;\nuniform float uOccBand;\nuniform float uOccBandSoft;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `${FADE_CHUNK}\n#include <opaque_fragment>`,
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

// Clear margin stays a world distance. Screen half-height of that margin
// at the current boom is the band; outside it, structure fades.
function bandFor(dist, fovDeg) {
  const halfFov = THREE.MathUtils.degToRad(fovDeg) * 0.5;
  const ndc = (CLEAR_MARGIN / Math.max(dist, 0.4)) / Math.tan(halfFov);
  return THREE.MathUtils.clamp(ndc, BAND_MIN, BAND_MAX);
}

export function updateOcclusion(camera, avatar, enabled) {
  if (!enabled) {
    uOccOn.value = 0;
    return 0;
  }
  _focus.copy(avatar.position);
  _focus.y += 1.35;
  camera.getWorldDirection(_forward);
  const dist = Math.max(camera.position.distanceTo(_focus), 0.4);
  uOccOn.value = 1;
  uOccCam.value.copy(camera.position);
  uOccForward.value.copy(_forward);
  uOccDepth.value = Math.max(0.35, dist - CLEAR_MARGIN);
  uOccBand.value = bandFor(dist, camera.fov);
  return uOccBand.value;
}
