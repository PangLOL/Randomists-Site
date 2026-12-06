import * as THREE from 'three';

// On foot, structure between the lens and the figure fades in the fragment
// shader. There is no solid pocket in front of the avatar: a wall or
// ceiling a few centimetres in front still dissolves, which is what a
// fixed world-space margin was leaving opaque. A second cut fades the top
// and bottom of the frame so the remaining edge stays horizontal, and that
// band's height follows the boom. Floors, furniture, the avatar, and the
// car are not registered.

const BAND_MIN = 0.22;
const BAND_MAX = 0.62;
const BAND_SOFT = 0.1;
// Structure is already fully gone this far in front of the look point.
const DEPTH_FULL = 0.04;

const uOccOn = { value: 0 };
const uOccCam = { value: new THREE.Vector3() };
const uOccForward = { value: new THREE.Vector3() };
const uOccDepth = { value: 4 };
const uOccDepthSoft = { value: 0.18 };
const uOccBand = { value: 0.45 };
const uOccBandSoft = { value: BAND_SOFT };

const _forward = new THREE.Vector3();
const patched = new Set();

const FADE_CHUNK = /* glsl */ `
if (uOccOn > 0.5) {
  float occNdcY = vOccClip.y / max(abs(vOccClip.w), 0.0001);
  float occBandFade = smoothstep(uOccBand, uOccBand + uOccBandSoft, abs(occNdcY));
  float occAlong = dot(vOccWorld - uOccCam, uOccForward);
  float occDepthFade = 1.0 - smoothstep(uOccDepth - uOccDepthSoft, uOccDepth, occAlong);
  float occFade = max(occBandFade, occDepthFade);
  if (occFade > 0.97) discard;
  gl_FragColor.a *= 1.0 - occFade;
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

// Screen half-height of a 1.1 m vertical slice at this boom. Zooming out
// narrows the solid band so the horizontal cut stays in the same kind of
// place around the figure.
function bandFor(dist, fovDeg) {
  const halfFov = THREE.MathUtils.degToRad(fovDeg) * 0.5;
  const ndc = (1.1 / Math.max(dist, 0.4)) / Math.tan(halfFov);
  return THREE.MathUtils.clamp(ndc, BAND_MIN, BAND_MAX);
}

export function updateOcclusion(camera, focus, enabled) {
  if (!enabled) {
    uOccOn.value = 0;
    return 0;
  }
  camera.getWorldDirection(_forward);
  const dist = Math.max(camera.position.distanceTo(focus), 0.4);
  uOccOn.value = 1;
  uOccCam.value.copy(camera.position);
  uOccForward.value.copy(_forward);
  // Fully gone until just in front of the look point. No solid pocket.
  uOccDepth.value = Math.max(0.2, dist - DEPTH_FULL);
  uOccBand.value = bandFor(dist, camera.fov);
  return uOccBand.value;
}
