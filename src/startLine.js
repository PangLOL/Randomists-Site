import * as THREE from 'three';

// Pang marked the start/finish on the main pit straight at about world
// x 167.5. The painted line is vertical in the top-down, across that
// asphalt only: not the pit lane, and not the grass strip.
export const START_LINE = {
  x: 167.5,
  z0: 182.85,
  z1: 191.5,
  y: 0.066,
  width: 0.72,
};

export function startLineCenter() {
  return {
    x: START_LINE.x,
    z: (START_LINE.z0 + START_LINE.z1) / 2,
  };
}

function checkerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cols = 2;
  const rows = 16;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f4f1ea' : '#161616';
      ctx.fillRect(col * cellW, row * cellH, cellW, cellH);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.anisotropy = 4;
  return texture;
}

export function createStartLine() {
  const length = START_LINE.z1 - START_LINE.z0;
  const geometry = new THREE.PlaneGeometry(START_LINE.width, length);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({
    map: checkerTexture(),
    roughness: 0.72,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'start-finish-line';
  mesh.position.set(START_LINE.x, START_LINE.y, (START_LINE.z0 + START_LINE.z1) / 2);
  mesh.receiveShadow = true;
  mesh.userData.startLine = { ...START_LINE };
  return mesh;
}
