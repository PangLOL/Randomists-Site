import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { markStructure } from './occlusion.js';

// The waiting room sits far from the map so the loading world stays out of view.
export const WAITING_ORIGIN = { x: -90, z: -90 };
const HALF = 3.45;
const ART_BG = '#3a3d44';
const ART_FG = '#f3f1ea';

const loader = new GLTFLoader();

function loadGlb(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

function solid(minX, maxX, minZ, maxZ) {
  return { minX, maxX, minZ, maxZ, active: true, tall: true };
}

function paperCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ART_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function introductionTexture() {
  const { canvas, ctx } = paperCanvas();
  ctx.fillStyle = ART_FG;
  ctx.textAlign = 'center';
  ctx.font = '700 68px Trebuchet MS, sans-serif';
  ctx.fillText('Introduction', 384, 168);
  ctx.font = '32px Trebuchet MS, sans-serif';
  ctx.fillText('A playable open-world portfolio', 384, 300);
  ctx.fillText('Walk the garage, the house,', 384, 360);
  ctx.fillText('and the circuit.', 384, 408);
  return canvasTexture(canvas);
}

function logoTexture() {
  const { canvas, ctx } = paperCanvas();
  const texture = canvasTexture(canvas);
  const logoImage = new Image();
  logoImage.onload = () => {
    const size = 320;
    const left = (canvas.width - size) / 2;
    const top = 78;
    const stamp = document.createElement('canvas');
    stamp.width = logoImage.width;
    stamp.height = logoImage.height;
    const stampCtx = stamp.getContext('2d');
    stampCtx.drawImage(logoImage, 0, 0);
    const pixels = stampCtx.getImageData(0, 0, stamp.width, stamp.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      if (pixels.data[i] < 22 && pixels.data[i + 1] < 22 && pixels.data[i + 2] < 22) pixels.data[i + 3] = 0;
    }
    stampCtx.putImageData(pixels, 0, 0);
    ctx.drawImage(stamp, left, top, size, size);
    ctx.fillStyle = ART_FG;
    ctx.textAlign = 'center';
    ctx.font = '700 60px Trebuchet MS, sans-serif';
    ctx.fillText('Randomists', 384, 500);
    texture.needsUpdate = true;
  };
  logoImage.src = '/assets/logo-mark-dark.jpg';
  return texture;
}

function howtoTexture() {
  const { canvas, ctx } = paperCanvas();
  const icons = [
    { label: 'Pad', draw: drawPad },
    { label: 'Look', draw: drawLook },
    { label: 'A', draw: (c, x, y) => drawButton(c, x, y, '#f43f8c', 'A') },
    { label: 'B', draw: (c, x, y) => drawButton(c, x, y, '#00b4e6', 'B') },
  ];
  icons.forEach((icon, index) => {
    const x = 54 + index * 176;
    icon.draw(ctx, x, 48);
    ctx.fillStyle = ART_FG;
    ctx.textAlign = 'center';
    ctx.font = '700 22px Trebuchet MS, sans-serif';
    ctx.fillText(icon.label, x + 70, 214);
  });
  ctx.fillStyle = ART_FG;
  ctx.textAlign = 'center';
  ctx.font = '30px Trebuchet MS, sans-serif';
  ctx.fillText('Drag the view to look.', 384, 300);
  ctx.fillText('Look changes your avatar.', 384, 352);
  ctx.fillText('The red button leaves only', 384, 430);
  ctx.fillText('after the light fills.', 384, 478);
  return canvasTexture(canvas);
}

function drawPad(ctx, x, y) {
  ctx.fillStyle = '#e8ecf6';
  ctx.fillRect(x + 48, y, 44, 140);
  ctx.fillRect(x, y + 48, 140, 44);
  ctx.fillStyle = '#8b7cff';
  ctx.beginPath();
  ctx.arc(x + 70, y + 70, 18, 0, Math.PI * 2);
  ctx.fill();
}

function drawLook(ctx, x, y) {
  ctx.fillStyle = '#8b74ff';
  ctx.beginPath();
  ctx.arc(x + 70, y + 70, 34, 0, Math.PI * 2);
  ctx.fill();
}

function drawButton(ctx, x, y, color, label) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 70, y + 70, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '700 36px Trebuchet MS, sans-serif';
  ctx.fillText(label, x + 70, y + 82);
}

function artPlane(texture, x) {
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(1.68, 1.28),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  art.position.set(x, 1.7, 3.52);
  art.rotation.y = Math.PI;
  return art;
}

function destinationSign() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 220;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2a2d34';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#f3f1ea';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  ctx.fillStyle = ART_FG;
  ctx.textAlign = 'center';
  ctx.font = '700 54px Trebuchet MS, sans-serif';
  ctx.fillText('Garage', 210, 128);
  ctx.fillText('Circuit', 558, 128);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 0.52),
    new THREE.MeshBasicMaterial({ map: canvasTexture(canvas) }),
  );
  sign.position.set(-3.52, 1.28, 0);
  sign.rotation.y = Math.PI / 2;
  return sign;
}

function markWaitingWalls(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    const name = node.name || '';
    if (name === 'floor' || name.startsWith('floor')) return;
    markStructure(node, name || 'waiting-wall');
  });
}

export function waitingSolids(origin = WAITING_ORIGIN) {
  const { x, z } = origin;
  return [
    solid(x - 3.9, x + 3.9, z + 3.55, z + 3.9),
    solid(x - 3.9, x + 3.9, z - 3.9, z - 3.55),
    solid(x + 3.55, x + 3.9, z - 3.9, z + 3.9),
    solid(x - 3.9, x - 3.55, z - 3.9, z + 3.9),
  ];
}

export function waitingCameraBlocked(x, z, origin = WAITING_ORIGIN) {
  // Stay inside the inner wall faces at ±3.60 so a shortened boom does not
  // park the lens inside the plaster.
  return Math.abs(x - origin.x) > HALF || Math.abs(z - origin.z) > HALF;
}

export function createWaitingRoom(scene) {
  const origin = WAITING_ORIGIN;
  const group = new THREE.Group();
  group.name = 'waiting-room';
  group.position.set(origin.x, 0, origin.z);
  scene.add(group);

  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.08, 0.06),
    new THREE.MeshStandardMaterial({
      color: '#39ff88',
      emissive: '#1dff6a',
      emissiveIntensity: 1.4,
      roughness: 0.3,
    }),
  );
  fill.position.set(-3.42, 1.7, 0);
  fill.rotation.y = Math.PI / 2;
  fill.scale.x = 0.001;
  group.add(fill);

  // Facing this wall looks toward +Z, so the viewer's left is local +X.
  const artXs = [2.14, 0, -2.14];
  const arts = [
    artPlane(introductionTexture(), artXs[0]),
    artPlane(logoTexture(), artXs[1]),
    artPlane(howtoTexture(), artXs[2]),
  ];
  for (const art of arts) {
    markStructure(art, 'waiting-art');
    group.add(art);
  }

  const lamp = new THREE.PointLight('#fff4e4', 8, 16, 1.4);
  lamp.position.set(0, 2.8, 0);
  group.add(lamp);
  group.add(new THREE.AmbientLight('#dfe7f2', 0.55));

  // The GLB shell arrives after the first frames. These walls hide the map
  // until that model is ready, then the modelled room replaces them.
  const shell = new THREE.Group();
  shell.name = 'waiting-shell';
  const wallMat = new THREE.MeshStandardMaterial({ color: '#c5c8d0', roughness: 0.72 });
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.12, 7.6),
    new THREE.MeshStandardMaterial({ color: '#292b33', roughness: 0.82 }),
  );
  floor.position.y = -0.06;
  shell.add(floor);
  for (const [w, d, x, z] of [
    [7.6, 0.18, 0, 3.69],
    [7.6, 0.18, 0, -3.69],
    [0.18, 7.6, 3.69, 0],
    [0.18, 7.6, -3.69, 0],
  ]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, d), wallMat);
    wall.position.set(x, 1.6, z);
    markStructure(wall, 'waiting-shell-wall');
    shell.add(wall);
  }
  group.add(shell);

  const sign = destinationSign();
  markStructure(sign, 'waiting-sign');
  group.add(sign);

  const buttonRoots = [];
  let loaded = false;
  let progress = 0;
  const litCap = new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false });
  const darkCap = new THREE.MeshStandardMaterial({
    name: 'button',
    color: '#6a1214',
    roughness: 0.35,
  });

  const stations = [
    { id: 'intro', x: origin.x, z: origin.z + 2.3, prompt: 'Introduction' },
    { id: 'look', x: origin.x + 2.3, z: origin.z, prompt: 'A · Look in the mirror' },
    { id: 'room', x: origin.x, z: origin.z - 2.2, prompt: 'A · Use the computer' },
    { id: 'garage', x: origin.x - 2.15, z: origin.z + 0.95, prompt: 'A · Garage' },
    { id: 'circuit', x: origin.x - 2.15, z: origin.z - 0.95, prompt: 'A · Circuit' },
  ];

  const ready = Promise.all([
    loadGlb('/assets/waiting/room.glb'),
    loadGlb('/assets/waiting/frame.glb'),
    loadGlb('/assets/waiting/mirror.glb'),
    loadGlb('/assets/waiting/pc.glb'),
    loadGlb('/assets/waiting/neon.glb'),
    loadGlb('/assets/waiting/button.glb'),
  ]).then(([room, frame, mirror, pc, neon, button]) => {
    shell.visible = false;
    markWaitingWalls(room);
    group.add(room);
    for (const x of artXs) {
      const piece = frame.clone(true);
      piece.position.set(x, 1.7, 3.58);
      markStructure(piece, 'waiting-frame');
      group.add(piece);
    }
    mirror.position.set(3.15, 0, 0);
    mirror.rotation.y = -Math.PI / 2;
    markStructure(mirror, 'waiting-mirror');
    group.add(mirror);
    pc.position.set(0, 0, -3.05);
    group.add(pc);
    neon.position.set(-3.5, 1.7, 0);
    neon.rotation.y = Math.PI / 2;
    markStructure(neon, 'waiting-neon');
    group.add(neon);
    const garageButton = button;
    garageButton.position.set(-2.55, 0, 0.95);
    group.add(garageButton);
    const circuitButton = button.clone(true);
    circuitButton.position.set(-2.55, 0, -0.95);
    group.add(circuitButton);
    buttonRoots.push(garageButton, circuitButton);
    setButtonLit(false);
  });

  function setButtonLit(on) {
    for (const buttonRoot of buttonRoots) {
      buttonRoot.traverse((node) => {
        if (!node.isMesh || !node.material) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        if (materials.some((material) => material.name === 'button' || material === litCap || material === darkCap)) {
          node.material = on ? litCap : darkCap;
        }
      });
    }
  }

  return {
    origin,
    ready,
    solids: waitingSolids(origin),
    spawn: { x: origin.x, z: origin.z + 0.4 },
    setProgress(ratio) {
      progress = Math.max(0, Math.min(1, ratio));
      fill.scale.x = Math.max(0.001, progress);
      fill.position.x = -3.42;
      // The fill grows toward local +X, which is world -Z after the quarter turn.
      fill.position.z = 1.1 * (1 - progress);
      loaded = progress >= 1;
      if (!loaded) setButtonLit(false);
      fill.material.emissiveIntensity = 0.4 + progress * 1.4;
    },
    tick(time) {
      if (!loaded) {
        setButtonLit(false);
        return;
      }
      // Flash rather than hold a steady glow, so the ready buttons read at a glance.
      setButtonLit(Math.sin(time * 8) > 0);
    },
    isLoaded() {
      return loaded;
    },
    buttonLit() {
      return loaded;
    },
    nearest(x, z) {
      let best = null;
      let bestDist = 1.35;
      for (const station of stations) {
        const dist = Math.hypot(station.x - x, station.z - z);
        const reach = station.id === 'garage' || station.id === 'circuit' ? 0.92 : 1.35;
        if (dist < reach && dist < bestDist) {
          best = station;
          bestDist = dist;
        }
      }
      if (!best) return null;
      if ((best.id === 'garage' || best.id === 'circuit') && !loaded) return { ...best, prompt: 'Still loading' };
      if (best.id === 'intro') return { ...best, prompt: null };
      return best;
    },
    hide() {
      group.visible = false;
    },
  };
}
