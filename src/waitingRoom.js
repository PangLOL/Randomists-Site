import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The waiting room sits far from the map so the loading world stays out of view.
export const WAITING_ORIGIN = { x: -90, z: -90 };
const HALF = 3.45;

const loader = new GLTFLoader();

function loadGlb(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

function solid(minX, maxX, minZ, maxZ) {
  return { minX, maxX, minZ, maxZ, active: true, tall: true };
}

function introTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9d3c7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111111';
  ctx.font = '700 64px Trebuchet MS, sans-serif';
  ctx.fillText('Randomists', 168, 92);
  ctx.font = '28px Trebuchet MS, sans-serif';
  ctx.fillText('A playable open-world portfolio.', 168, 146);
  ctx.fillText('Walk the garage, the house, and the circuit.', 48, 186);

  const icons = [
    { label: 'WASD', draw: drawWasd },
    { label: 'Pad', draw: drawPad },
    { label: 'A use', draw: (c, x, y) => drawButton(c, x, y, '#f43f8c', 'A') },
    { label: 'B sprint', draw: (c, x, y) => drawButton(c, x, y, '#00b4e6', 'B') },
  ];
  icons.forEach((icon, index) => {
    const x = 70 + index * 230;
    icon.draw(ctx, x, 280);
    ctx.fillStyle = '#111111';
    ctx.font = '700 26px Trebuchet MS, sans-serif';
    ctx.fillText(icon.label, x, 470);
  });
  ctx.font = '26px Trebuchet MS, sans-serif';
  ctx.fillText('Drag the view to look. Look changes your avatar.', 48, 560);
  ctx.fillText('The red button leaves only after the light fills.', 48, 606);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function drawWasd(ctx, x, y) {
  ctx.fillStyle = '#111111';
  const key = (kx, ky, label) => {
    ctx.fillRect(kx, ky, 52, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Trebuchet MS, sans-serif';
    ctx.fillText(label, kx + 16, ky + 34);
    ctx.fillStyle = '#111111';
  };
  key(x + 58, y, 'W');
  key(x, y + 58, 'A');
  key(x + 58, y + 58, 'S');
  key(x + 116, y + 58, 'D');
}

function drawPad(ctx, x, y) {
  ctx.fillStyle = '#d9deee';
  ctx.fillRect(x + 48, y, 44, 140);
  ctx.fillRect(x, y + 48, 140, 44);
  ctx.fillStyle = '#5b4dc7';
  ctx.beginPath();
  ctx.arc(x + 70, y + 70, 18, 0, Math.PI * 2);
  ctx.fill();
}

function drawButton(ctx, x, y, color, label) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 70, y + 70, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 36px Trebuchet MS, sans-serif';
  ctx.fillText(label, x + 58, y + 82);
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

  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.4),
    new THREE.MeshBasicMaterial({ map: introTexture() }),
  );
  art.position.set(0, 1.7, 3.52);
  art.rotation.y = Math.PI;
  group.add(art);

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
    shell.add(wall);
  }
  group.add(shell);

  const logoImage = new Image();
  logoImage.onload = () => {
    const canvas = art.material.map.image;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(logoImage, 48, 36, 96, 96);
    art.material.map.needsUpdate = true;
  };
  logoImage.src = '/assets/logo-mark-dark.jpg';

  let buttonRoot = null;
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
    { id: 'exit', x: origin.x - 2.2, z: origin.z, prompt: 'A · Leave' },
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
    group.add(room);
    frame.position.set(0, 1.7, 3.58);
    group.add(frame);
    mirror.position.set(3.15, 0, 0);
    mirror.rotation.y = -Math.PI / 2;
    group.add(mirror);
    pc.position.set(0, 0, -3.05);
    group.add(pc);
    neon.position.set(-3.5, 1.7, 0);
    neon.rotation.y = Math.PI / 2;
    group.add(neon);
    button.position.set(-2.7, 0, 0);
    group.add(button);
    buttonRoot = button;
    setButtonLit(false);
  });

  function setButtonLit(on) {
    if (!buttonRoot) return;
    buttonRoot.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some((material) => material.name === 'button' || material === litCap || material === darkCap)) {
        node.material = on ? litCap : darkCap;
      }
    });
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
      setButtonLit(loaded);
      fill.material.emissiveIntensity = 0.4 + progress * 1.4;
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
        if (dist < bestDist) {
          best = station;
          bestDist = dist;
        }
      }
      if (!best) return null;
      if (best.id === 'exit' && !loaded) return { ...best, prompt: 'Still loading' };
      if (best.id === 'intro') return { ...best, prompt: null };
      return best;
    },
    hide() {
      group.visible = false;
    },
  };
}
