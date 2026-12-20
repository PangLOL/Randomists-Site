import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { SHAJING_CAD_URL, SHAJING_CURBS_URL, CAD_ASPHALT, CAD_BUILDING, CAD_GRASS, CAD_GRASS_HEX, CAD_GRASS_LINEAR, CAD_OFFSET, CAD_YAW } from './shajingCad.js';
import { addOutsideTrees } from './shajingTrees.js';
import { buildCurbBlocks, pathBetween, snapToChain, snapToChains, stepAlong, trackEdgesFromGrass } from './curbBuild.js';

// Old editor saves stay in the previous key and are never loaded. Only curbs
// added after the installed set became the locked reference are kept here.
const STORE = 'randomists.shajingCurbs.added.v1';

const statusEl = document.getElementById('curb-status');
const listEl = document.getElementById('curb-list');
const thickEl = document.getElementById('curb-thick');
const spanEl = document.getElementById('curb-span');
const thickOut = document.getElementById('thick-out');
const spanOut = document.getElementById('span-out');
const chicaneEl = document.getElementById('curb-chicane');

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('scene'), antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(CAD_GRASS_HEX);
scene.add(new THREE.AmbientLight(0xffffff, 0.85));
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(40, 80, 20);
scene.add(sun);

const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.1, 800);
camera.up.set(0, 0, 1);
const view = { x: 0, z: 0, radius: 180 };
const placed = new THREE.Group();
placed.name = 'shajing-placed';
placed.rotation.y = CAD_YAW;
placed.position.set(CAD_OFFSET.x, CAD_OFFSET.y, CAD_OFFSET.z);
scene.add(placed);
const curbGroup = new THREE.Group();
curbGroup.name = 'curbs';
const referenceGroup = new THREE.Group();
referenceGroup.name = 'installed-curbs';
const handleGroup = new THREE.Group();
const edgeGroup = new THREE.Group();
edgeGroup.name = 'selectable-edges';
placed.add(referenceGroup, curbGroup, handleGroup, edgeGroup);
let installedCount = 0;

let chains = [];
let runs = [];
let selected = -1;
let editPoint = 'start';
let placing = null;
let frameId = 0;

function setStatus(text) {
  statusEl.textContent = text;
}

function selectedRun() {
  return runs[selected] || null;
}

function readControls(run) {
  run.thickness = Number(thickEl.value);
  run.span = Number(spanEl.value);
  run.chicane = chicaneEl.checked;
  run.colorA = document.getElementById('color-a').value;
  run.colorB = document.getElementById('color-b').value;
}

function writeControls(run) {
  thickEl.value = String(run?.thickness ?? 1.2);
  spanEl.value = String(run?.span ?? 2);
  chicaneEl.checked = Boolean(run?.chicane);
  document.getElementById('color-a').value = run?.colorA || '#c42820';
  document.getElementById('color-b').value = run?.colorB || '#f4f1ea';
  document.getElementById('chicane-a').setAttribute('aria-pressed', (run?.chicaneUses || 'a') === 'a' ? 'true' : 'false');
  document.getElementById('chicane-b').setAttribute('aria-pressed', run?.chicaneUses === 'b' ? 'true' : 'false');
  thickOut.textContent = `${Number(thickEl.value).toFixed(2)} m`;
  spanOut.textContent = `${Number(spanEl.value).toFixed(2)} m`;
}

function save() {
  const payload = runs.map((run) => ({
    chainIndex: run.chainIndex,
    start: run.start,
    end: run.end,
    ax: run.ax,
    az: run.az,
    bx: run.bx,
    bz: run.bz,
    long: run.long,
    thickness: run.thickness,
    span: run.span,
    chicane: run.chicane,
    chicaneUses: run.chicaneUses,
    colorA: run.colorA,
    colorB: run.colorB,
  }));
  localStorage.setItem(STORE, JSON.stringify({ runs: payload, selected }));
}

function meshFromPositions(positions, color) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }),
  );
  mesh.position.y = 0.02;
  return mesh;
}

function drawSelectableEdges() {
  while (edgeGroup.children.length) {
    const child = edgeGroup.children.pop();
    child.geometry?.dispose();
    child.material?.dispose();
  }
  const positions = [];
  const half = 0.45;
  for (const chain of chains) {
    const points = chain.points;
    if (points.length < 2) continue;
    const count = chain.closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz * half;
      const nz = tx * half;
      const ya = a.y + 0.55;
      const yb = b.y + 0.55;
      positions.push(
        a.x + nx, ya, a.z + nz,
        b.x + nx, yb, b.z + nz,
        a.x - nx, ya, a.z - nz,
        b.x + nx, yb, b.z + nz,
        b.x - nx, yb, b.z - nz,
        a.x - nx, ya, a.z - nz,
      );
    }
  }
  if (!positions.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: '#ff2bd6', depthTest: false, side: THREE.DoubleSide }),
  );
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  edgeGroup.add(mesh);
  edgeGroup.visible = document.getElementById('edge-highlight').checked;
}

function rebuild() {
  while (curbGroup.children.length) {
    const child = curbGroup.children.pop();
    child.geometry?.dispose();
    child.material?.dispose();
  }
  while (handleGroup.children.length) handleGroup.remove(handleGroup.children[0]);
  runs.forEach((run, index) => {
    const chain = chains[run.chainIndex];
    if (!chain) return;
    const path = pathBetween(chain, run.start, run.end, run.long);
    const built = buildCurbBlocks(path, run);
    const chicaneColor = run.chicaneUses === 'b' ? run.colorB : run.colorA;
    if (built.blocks.a.length) curbGroup.add(meshFromPositions(built.blocks.a, run.colorA));
    if (built.blocks.b.length) curbGroup.add(meshFromPositions(built.blocks.b, run.colorB));
    if (built.chicane.length) {
      const patch = meshFromPositions(built.chicane, chicaneColor);
      patch.userData.chicane = true;
      curbGroup.add(patch);
    }
    const start = chain.points[run.start];
    const end = chain.points[run.end];
    const active = index === selected;
    addHandle(start, active && editPoint === 'start' ? '#3ddc84' : '#9aa39a', index, 'start', active && editPoint === 'start');
    addHandle(end, active && editPoint === 'end' ? '#00b4e6' : '#8aa0a8', index, 'end', active && editPoint === 'end');
  });
  renderList();
  save();
}

function addHandle(point, color, index, which, chosen) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(chosen ? 2.4 : 1.6, 14, 10),
    new THREE.MeshBasicMaterial({ color, depthTest: false }),
  );
  mesh.position.set(point.x, point.y + 0.8, point.z);
  mesh.renderOrder = 2;
  mesh.userData.handle = { index, which };
  handleGroup.add(mesh);
}

function showEditPoint() {
  document.getElementById('edit-start').setAttribute('aria-pressed', editPoint === 'start' ? 'true' : 'false');
  document.getElementById('edit-end').setAttribute('aria-pressed', editPoint === 'end' ? 'true' : 'false');
}

function selectPoint(which) {
  editPoint = which === 'end' ? 'end' : 'start';
  showEditPoint();
  const run = selectedRun();
  if (!run) {
    setStatus('Place a curb, then choose its start or end.');
    return;
  }
  setStatus(`Editing the ${editPoint} of curb ${selected + 1}. Scrub left or right, or drag the point.`);
  rebuild();
}

function renderList() {
  listEl.replaceChildren();
  runs.forEach((run, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Curb ${index + 1}${run.chicane ? ' · chicane' : ''}`;
    button.setAttribute('aria-pressed', index === selected ? 'true' : 'false');
    button.addEventListener('click', () => {
      selected = index;
      writeControls(run);
      placing = null;
      showEditPoint();
      setStatus(`Curb ${index + 1}. The ${editPoint} point is selected. Scrub or drag it.`);
      rebuild();
    });
    item.append(button);
    listEl.append(item);
  });
}

function applyControls() {
  const run = selectedRun();
  thickOut.textContent = `${Number(thickEl.value).toFixed(2)} m`;
  spanOut.textContent = `${Number(spanEl.value).toFixed(2)} m`;
  if (!run) return;
  readControls(run);
  rebuild();
}

function loadStored() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE) || '{}');
    const stored = Array.isArray(parsed.runs) ? parsed.runs : [];
    runs = stored.map((run) => {
      const chain = chains[run.chainIndex] || chains[0];
      const chainIndex = chains.indexOf(chain);
      const startHit = snapToChain(chain, run.ax, run.az);
      const endHit = snapToChain(chain, run.bx, run.bz);
      return {
        chainIndex,
        start: startHit.index,
        end: endHit.index,
        ax: startHit.x,
        az: startHit.z,
        bx: endHit.x,
        bz: endHit.z,
        long: Boolean(run.long),
        thickness: run.thickness ?? 1.2,
        span: run.span ?? 2,
        chicane: Boolean(run.chicane),
        chicaneUses: run.chicaneUses === 'b' ? 'b' : 'a',
        colorA: run.colorA || '#c42820',
        colorB: run.colorB || '#f4f1ea',
      };
    }).filter((run) => run.start !== run.end);
    selected = runs.length ? Math.min(parsed.selected ?? 0, runs.length - 1) : -1;
  } catch {
    runs = [];
    selected = -1;
  }
}

function fitCamera(object) {
  const box = new THREE.Box3().setFromObject(object);
  box.expandByPoint(new THREE.Vector3(0, 0, 0));
  view.x = (box.min.x + box.max.x) * 0.5;
  view.z = (box.min.z + box.max.z) * 0.5;
  view.radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.55;
  resize();
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  const aspect = width / Math.max(1, height);
  camera.left = -view.radius * aspect;
  camera.right = view.radius * aspect;
  camera.top = view.radius;
  camera.bottom = -view.radius;
  camera.position.set(view.x, 120, view.z);
  camera.lookAt(view.x, -3, view.z);
  camera.updateProjectionMatrix();
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(CAD_OFFSET.y - 3));
const hitPoint = new THREE.Vector3();

function pointerWorld(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  if (!raycaster.ray.intersectPlane(plane, hitPoint)) return null;
  return { x: CAD_OFFSET.x - hitPoint.x, z: CAD_OFFSET.z - hitPoint.z, y: hitPoint.y };
}

let drag = null;

function onPointerDown(event) {
  renderer.domElement.setPointerCapture(event.pointerId);
  const world = pointerWorld(event);
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    moved: 0,
    handle: null,
    viewX: view.x,
    viewZ: view.z,
  };
  if (!world) return;
  const hits = raycaster.intersectObjects(handleGroup.children, false);
  if (hits[0]?.object.userData.handle) {
    drag.handle = hits[0].object.userData.handle;
    selected = drag.handle.index;
    editPoint = drag.handle.which;
    showEditPoint();
    writeControls(runs[selected]);
    placing = null;
    setStatus(`Editing the ${editPoint} of curb ${selected + 1}. Scrub left or right, or drag the point.`);
  }
}

function onPointerMove(event) {
  if (!drag || drag.id !== event.pointerId) return;
  drag.moved += Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (drag.handle && drag.moved > 4) {
    const world = pointerWorld(event);
    const run = runs[drag.handle.index];
    const chain = chains[run?.chainIndex];
    if (!world || !chain) return;
    const snap = snapToChain(chain, world.x, world.z);
    if (drag.handle.which === 'start') {
      run.start = snap.index;
      run.ax = snap.x;
      run.az = snap.z;
    } else {
      run.end = snap.index;
      run.bx = snap.x;
      run.bz = snap.z;
    }
    rebuild();
    return;
  }
  if (!drag.handle && drag.moved > 6) {
    const spanX = camera.right - camera.left;
    const spanZ = camera.top - camera.bottom;
    const rect = renderer.domElement.getBoundingClientRect();
    view.x += (event.movementX / rect.width) * spanX;
    view.z += (event.movementY / rect.height) * spanZ;
    resize();
  }
}

function onPointerUp(event) {
  if (!drag || drag.id !== event.pointerId) return;
  const tapped = drag.moved < 10 && !drag.handle;
  drag = null;
  if (!tapped) return;
  const world = pointerWorld(event);
  if (!world) return;
  if (placing) {
    placePoint(world);
    return;
  }
  const snap = snapToChains(chains, world.x, world.z);
  if (!snap || snap.dist > 8) return;
  const nearest = runs.findIndex((run) => run.chainIndex === snap.chainIndex && (run.start === snap.index || run.end === snap.index));
  if (nearest >= 0) {
    selected = nearest;
    editPoint = runs[nearest].end === snap.index ? 'end' : 'start';
    showEditPoint();
    writeControls(runs[nearest]);
    setStatus(`Editing the ${editPoint} of curb ${nearest + 1}. Scrub left or right, or drag the point.`);
    rebuild();
  }
}

function placePoint(world) {
  if (placing.step === 'start') {
    const snap = snapToChains(chains, world.x, world.z);
    if (!snap || snap.dist > 12) {
      setStatus('Tap closer to a track edge for the start.');
      return;
    }
    placing.chainIndex = snap.chainIndex;
    placing.start = snap.index;
    placing.ax = snap.x;
    placing.az = snap.z;
    placing.step = 'end';
    setStatus('Tap the same edge for the end of this curb.');
    return;
  }
  const chain = chains[placing.chainIndex];
  const snap = snapToChain(chain, world.x, world.z);
  if (snap.dist > 12 || snap.index === placing.start) {
    setStatus('Tap a different point on that same edge for the end.');
    return;
  }
  runs.push({
    chainIndex: placing.chainIndex,
    start: placing.start,
    end: snap.index,
    ax: placing.ax,
    az: placing.az,
    bx: snap.x,
    bz: snap.z,
    long: false,
    thickness: Number(thickEl.value),
    span: Number(spanEl.value),
    chicane: chicaneEl.checked,
    chicaneUses: document.getElementById('chicane-b').getAttribute('aria-pressed') === 'true' ? 'b' : 'a',
    colorA: document.getElementById('color-a').value,
    colorB: document.getElementById('color-b').value,
  });
  selected = runs.length - 1;
  editPoint = 'end';
  placing = null;
  showEditPoint();
  setStatus(`Curb ${selected + 1} is outside the asphalt. The end point is selected. Scrub or drag it.`);
  rebuild();
}

function scrub(direction) {
  const run = selectedRun();
  if (!run) {
    setStatus('Place a curb, then select its start or end.');
    return;
  }
  const chain = chains[run.chainIndex];
  if (!chain) return;
  const current = editPoint === 'end' ? run.end : run.start;
  const other = editPoint === 'end' ? run.start : run.end;
  const distance = Number(document.getElementById('scrub-dist').value);
  let next = stepAlong(chain, current, direction, distance);
  if (next === other) next = stepAlong(chain, next, direction, 0.55);
  if (next === other || next === current) return;
  const point = chain.points[next];
  if (editPoint === 'end') {
    run.end = next;
    run.bx = point.x;
    run.bz = point.z;
  } else {
    run.start = next;
    run.ax = point.x;
    run.az = point.z;
  }
  setStatus(`Moved the ${editPoint} of curb ${selected + 1} by ${distance.toFixed(2)} m.`);
  rebuild();
}

function holdScrub(button, direction) {
  let timer = 0;
  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    button.removeEventListener('pointerup', stop);
    button.removeEventListener('pointercancel', stop);
    button.removeEventListener('pointerleave', stop);
  };
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    scrub(direction);
    stop();
    timer = window.setInterval(() => scrub(direction), 90);
    button.addEventListener('pointerup', stop);
    button.addEventListener('pointercancel', stop);
    button.addEventListener('pointerleave', stop);
  });
}

document.getElementById('edit-start').addEventListener('click', () => selectPoint('start'));
document.getElementById('edit-end').addEventListener('click', () => selectPoint('end'));
holdScrub(document.getElementById('scrub-left'), -1);
holdScrub(document.getElementById('scrub-right'), 1);

document.getElementById('curb-add').addEventListener('click', () => {
  placing = { step: 'start' };
  setStatus('Tap the track edge where this curb starts.');
});
document.getElementById('curb-way').addEventListener('click', () => {
  const run = selectedRun();
  if (!run) return;
  run.long = !run.long;
  setStatus(run.long ? 'This curb takes the long way around the edge.' : 'This curb takes the short way along the edge.');
  rebuild();
});
document.getElementById('curb-delete').addEventListener('click', () => {
  if (selected < 0) return;
  runs.splice(selected, 1);
  selected = runs.length ? Math.min(selected, runs.length - 1) : -1;
  writeControls(selectedRun());
  setStatus(runs.length ? `Curb ${selected + 1} selected.` : 'No curbs. Add one to place a start and an end.');
  rebuild();
});
document.getElementById('curb-download').addEventListener('click', () => {
  if (!curbGroup.children.length) {
    setStatus('Place a curb before downloading.');
    return;
  }
  const curbOnly = new THREE.Group();
  curbOnly.name = 'curbs-only';
  for (const child of curbGroup.children) {
    const mesh = new THREE.Mesh(child.geometry, child.material);
    mesh.name = child.userData.chicane ? 'chicane' : 'curb';
    curbOnly.add(mesh);
  }
  const exporter = new GLTFExporter();
  exporter.parse(
    curbOnly,
    (glb) => {
      const blob = new Blob([glb], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'shajing-curbs.glb';
      link.click();
      URL.revokeObjectURL(url);
      setStatus(`Downloaded shajing-curbs.glb (${(blob.size / 1024).toFixed(1)} KB). Only the curbs added in this editor.`);
    },
    (error) => setStatus(`Could not build the GLB. ${error?.message || ''}`),
    { binary: true },
  );
});

document.getElementById('scrub-dist').addEventListener('input', () => {
  document.getElementById('scrub-out').textContent = `${Number(document.getElementById('scrub-dist').value).toFixed(2)} m`;
});

document.getElementById('edge-highlight').addEventListener('change', (event) => {
  edgeGroup.visible = event.target.checked;
});

for (const id of ['curb-thick', 'curb-span', 'curb-chicane', 'color-a', 'color-b']) {
  document.getElementById(id).addEventListener('input', applyControls);
}
document.getElementById('chicane-a').addEventListener('click', () => {
  const run = selectedRun();
  if (run) run.chicaneUses = 'a';
  writeControls(run || { chicaneUses: 'a', thickness: thickEl.value, span: spanEl.value, colorA: document.getElementById('color-a').value, colorB: document.getElementById('color-b').value });
  if (run) rebuild();
});
document.getElementById('chicane-b').addEventListener('click', () => {
  const run = selectedRun();
  if (run) run.chicaneUses = 'b';
  writeControls(run || { chicaneUses: 'b', thickness: thickEl.value, span: spanEl.value, colorA: document.getElementById('color-a').value, colorB: document.getElementById('color-b').value });
  if (run) rebuild();
});

renderer.domElement.addEventListener('pointerdown', onPointerDown);
renderer.domElement.addEventListener('pointermove', onPointerMove);
renderer.domElement.addEventListener('pointerup', onPointerUp);
renderer.domElement.addEventListener('pointercancel', () => { drag = null; });
renderer.domElement.addEventListener('wheel', (event) => {
  event.preventDefault();
  const factor = event.deltaY > 0 ? 1.08 : 0.92;
  view.radius = Math.min(420, Math.max(12, view.radius * factor));
  resize();
}, { passive: false });

let pinch = null;
renderer.domElement.addEventListener('touchstart', (event) => {
  if (event.touches.length === 2) {
    const [a, b] = event.touches;
    pinch = { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), radius: view.radius };
  }
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (event) => {
  if (event.touches.length === 2 && pinch) {
    const [a, b] = event.touches;
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    view.radius = Math.min(420, Math.max(12, pinch.radius * (pinch.dist / dist)));
    resize();
  }
}, { passive: true });
renderer.domElement.addEventListener('touchend', () => { pinch = null; });

window.addEventListener('resize', resize);

function tick() {
  frameId = requestAnimationFrame(tick);
  renderer.render(scene, camera);
}

const loader = new GLTFLoader();
loader.load(SHAJING_CAD_URL, (gltf) => {
  const root = gltf.scene;
  const grassGeoms = [];
  let asphaltGeom = null;
  const moreAsphalt = [];
  const blockers = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    if (CAD_GRASS.has(node.name)) {
      node.visible = false;
      grassGeoms.push(node.geometry);
    }
    node.material.side = THREE.DoubleSide;
    if (node.name === 'cad_11') asphaltGeom = node.geometry;
    if (node.name === 'cad_12') moreAsphalt.push(node.geometry);
    if (node.name === CAD_BUILDING) blockers.push(node.geometry);
  });
  chains = trackEdgesFromGrass(grassGeoms, asphaltGeom, moreAsphalt, blockers);
  drawSelectableEdges();
  addOutsideTrees(root);
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(...CAD_GRASS_LINEAR, THREE.LinearSRGBColorSpace),
      roughness: 1,
      metalness: 0,
    }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0;
  grass.name = 'curb-grass-ground';
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(34, 48),
    new THREE.MeshStandardMaterial({ color: '#f3ead7', roughness: 0.9, metalness: 0 }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.02;
  plaza.name = 'garage-plaza';
  scene.add(grass, plaza);
  placed.add(root);
  fitCamera(placed);
  loadStored();
  writeControls(selectedRun());
  rebuild();
  loader.load(SHAJING_CURBS_URL, (curbGltf) => {
    const installed = curbGltf.scene;
    installed.name = 'installed-curbs-glb';
    // The installed file is already in the CAD coordinate space, the same
    // space the editor builds new curbs in. Parenting it with the CAD keeps
    // the reference curbs on the track.
    installed.position.y = 0;
    installed.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = false;
      node.receiveShadow = true;
      if (node.material) node.material.side = THREE.DoubleSide;
      node.raycast = () => {};
      installedCount += 1;
    });
    referenceGroup.add(installed);
    setStatus(runs.length
      ? `Installed curbs are shown as a reference. ${runs.length} added curb${runs.length === 1 ? '' : 's'} will be in the download.`
      : 'Installed curbs are shown as a reference. Add places a new curb, and Download GLB writes only the curbs you add.');
  }, undefined, () => {
    setStatus('The installed curbs did not load.');
  });
  tick();
}, undefined, () => {
  setStatus('The CAD model did not load.');
});

window.__curbEditor = {
  get runs() { return runs; },
  get chains() { return chains; },
  get installedCount() { return installedCount; },
  get reference() { return referenceGroup; },
  get edgesOn() { return edgeGroup.visible; },
  project(x, z) {
    const vector = new THREE.Vector3(CAD_OFFSET.x - x, CAD_OFFSET.y - 3, CAD_OFFSET.z - z).project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (vector.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-vector.y * 0.5 + 0.5) * rect.height,
    };
  },
};
