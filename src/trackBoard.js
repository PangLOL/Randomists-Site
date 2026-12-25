import * as THREE from 'three';
import { BOARD_SIZE, formatLapTime } from '../shared/leaderboard.js';
import { placeLabel } from './positionMarker.js';

// Approved 24 Dec 2026 placement, read from Pang's top-down maps.
// The board stands on the grass by the ponds, parallel to the nearby
// stretch, face toward that track and the pit. Map axes matched world x/z.
export const TRACK_BOARD = {
  x: 204.8,
  z: 254.5,
  // Long axis, degrees from world +X toward world +Z, from the approved drawing.
  axisDeg: 14.7,
  width: 7.4,
  height: 3.5,
  bottom: 1.15,
};

function paintBoard(canvas, entries) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#141414';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(0, 0, w, 78);
  ctx.fillStyle = '#141414';
  ctx.font = '700 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LAP RECORDS', w / 2, 40);

  const top = 96;
  const rowH = (h - top - 16) / BOARD_SIZE;
  ctx.textBaseline = 'middle';
  for (let place = 1; place <= BOARD_SIZE; place += 1) {
    const entry = entries[place - 1];
    const y = top + (place - 0.5) * rowH;
    ctx.fillStyle = place % 2 === 0 ? '#1e1e1e' : '#191919';
    ctx.fillRect(16, y - rowH / 2 + 2, w - 32, rowH - 4);
    ctx.fillStyle = place <= 3 ? '#f5c518' : '#f4efe6';
    ctx.font = '700 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(placeLabel(place), 36, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px sans-serif';
    ctx.fillText(entry ? entry.name : '—', 150, y);
    ctx.textAlign = 'right';
    ctx.font = '700 32px sans-serif';
    ctx.fillText(entry ? formatLapTime(entry.timeMs) : '', w - 48, y);
  }
}

export function createTrackBoard(scene, solids) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  paintBoard(canvas, []);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  const root = new THREE.Group();
  root.name = 'track-leaderboard';
  root.position.set(TRACK_BOARD.x, 0, TRACK_BOARD.z);

  // Local +X follows the approved long axis. Local +Z is the readable face,
  // turned toward the nearby track and the pit.
  const axis = (TRACK_BOARD.axisDeg * Math.PI) / 180;
  // Face looks toward the pit side of the nearby track.
  const faceYaw = Math.atan2(Math.sin(axis), -Math.cos(axis));
  root.rotation.y = faceYaw;

  const postMat = new THREE.MeshStandardMaterial({ color: '#3a332c', roughness: 0.78 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.55, metalness: 0.15 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.7 });

  const postH = TRACK_BOARD.bottom + TRACK_BOARD.height;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, postH, 0.18), postMat);
    post.position.set(side * (TRACK_BOARD.width / 2 - 0.2), postH / 2, -0.08);
    post.castShadow = true;
    root.add(post);
  }

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(TRACK_BOARD.width + 0.16, TRACK_BOARD.height + 0.16, 0.12),
    frameMat,
  );
  frame.position.set(0, TRACK_BOARD.bottom + TRACK_BOARD.height / 2, 0);
  frame.castShadow = true;
  root.add(frame);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_BOARD.width, TRACK_BOARD.height),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  face.position.set(0, TRACK_BOARD.bottom + TRACK_BOARD.height / 2, 0.07);
  face.name = 'track-leaderboard-face';
  root.add(face);

  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_BOARD.width, TRACK_BOARD.height),
    backMat,
  );
  back.position.set(0, TRACK_BOARD.bottom + TRACK_BOARD.height / 2, -0.07);
  back.rotation.y = Math.PI;
  root.add(back);

  scene.add(root);

  const halfW = TRACK_BOARD.width / 2 + 0.2;
  const halfD = 0.35;
  const c = Math.cos(faceYaw);
  const s = Math.sin(faceYaw);
  // Axis-aligned bounds around the rotated board, enough to keep walkers off it.
  const extentX = Math.abs(c) * halfD + Math.abs(s) * halfW;
  const extentZ = Math.abs(s) * halfD + Math.abs(c) * halfW;
  solids.push({
    minX: TRACK_BOARD.x - extentX,
    maxX: TRACK_BOARD.x + extentX,
    minZ: TRACK_BOARD.z - extentZ,
    maxZ: TRACK_BOARD.z + extentZ,
    tall: true,
    top: postH,
  });

  return {
    root,
    face,
    setEntries(entries) {
      paintBoard(canvas, entries || []);
      texture.needsUpdate = true;
    },
  };
}
