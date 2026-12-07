import * as THREE from 'three';
import { boneLabel } from './bones.js';
import {
  CYCLE_LABEL,
  CYCLES,
  clampFps,
  createDocument,
  declareFrame,
  deleteFrame,
  moveFrame,
  parseDocument,
  playbackSample,
  replaceFrame,
  serializeDocument,
} from './cycles.js';
import { applyWorldRotation, legPole, solveCcd, solveLeg, solveTwoBone } from './ik.js';
import { applyPose, capturePose } from './pose.js';
import { createPuppet } from './puppet.js';

// The lounge renderer in src/main.js stays on / and /furnish. This page uses
// the same Three.js build: ACES tone mapping, sRGB output, soft shadows.

const STORAGE_KEY = 'randomists.dogCycle.v1';

const canvas = document.getElementById('scene');
const stage = document.querySelector('.stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
if (!renderer.getContext()) {
  document.getElementById('webgl-error').hidden = false;
  throw new Error('WebGL unavailable');
}

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x161b22);
scene.fog = new THREE.Fog(0x161b22, 8, 16);

const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 40);
const view = {
  target: new THREE.Vector3(),
  yaw: 0.95,
  pitch: 0.34,
  dist: 3.35,
};

const puppet = createPuppet();
scene.add(puppet.rig);

scene.add(new THREE.HemisphereLight(0xd5e2f0, 0x2c261e, 0.9));
const sun = new THREE.DirectionalLight(0xfff6ea, 2.5);
sun.position.set(2.6, 5.4, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 0.4;
sun.shadow.camera.far = 16;
sun.shadow.camera.left = -3.2;
sun.shadow.camera.right = 3.2;
sun.shadow.camera.top = 3.2;
sun.shadow.camera.bottom = -3.2;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x8fd0ea, 0.55);
fill.position.set(-2.6, 2.2, -1.6);
scene.add(fill);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(3.4, 48),
  new THREE.MeshStandardMaterial({ color: 0x1b212b, roughness: 1 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.002;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(5, 10, 0x415062, 0x2a333d);
grid.position.y = 0;
scene.add(grid);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

const cycleSelect = document.getElementById('cycle');
const fpsInput = document.getElementById('fps');
const playBtn = document.getElementById('play');
const declareBtn = document.getElementById('declare');
const replaceBtn = document.getElementById('replace');
const earlierBtn = document.getElementById('earlier');
const laterBtn = document.getElementById('later');
const deleteBtn = document.getElementById('delete');
const resetBtn = document.getElementById('reset');
const viewBtn = document.getElementById('view');
const exportBtn = document.getElementById('export');
const importBtn = document.getElementById('import');
const importInput = document.getElementById('import-file');
const scrub = document.getElementById('scrub');
const framesEl = document.getElementById('frames');
const statusEl = document.getElementById('status');
const readoutEl = document.getElementById('readout');
const rotateBtn = document.getElementById('tool-rotate');
const moveBtn = document.getElementById('tool-move');

const loaded = loadDocument();
let doc = loaded.doc;
let cycle = loaded.cycle;
let tool = 'rotate';
let selected = 'chest';
let selectedIndex = loaded.selection[cycle] ?? -1;
const indexByCycle = loaded.selection;
let poseDirty = false;
let playing = false;
let playTime = 0;
let lastNow = 0;
let drag = null;
let pinch = null;
let reorder = null;
let suppressClick = false;
const pointers = new Map();

cycleSelect.value = cycle;
fpsInput.value = String(doc.fps);
if (selectedIndex >= 0) applyPose(puppet.bones, doc.cycles[cycle][selectedIndex]);

function loadDocument() {
  const emptySelection = () => Object.fromEntries(CYCLES.map((id) => [id, -1]));
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw) return { doc: createDocument(8), cycle: 'walk', selection: emptySelection() };
    const stored = parseDocument(raw, puppet.rest);
    const active = CYCLES.includes(raw.activeCycle) ? raw.activeCycle : 'walk';
    const selection = emptySelection();
    for (const id of CYCLES) {
      const count = stored.cycles[id].length;
      const index = raw.selection?.[id];
      if (Number.isInteger(index) && index >= 0 && index < count) selection[id] = index;
      else if (count) selection[id] = 0;
    }
    return { doc: stored, cycle: active, selection };
  } catch {
    return { doc: createDocument(8), cycle: 'walk', selection: emptySelection() };
  }
}

function saveLocal() {
  try {
    const payload = serializeDocument(doc);
    payload.activeCycle = cycle;
    payload.selection = indexByCycle;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Private mode can block storage. Export still writes a file.
  }
}

function statusText() {
  const label = CYCLE_LABEL[cycle];
  const frames = doc.cycles[cycle];
  if (playing) {
    return `Playing ${label.toLowerCase()} at ${doc.fps} fps · frame ${selectedIndex + 1} of ${frames.length}`;
  }
  if (!frames.length && poseDirty) {
    return `${label} has no frames. This pose is live — declare a frame to store it on ${label.toLowerCase()}.`;
  }
  if (!frames.length) {
    return `${label} has no frames. Pose the skeleton, then declare a frame.`;
  }
  if (poseDirty) {
    return `${label} · live pose. Frame ${selectedIndex + 1} stays stored until you replace it or declare a new frame.`;
  }
  return `${label} · frame ${selectedIndex + 1} of ${frames.length}.`;
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('is-error', isError);
}

function readoutText() {
  const mode = tool === 'move' ? 'Move' : 'Rotate';
  return `${mode} · ${boneLabel(selected)}`;
}

function refreshCycleOptions() {
  const current = cycleSelect.value;
  for (const option of cycleSelect.options) {
    const count = doc.cycles[option.value].length;
    const noun = count === 1 ? 'frame' : 'frames';
    option.textContent = `${CYCLE_LABEL[option.value]} · ${count} ${noun}`;
  }
  cycleSelect.value = current || cycle;
}

function markFrame() {
  const count = doc.cycles[cycle].length;
  for (const button of framesEl.querySelectorAll('.frame')) {
    const on = Number(button.dataset.index) === selectedIndex;
    button.classList.toggle('is-on', on);
    button.classList.toggle('is-playing', on && playing);
    button.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  scrub.disabled = count === 0;
  scrub.min = '0';
  scrub.max = String(Math.max(0, count - 1));
  if (document.activeElement !== scrub) scrub.value = String(Math.max(0, selectedIndex));
  const current = framesEl.querySelector('.frame.is-on');
  if (current && playing) current.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

function updateChrome() {
  refreshCycleOptions();
  playBtn.textContent = playing ? 'Stop' : 'Play';
  playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  const frames = doc.cycles[cycle];
  replaceBtn.disabled = selectedIndex < 0;
  deleteBtn.disabled = selectedIndex < 0;
  earlierBtn.disabled = selectedIndex <= 0;
  laterBtn.disabled = selectedIndex < 0 || selectedIndex >= frames.length - 1;
  readoutEl.textContent = readoutText();
  rotateBtn.setAttribute('aria-pressed', tool === 'rotate' ? 'true' : 'false');
  moveBtn.setAttribute('aria-pressed', tool === 'move' ? 'true' : 'false');
  markFrame();
  setStatus(statusText());
}

function paintFrames() {
  const frames = doc.cycles[cycle];
  framesEl.replaceChildren();
  if (!frames.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No frames yet';
    framesEl.append(empty);
  } else {
    frames.forEach((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'frame';
      button.dataset.index = String(index);
      button.textContent = String(index + 1);
      button.setAttribute('role', 'option');
      button.setAttribute('aria-label', `Frame ${index + 1}`);
      framesEl.append(button);
    });
  }
  updateChrome();
}

function pause() {
  if (!playing) return;
  playing = false;
  const frames = doc.cycles[cycle];
  if (selectedIndex >= 0 && selectedIndex < frames.length) {
    applyPose(puppet.bones, frames[selectedIndex]);
  }
}

function showStoredFrame(index) {
  const frames = doc.cycles[cycle];
  if (!frames.length) {
    selectedIndex = -1;
    indexByCycle[cycle] = -1;
    poseDirty = false;
    updateChrome();
    return;
  }
  const next = Math.min(frames.length - 1, Math.max(0, index));
  applyPose(puppet.bones, frames[next]);
  selectedIndex = next;
  indexByCycle[cycle] = next;
  poseDirty = false;
  updateChrome();
}

function declare() {
  pause();
  selectedIndex = declareFrame(doc, cycle, capturePose(puppet.bones));
  indexByCycle[cycle] = selectedIndex;
  poseDirty = false;
  saveLocal();
  paintFrames();
}

function replaceSelected() {
  if (selectedIndex < 0) return;
  pause();
  if (!replaceFrame(doc, cycle, selectedIndex, capturePose(puppet.bones))) return;
  poseDirty = false;
  saveLocal();
  paintFrames();
}

function removeSelected() {
  if (selectedIndex < 0) return;
  pause();
  selectedIndex = deleteFrame(doc, cycle, selectedIndex);
  indexByCycle[cycle] = selectedIndex;
  poseDirty = false;
  if (selectedIndex >= 0) applyPose(puppet.bones, doc.cycles[cycle][selectedIndex]);
  saveLocal();
  paintFrames();
}

function nudge(direction) {
  if (selectedIndex < 0) return;
  pause();
  selectedIndex = moveFrame(doc, cycle, selectedIndex, selectedIndex + direction);
  indexByCycle[cycle] = selectedIndex;
  saveLocal();
  paintFrames();
}

function stepFrame(direction) {
  const count = doc.cycles[cycle].length;
  if (!count) return;
  pause();
  const next = selectedIndex < 0 ? 0 : (selectedIndex + direction + count) % count;
  showStoredFrame(next);
}

function setCycle(next) {
  if (!CYCLES.includes(next) || next === cycle) return;
  pause();
  indexByCycle[cycle] = selectedIndex;
  cycle = next;
  const frames = doc.cycles[cycle];
  let index = indexByCycle[cycle];
  if (index >= frames.length) index = frames.length - 1;
  selectedIndex = index;
  if (selectedIndex >= 0) {
    applyPose(puppet.bones, frames[selectedIndex]);
    poseDirty = false;
  } else {
    poseDirty = true;
  }
  saveLocal();
  paintFrames();
}

function togglePlay() {
  const frames = doc.cycles[cycle];
  if (!frames.length) {
    setStatus(`Declare a frame on ${CYCLE_LABEL[cycle]} before playing.`);
    return;
  }
  if (playing) {
    pause();
    updateChrome();
    return;
  }
  playing = true;
  poseDirty = false;
  const start = selectedIndex >= 0 ? selectedIndex : 0;
  playTime = start / doc.fps;
  updateChrome();
}

function setTool(next) {
  tool = next;
  updateChrome();
}

function applyView() {
  const cp = Math.cos(view.pitch);
  camera.position.set(
    view.target.x + Math.sin(view.yaw) * cp * view.dist,
    view.target.y + Math.sin(view.pitch) * view.dist,
    view.target.z + Math.cos(view.yaw) * cp * view.dist,
  );
  camera.lookAt(view.target);
}

function defaultDist() {
  const aspect = Math.max(camera.aspect || 1, 0.5);
  return THREE.MathUtils.clamp(3.7 / Math.min(aspect, 1.15), 3.6, 6);
}

function resetView() {
  view.target.set(0, puppet.metrics.spineY * 0.7, 0.06);
  view.yaw = 0.78;
  view.pitch = 0.3;
  view.dist = defaultDist();
  applyView();
}

function resize() {
  const rect = stage.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const small = window.innerWidth < 700;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function pick(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(puppet.rig, true);
  for (const hit of hits) {
    const data = hit.object.userData;
    if (data?.role) return { role: data.role, id: data.id, chain: data.chain, point: hit.point.clone() };
  }
  return null;
}

function planeThrough(point) {
  const normal = new THREE.Vector3();
  camera.getWorldDirection(normal);
  return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
}

function pointOnPlane(event, plane) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;
  return hit;
}

function poseLeg(id, point) {
  const prefix = id.replace(/Paw$/, '');
  const root = puppet.bones[`${prefix}Root`];
  const rootPos = root.getWorldPosition(new THREE.Vector3());
  solveLeg(
    root,
    puppet.bones[`${prefix}Knee`],
    puppet.bones[`${prefix}Ankle`],
    puppet.bones[`${prefix}Paw`],
    point,
    legPole(rootPos, prefix),
  );
}

function poseHead(point) {
  const base = puppet.bones.neckBase.getWorldPosition(new THREE.Vector3());
  solveTwoBone(
    puppet.bones.neckBase,
    puppet.bones.neckTop,
    puppet.bones.head,
    point,
    base.add(new THREE.Vector3(0, 0.75, 0.4)),
  );
}

function poseTail(point) {
  solveCcd(
    [puppet.bones.tail1, puppet.bones.tail2, puppet.bones.tail3, puppet.bones.tail4, puppet.bones.tail5],
    puppet.tailTip,
    point,
  );
}

function rotateBone(id, dx, dy) {
  const bone = puppet.bones[id];
  if (!bone) return;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const yaw = new THREE.Quaternion().setFromAxisAngle(up, dx * 0.012);
  const pitch = new THREE.Quaternion().setFromAxisAngle(right, dy * 0.012);
  applyWorldRotation(bone, yaw.multiply(pitch));
}

function moveBone(id, point) {
  const bone = puppet.bones[id];
  if (!bone?.parent) return;
  bone.position.copy(bone.parent.worldToLocal(point.clone()));
}

function pointerPair() {
  const pts = [...pointers.values()];
  if (pts.length < 2) return null;
  return {
    dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
    midX: (pts[0].x + pts[1].x) / 2,
    midY: (pts[0].y + pts[1].y) / 2,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button > 2) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  canvas.setPointerCapture(event.pointerId);
  if (pointers.size >= 2) {
    drag = null;
    const pair = pointerPair();
    pinch = pair && {
      dist: pair.dist,
      midX: pair.midX,
      midY: pair.midY,
      camDist: view.dist,
      target: view.target.clone(),
    };
    return;
  }
  if (event.button === 1 || event.button === 2) {
    drag = { kind: 'pan', x: event.clientX, y: event.clientY };
    return;
  }
  const hit = pick(event);
  if (hit) {
    pause();
    poseDirty = true;
    selected = hit.id;
    if (hit.role === 'ik') drag = { kind: 'ik', id: hit.id, chain: hit.chain, plane: planeThrough(hit.point) };
    else if (tool === 'move') drag = { kind: 'move', id: hit.id, plane: planeThrough(hit.point) };
    else drag = { kind: 'rotate', id: hit.id, x: event.clientX, y: event.clientY };
    updateChrome();
    return;
  }
  drag = { kind: 'orbit', x: event.clientX, y: event.clientY };
});

canvas.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pinch && pointers.size >= 2) {
    const pair = pointerPair();
    if (!pair) return;
    view.dist = THREE.MathUtils.clamp(pinch.camDist * (pinch.dist / pair.dist), 1.15, 9);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const scale = view.dist * 0.0016;
    view.target.copy(pinch.target);
    view.target.addScaledVector(right, -(pair.midX - pinch.midX) * scale);
    view.target.addScaledVector(up, (pair.midY - pinch.midY) * scale);
    applyView();
    return;
  }
  if (!drag) return;
  if (drag.kind === 'orbit') {
    view.yaw -= (event.clientX - drag.x) * 0.008;
    view.pitch = THREE.MathUtils.clamp(view.pitch - (event.clientY - drag.y) * 0.008, -0.15, 1.2);
    drag.x = event.clientX;
    drag.y = event.clientY;
    applyView();
    return;
  }
  if (drag.kind === 'pan') {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const scale = view.dist * 0.0016;
    view.target.addScaledVector(right, -(event.clientX - drag.x) * scale);
    view.target.addScaledVector(up, (event.clientY - drag.y) * scale);
    drag.x = event.clientX;
    drag.y = event.clientY;
    applyView();
    return;
  }
  if (drag.kind === 'rotate') {
    rotateBone(drag.id, event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
    return;
  }
  const point = pointOnPlane(event, drag.plane);
  if (!point) return;
  if (drag.kind === 'move') moveBone(drag.id, point);
  else if (drag.chain === 'leg') poseLeg(drag.id, point);
  else if (drag.chain === 'head') poseHead(point);
  else if (drag.chain === 'tail') poseTail(point);
});

function endPointer(event) {
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) drag = null;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  view.dist = THREE.MathUtils.clamp(view.dist * Math.exp(event.deltaY * 0.0011), 1.15, 9);
  applyView();
}, { passive: false });

cycleSelect.addEventListener('change', () => setCycle(cycleSelect.value));
fpsInput.addEventListener('input', () => {
  doc.fps = clampFps(fpsInput.value);
  saveLocal();
});
fpsInput.addEventListener('change', () => {
  doc.fps = clampFps(fpsInput.value);
  fpsInput.value = String(doc.fps);
  saveLocal();
});
playBtn.addEventListener('click', togglePlay);
declareBtn.addEventListener('click', declare);
replaceBtn.addEventListener('click', replaceSelected);
earlierBtn.addEventListener('click', () => nudge(-1));
laterBtn.addEventListener('click', () => nudge(1));
deleteBtn.addEventListener('click', removeSelected);
resetBtn.addEventListener('click', () => {
  pause();
  applyPose(puppet.bones, puppet.rest);
  poseDirty = true;
  updateChrome();
});
viewBtn.addEventListener('click', resetView);
rotateBtn.addEventListener('click', () => setTool('rotate'));
moveBtn.addEventListener('click', () => setTool('move'));

scrub.addEventListener('input', () => {
  if (!doc.cycles[cycle].length) return;
  pause();
  showStoredFrame(Number(scrub.value));
});

framesEl.addEventListener('click', (event) => {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  const button = event.target.closest('.frame');
  if (!button) return;
  pause();
  showStoredFrame(Number(button.dataset.index));
});

framesEl.addEventListener('pointerdown', (event) => {
  const button = event.target.closest('.frame');
  if (!button || event.button !== 0 || event.pointerType !== 'mouse') return;
  reorder = {
    pointer: event.pointerId,
    index: Number(button.dataset.index),
    x: event.clientX,
    moved: false,
    button,
  };
});

framesEl.addEventListener('pointermove', (event) => {
  if (!reorder || event.pointerId !== reorder.pointer) return;
  const dx = event.clientX - reorder.x;
  if (!reorder.moved && Math.abs(dx) < 8) return;
  reorder.moved = true;
  reorder.button.style.transform = `translateX(${dx}px)`;
  reorder.button.style.zIndex = '2';
});

function finishReorder(event) {
  if (!reorder || event.pointerId !== reorder.pointer) return;
  const dx = event.clientX - reorder.x;
  const moved = reorder.moved;
  const from = reorder.index;
  reorder.button.style.transform = '';
  reorder.button.style.zIndex = '';
  reorder = null;
  if (!moved) return;
  suppressClick = true;
  const shift = Math.round(dx / 56);
  if (shift === 0) return;
  pause();
  selectedIndex = moveFrame(doc, cycle, from, from + shift);
  indexByCycle[cycle] = selectedIndex;
  saveLocal();
  paintFrames();
}

framesEl.addEventListener('pointerup', finishReorder);
framesEl.addEventListener('pointercancel', finishReorder);

exportBtn.addEventListener('click', () => {
  const blob = new Blob([`${JSON.stringify(serializeDocument(doc), null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'dog-cycle.json';
  link.click();
  URL.revokeObjectURL(url);
  setStatus('Downloaded dog-cycle.json. Each cycle stores bone names and local transforms.');
});

importBtn.addEventListener('click', () => importInput.click());
importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  importInput.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    doc = parseDocument(data, puppet.rest);
    for (const id of CYCLES) indexByCycle[id] = doc.cycles[id].length ? 0 : -1;
    if (!CYCLES.includes(cycle)) cycle = 'walk';
    cycleSelect.value = cycle;
    fpsInput.value = String(doc.fps);
    selectedIndex = indexByCycle[cycle];
    playing = false;
    if (selectedIndex >= 0) applyPose(puppet.bones, doc.cycles[cycle][selectedIndex]);
    else applyPose(puppet.bones, puppet.rest);
    poseDirty = false;
    saveLocal();
    paintFrames();
    const total = CYCLES.reduce((sum, id) => sum + doc.cycles[id].length, 0);
    setStatus(`Loaded ${total} frames across idle, walk, run, and sit.`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Could not read that file.', true);
  }
});

document.addEventListener('keydown', (event) => {
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
  if (event.key === ' ') {
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    if (event.shiftKey) nudge(1);
    else stepFrame(1);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    if (event.shiftKey) nudge(-1);
    else stepFrame(-1);
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    removeSelected();
  }
});

new ResizeObserver(() => resize()).observe(stage);
resize();
resetView();
paintFrames();

function tick(now) {
  const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0);
  lastNow = now;
  if (playing) {
    playTime += dt;
    const sample = playbackSample(doc.cycles[cycle], playTime, doc.fps);
    if (sample) {
      applyPose(puppet.bones, sample.pose);
      selectedIndex = sample.index;
      indexByCycle[cycle] = sample.index;
    }
    playBtn.textContent = 'Stop';
    playBtn.setAttribute('aria-pressed', 'true');
    markFrame();
    setStatus(statusText());
  }
  puppet.sync(selected);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
