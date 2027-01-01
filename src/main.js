import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { BRAND } from './brand.js';
import { BUILD_BY_ID, BUILDS, createCoupe, spinWheels } from './car.js';
import { CAR_HANDLING, KART_HANDLING, REAR_PLATE_LAYER, loadGoKart, paintKart } from './kart.js';
import { kartCurbSteerScale, kartUndersteerAmount, stepKartDrive } from './kartDrive.js';
import { CAR_CG, KART_CG, createVehicleCg, stepVehicleCg } from './vehicleCg.js';
import { loadStreetPrelude, STREET_NOSE_YAW } from './prelude.js';
import { applyAvatarConfig, clearKartDriverPose, createAvatar, outdoorFocus, poseKartDriver, updateAvatar } from './avatar.js';
import { collisionRadius, normalizeConfig } from '../shared/avatarConfig.js';
import { normalizeRoomCode } from '../shared/protocol.js';
import { loadAvatarStore, saveAvatarStore } from './avatarStore.js';
import { mountKartCustomiser, mountLook } from './lookUi.js';
import { applyLinkedServer, createRoomClient } from './roomClient.js';
import { mountRoom } from './roomUi.js';
import { createRemoteAvatars } from './remoteAvatars.js';
import { mountPeerCompass } from './peerCompass.js';
import { bounceVehicles, vehicleBumpRadius } from '../shared/vehicleBump.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import { updateOcclusion } from './occlusion.js';
import { createPlacement } from './placement.js';
import { createWorld, nearestItem, resolveCircle, stepCircle } from './world.js';
import {
  cameraOffset,
  COUPE_NOSE_YAW,
  damp,
  forwardFromYaw,
  rightFromYaw,
  yawFromForward,
} from './facing.js';
import { updateDoors } from './home.js';
import { hillHeight, inPit, placeName, surfaceY, zoneAt } from './layout.js';
import { surfaceContactImpulse } from './surfaceDrag.js';
import { createGyro } from './gyro.js';
import { driveDisplayState, enterDriveDisplay, leaveDriveDisplay } from './driveDisplay.js';
import { createWaitingRoom } from './waitingRoom.js';
import { readPlayerName, savePlayerName } from './playerName.js';
import {
  drawSpeedLines,
  kartAtStrokeSpeed,
  speedLineFrameIndex,
  speedLineHold,
} from './speedLines.js';
import {
  createPositionMarker,
  loadPositionFont,
  updatePositionMarker,
} from './positionMarker.js';
import { startLineCenter } from './startLine.js';
import { createLapTimer } from './lapTiming.js';
import { mountLapUi } from './lapUi.js';
import { createTrackBoard } from './trackBoard.js';
import {
  fetchLeaderboard,
  lapMakesBoard,
  storedPlayerName,
  submitLapTime,
} from './leaderboardClient.js';
import { entryForName, formatLapTime } from '../shared/leaderboard.js';
import { BOOT_FILES, createLoadProgress, installLoadTracking, paintLoadProgress } from './loadProgress.js';

const loadProgress = createLoadProgress();
const bootPath = /^\/circuit\/?$/.test(location.pathname) ? '/circuit' : '/';
// Seed known first-visit files before progress is published, including the
// waiting-room meshes. Otherwise finished HTML/JS can pin the bar at 99%.
loadProgress.seed(BOOT_FILES.filter(([id]) => id !== '/' && id !== '/circuit'));
loadProgress.seed([
  ['/assets/waiting/room.glb', 8276],
  ['/assets/waiting/frame.glb', 4028],
  ['/assets/waiting/mirror.glb', 14604],
  ['/assets/waiting/pc.glb', 24264],
  ['/assets/waiting/neon.glb', 3816],
  ['/assets/waiting/button.glb', 15980],
]);
loadProgress.ensure(bootPath, 7533);
installLoadTracking(loadProgress);

const rootStyle = document.documentElement.style;
rootStyle.setProperty('--brand-hash-magenta', BRAND.hashMagenta);
rootStyle.setProperty('--brand-at-cyan', BRAND.atCyan);
rootStyle.setProperty('--brand-bang-green', BRAND.bangGreen);
rootStyle.setProperty('--brand-question-pink', BRAND.questionPink);
rootStyle.setProperty('--brand-figure-gold', BRAND.figureGold);
rootStyle.setProperty('--brand-wordmark-black', BRAND.wordmarkBlack);

const hudMark = document.querySelector('.hud-mark');
const hudWordmark = document.querySelector('.hud-wordmark');
if (hudMark) hudMark.src = BRAND.logos.markDark;
if (hudWordmark) hudWordmark.src = BRAND.logos.wordmark;

const gyroPrompt = document.getElementById('gyro-prompt');
function syncGyroPrompt() {
  if (!gyroPrompt) return;
  const driving = document.body.dataset.mode === 'drive';
  gyroPrompt.hidden = !driving;
  if (!driving) return;
  const active = Boolean(gyro.state.active);
  gyroPrompt.textContent = active ? 'Motion off' : 'Motion control';
  gyroPrompt.setAttribute('aria-pressed', active ? 'true' : 'false');
  gyroPrompt.setAttribute('aria-label', active ? 'Disable motion control' : 'Motion control');
}
const gyro = createGyro(syncGyroPrompt);
syncGyroPrompt();
// iPhone Safari grants motion permission only from a click, touchend, or
// pointerup. A touch pointerdown is not a user activation, so the request
// made there fails and tilt steering never starts.
gyroPrompt?.addEventListener('click', (event) => {
  event.stopPropagation();
  if (gyro.state.active) {
    gyro.disable();
    syncGyroPrompt();
    return;
  }
  gyro.requestFromTap().finally(syncGyroPrompt);
});
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'Space' || event.code === 'KeyE') beginDriveDisplayFromGesture();
});
document.getElementById('btn-a')?.addEventListener('pointerdown', () => {
  beginDriveDisplayFromGesture();
});

const canvas = document.getElementById('scene');
const speedLines = document.getElementById('speed-lines');
const speedLineCtx = speedLines?.getContext('2d') || null;
let speedLineStartedAt = 0;
let speedLineFullSince = 0;
let speedLineDrawnFrame = -1;
let speedLineDrawnSize = '';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
if (!renderer.getContext()) {
  document.getElementById('webgl-error').hidden = false;
  throw new Error('WebGL unavailable');
}

const smallScreen = window.innerWidth < 700;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, smallScreen ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = makeSkyTexture();
scene.fog = new THREE.Fog(new THREE.Color(BRAND.skyHorizon), 55, 700);

const FOOT_FOV = 50;
const DRIVE_FOV = 64;
const DRIVE_FOV_SPEED = 8;
const DRIVE_PITCH = 0.30;
const FOOT_ZOOM_MIN = 2.3;
const DRIVE_ZOOM_MIN = 3.8;
const DRIVE_DIST = 5.5;

const camera = new THREE.PerspectiveCamera(FOOT_FOV, window.innerWidth / window.innerHeight, 0.1, 1400);

const hemi = new THREE.HemisphereLight(BRAND.skyTop, '#c9b07a', 0.7);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#fff4e0', 1.35);
sun.position.set(28, 46, 18);
sun.castShadow = true;
const shadowSize = smallScreen ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

const fill = new THREE.DirectionalLight(BRAND.atCyan, 0.22);
fill.position.set(-6, 4, -4);
scene.add(fill);

function pendingWorld() {
  return {
    solids: [],
    doors: [],
    markers: [],
    items: [],
    karts: [],
    carSolid: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, active: true, tall: false },
    trackSurfaces: [],
    whenReady: new Promise(() => {}),
    updatePartKit() {},
    cameraBlocked() {
      return false;
    },
  };
}
let world = pendingWorld();
const surfaceRay = new THREE.Raycaster();
const surfaceOrigin = new THREE.Vector3();
const surfaceDown = new THREE.Vector3(0, -1, 0);
const surfaceNormal = new THREE.Vector3();

const storedLook = loadAvatarStore();
let avatarConfig = storedLook.config;
let avatarSaved = storedLook.hasSave;
let backupDismissed = storedLook.backupDismissed;
const avatar = createAvatar(avatarConfig);
// /circuit opens on foot beside the pit karts. The plain site URL still
// starts in the garage. ?room= is unchanged and works on both paths.
const circuitSpawn = /^\/circuit\/?$/.test(location.pathname);
const spawn = circuitSpawn ? { x: 207.5, z: 178.8 } : { x: 3.2, z: 4.4 };
const waitingRoom = createWaitingRoom(scene);
let waiting = true;
avatar.position.set(waitingRoom.spawn.x, 0.02, waitingRoom.spawn.z);
scene.add(avatar);
syncWaitingVisibility();

const carRig = new THREE.Group();
carRig.name = 'carRig';
carRig.position.set(0, 0, -2.2);
carRig.rotation.order = 'YXZ';
scene.add(carRig);

const carBody = new THREE.Group();
carBody.name = 'private-car';
carBody.userData.vehicleKind = 'car';
carBody.userData.parkYaw = 0;
const cars = {};
for (const build of BUILDS) {
  const group = createCoupe(build);
  group.rotation.y = build.id === 'street' ? STREET_NOSE_YAW : COUPE_NOSE_YAW;
  group.visible = build.id === 'street';
  carBody.add(group);
  cars[build.id] = group;
}
carRig.add(carBody);
carRig.userData.activeMesh = carBody;
const loadingScreen = document.getElementById('loading-screen');
const loadingFill = document.getElementById('loading-fill');
const loadingPercent = document.getElementById('loading-percent');
const loadingLabel = document.getElementById('loading-label');
function paintLoading(label) {
  paintLoadProgress(loadProgress, {
    fill: loadingFill,
    percent: loadingPercent,
    label: loadingLabel,
    labelText: label,
  });
  if (!loadProgress.finished) waitingRoom.setProgress(loadProgress.ratio());
}

function setLoadingProgress(_stage, label) {
  paintLoading(label);
}

loadProgress.onChange(() => {
  if (loadProgress.finished) return;
  paintLoading();
});

function revealWorld() {
  loadProgress.markFinished();
  paintLoading('Ready');
  // Loading finishing does not leave the waiting room. The player may still
  // be customising, so the red button is what exits.
  waitingRoom.setProgress(1);
  if (loadingScreen) loadingScreen.hidden = true;
}

if (loadingScreen) loadingScreen.hidden = true;
waitingRoom.setProgress(0);

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function bootLevel() {
  try {
    await waitingRoom.ready;
  } catch (error) {
    console.error('Waiting room failed to load', error);
  }
  await nextFrame();
  await nextFrame();
  world = await createWorld(scene, renderer.capabilities.getMaxAnisotropy(), (stage) => {
    const labels = {
      ground: 'Ground ready',
      grass: 'Grass ready',
      city: 'City ready',
      cad: 'Track ready',
      curbs: 'Curbs ready',
    };
    setLoadingProgress(stage, labels[stage] || 'Loading the world');
  });
  world.updatePartKit(BUILD_BY_ID.street);
  if (world.karts[0]?.mesh) paintKart(world.karts[0].mesh, avatarConfig.kartColor, avatarConfig);
  trackBoard = createTrackBoard(scene, world.solids);
  syncWaitingVisibility();
  const streetReady = loadStreetPrelude();
  const kartReady = loadGoKart();
  await Promise.allSettled([
    (world.whenReady || Promise.resolve()).then(() => setLoadingProgress('cad', 'Track ready')),
    kartReady.then(() => setLoadingProgress('kart', 'Karts ready')),
    streetReady.then(() => setLoadingProgress('cars', 'Cars ready')),
  ]);
  revealWorld();
  worldRevealed = true;
  revealLapBoard();
}

const state = {
  mode: 'foot',
  visualId: 'street',
  equippedId: null,
  selectedId: 'street',
  vehicle: 'car',
  rideId: '',
  driveYaw: 0,
  speed: 0,
  lateral: 0,
  yawRate: 0,
  travel: 0,
  kartSteer: 0,
  driveSteer: 0,
  rearSlip: 0,
  rest: null,
};

const startAimX = 0;
const startAimZ = 1;
avatar.rotation.y = yawFromForward(startAimX, startAimZ);

const cam = {
  yaw: avatar.rotation.y,
  pitch: 0.42,
  dist: 6.4,
  driveDist: DRIVE_DIST,
  fov: FOOT_FOV,
  focusLift: outdoorFocus(avatarConfig.sliders.height),
  lookYaw: 0,
  lookPitch: 0,
  lookUntil: 0,
  firstPerson: false,
};

const input = createInput();
const ui = createUI();
const editorPage = document.body.dataset.page === 'furnish';
const placement = createPlacement({
  editor: editorPage,
  scene,
  camera,
  canvas,
  ui,
  getMode: () => state.mode,
  setMode: (mode) => {
    state.mode = mode;
    ui.setMode(mode);
    input.setSuppressLook(mode === 'place');
  },
});

let kartCustomiser = null;

function editAvatar(next, meta = {}) {
  const previous = avatarConfig;
  avatarConfig = normalizeConfig(next);
  applyAvatarConfig(avatar, avatarConfig);
  const personalKart = world.karts?.[0]?.mesh;
  if (personalKart) paintKart(personalKart, avatarConfig.kartColor, avatarConfig);
  avatarSaved = true;
  saveAvatarStore(avatarConfig, backupDismissed);
  if (meta.network) void room.publish(previous, avatarConfig);
  look?.sync(avatarConfig);
  kartCustomiser?.refresh();
}

const remotes = createRemoteAvatars(scene, {
  onNeed(id, hash) {
    room.notePeerHash(id, hash);
  },
});

function syncRoomPanel(open = false) {
  roomPanel.setRoom({
    nextCode: room.code(),
    nextConnected: roomStatus.connected,
    nextConnecting: roomStatus.connecting,
    nextOthers: remotes.count(),
    open,
  });
}

const roomStatus = { connecting: false, connected: false };
const lastMove = { x: 0, z: 0 };
const peerCompass = mountPeerCompass();
const room = createRoomClient({
  getPose() {
    const driving = state.mode === 'drive';
    const actor = driving ? carRig : avatar;
    const heading = driving ? state.driveYaw : avatar.rotation.y;
    const forward = forwardFromYaw(heading);
    const side = rightFromYaw(heading);
    const vx = driving ? forward.x * state.speed + side.x * state.lateral : lastMove.x;
    const vz = driving ? forward.z * state.speed + side.z * state.lateral : lastMove.z;
    return {
      x: actor.position.x,
      y: actor.position.y,
      z: actor.position.z,
      yaw: heading,
      speed: driving ? Math.abs(state.speed) : motionSpeed,
      sitting: state.mode === 'rest' || driving,
      vx,
      vz,
      ride: driving ? state.vehicle : '',
      rideId: driving ? state.rideId : '',
    };
  },
  getConfig: () => avatarConfig,
  onStatus(patch) {
    roomStatus.connecting = Boolean(patch.connecting);
    roomStatus.connected = Boolean(patch.connected);
    syncRoomPanel(patch.connecting || patch.connected);
  },
  onEvent(message) {
    if (message.t === 'welcome') {
      remotes.welcome(message.peers || []);
      syncRoomPanel(true);
      ui.toast(remotes.count() ? 'Joined. They can see your look.' : 'Room ready. Share the code.');
      return;
    }
    if (message.t === 'joined') {
      remotes.upsert(message);
      syncRoomPanel();
      return;
    }
    if (message.t === 'left') {
      remotes.remove(message.id);
      syncRoomPanel();
      return;
    }
    if (message.t === 'pose') {
      remotes.pose(message);
      return;
    }
    if (message.t === 'delta') {
      void remotes.delta(message);
      return;
    }
    if (message.t === 'config') {
      void remotes.config(message);
      return;
    }
    if (message.t === 'cleared') {
      remotes.clear();
      remoteRideMemory.clear();
      syncRemoteParkedVehicles();
      roomPanel.setRoom({ nextCode: '', nextConnected: false, nextConnecting: false, nextOthers: 0 });
      return;
    }
    if (message.t === 'error') ui.toast(message.message || 'Room problem.');
  },
});

const look = mountLook({
  initial: avatarConfig,
  hasSave: avatarSaved,
  backupDismissed,
  onEdit: editAvatar,
  onDismissBackup() {
    backupDismissed = true;
    if (avatarSaved) saveAvatarStore(avatarConfig, true);
  },
  onToast: (text) => ui.toast(text),
});

const kartCustomiserHost = document.getElementById('kart-customiser');
if (kartCustomiserHost) {
  kartCustomiser = mountKartCustomiser(kartCustomiserHost, {
    getConfig: () => avatarConfig,
    onChange(patch) {
      editAvatar({ ...avatarConfig, ...patch }, { network: true });
    },
  });
}

document.getElementById('kart-drive')?.addEventListener('click', () => {
  const mesh = pendingKartMesh || world.karts[0]?.mesh;
  closeKartBay();
  // The graphics widget stays in portrait. Driving rotation starts here.
  enterDriveDisplay();
  if (mesh) driveVehicle(mesh, 'kart');
});
document.getElementById('kart-close')?.addEventListener('click', () => {
  closeKartBay();
});

const roomPanel = mountRoom({
  onCreate: () => void room.create(),
  onJoin: (code) => void room.join(code),
  onLeave: () => room.leave(),
  onToast: (text) => ui.toast(text),
});
// Keep Look and Room inside the stage so the landscape hold rotates them
// with the rest of the page buttons.
const appRoot = document.getElementById('app');
for (const button of document.querySelectorAll('.look-toggle, .room-toggle')) appRoot.append(button);

const previewHost = (() => {
  const host = location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');
})();
const pageParams = new URLSearchParams(location.search);
const topDownReview = previewHost && Boolean(pageParams.get('topdown'));
let positionFont = null;
let worldRevealed = false;
let charmPlace = null;
let boardEntries = [];
let boardShared = false;
const lapTimer = createLapTimer();
const localMarker = new THREE.Group();
localMarker.name = 'local-position-marker';
scene.add(localMarker);

function fillLocalMarker() {
  while (localMarker.children.length) {
    const child = localMarker.children[0];
    localMarker.remove(child);
  }
  if (!charmPlace) return;
  localMarker.add(createPositionMarker(charmPlace, positionFont));
}

function setCharmPlace(next) {
  charmPlace = next || null;
  fillLocalMarker();
}

async function refreshBoard() {
  const board = await fetchLeaderboard();
  boardEntries = board.entries;
  boardShared = board.shared;
  trackBoard.setEntries(boardEntries);
  return board;
}

let trackBoard = {
  setEntries() {},
};

const lapUi = mountLapUi();

function revealLapBoard() {
  if (!worldRevealed) return;
  void refreshBoard();
}

let lastBoardPoll = 0;
function pollLapBoard(now) {
  if (!worldRevealed) return;
  const onCircuit = circuitSpawn || zoneAt(avatar.position.x, avatar.position.z) === 'circuit';
  if (!onCircuit) return;
  if (now - lastBoardPoll < 8000) return;
  lastBoardPoll = now;
  void refreshBoard();
}

async function onLapCompleted(lapMs) {
  await refreshBoard();
  const name = storedPlayerName();
  const held = name ? entryForName(boardEntries, name) : null;
  if (!name) {
    if (held) setCharmPlace(held.rank);
    else setCharmPlace(null);
    ui.toast(`Lap ${formatLapTime(lapMs)} was not posted. No participation name is stored.`, { low: true });
    return;
  }
  if (!lapMakesBoard(boardEntries, name, lapMs)) {
    if (held) setCharmPlace(held.rank);
    else setCharmPlace(null);
    ui.toast(`Lap ${formatLapTime(lapMs)}: no new board place.`, { low: true });
    return;
  }
  const result = await submitLapTime({ name, timeMs: lapMs });
  if (result.entries) {
    boardEntries = result.entries;
    boardShared = result.shared;
    trackBoard.setEntries(boardEntries);
  }
  if (!result.ok) {
    const again = entryForName(boardEntries, name);
    setCharmPlace(again?.rank || null);
    ui.toast(result.reason || 'That lap was not posted.', { low: true });
    return;
  }
  setCharmPlace(result.rank);
  ui.toast(`${name} is ${result.rank} on the lap board.`, { low: true });
}

void loadPositionFont().then((font) => {
  positionFont = font;
  fillLocalMarker();
});

if (worldRevealed) revealLapBoard();
if (topDownReview) scene.fog = null;

applyLinkedServer();
const linkedRoom = normalizeRoomCode(new URLSearchParams(location.search).get('room') || '');
if (linkedRoom) {
  roomPanel.fillCode(linkedRoom);
  void room.join(linkedRoom);
}

ui.setMode('foot');
ui.setZone('Garage');

class RearPlatePass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const previousMask = this.camera.layers.mask;
    const previousAutoClear = renderer.autoClear;
    const previousBackground = this.scene.background;
    const previousFog = this.scene.fog;
    this.camera.layers.set(REAR_PLATE_LAYER);
    this.scene.background = null;
    this.scene.fog = null;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.render(this.scene, this.camera);
    this.scene.background = previousBackground;
    this.scene.fog = previousFog;
    renderer.autoClear = previousAutoClear;
    this.camera.layers.mask = previousMask;
  }
}

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.18,
  0.35,
  0.85,
);
composer.addPass(bloomPass);
// Draw the rear plate after bloom, against the scene depth, so its white
// border and invert plate stay flat instead of blooming into the letters.
composer.addPass(new RearPlatePass(scene, camera));
composer.addPass(new OutputPass());
composer.setPixelRatio(renderer.getPixelRatio());

// Narrow rooms in the house are under a metre wide. 0.28 m still
// clears the default body and fits the toilet and the bedroom passage.
// Girth scales that radius, and the slider cap stays inside the 0.78 m doors.
function avatarRadius() {
  return collisionRadius(avatarConfig);
}
let motionSpeed = 0;
const _lookTarget = new THREE.Vector3();
let currentItem = null;
const clock = new THREE.Clock();

function willEnterVehicle(item) {
  if (!item) return false;
  // A pit kart opens the graphics widget. That phase stays in portrait,
  // so the driving rotation waits until Drive is chosen.
  if (item.kind === 'kart') return !inPit(avatar.position.x, avatar.position.z);
  if (item.kind !== 'car') return false;
  const parkedAway = state.vehicle !== 'car';
  return Boolean(state.equippedId || parkedAway);
}

function beginDriveDisplayFromGesture() {
  if (state.mode === 'foot' && willEnterVehicle(currentItem)) {
    enterDriveDisplay();
  }
}

ui.onPrompt = () => {
  if (state.mode === 'rest') standUp();
  else if (state.mode === 'foot' && currentItem) {
    beginDriveDisplayFromGesture();
    useItem(currentItem);
  }
};
ui.onSelect = (id) => {
  state.selectedId = id;
  showBuild(id);
  ui.selectBuild(id, state.equippedId);
};
ui.onEquip = () => equip(state.selectedId || 'street');
ui.onMenuClose = () => closeMenu();
ui.onExitCar = () => {
  if (state.mode === 'drive') exitCar();
};
ui.onSheetClose = () => closeSheet();
if (nameGateActive()) openNameGate();

const logoMenu = document.getElementById('logo-menu');
function setLogoMenu(open) {
  document.body.classList.toggle('logo-menu-open', open);
  logoMenu?.setAttribute('aria-expanded', open ? 'true' : 'false');
}
logoMenu?.addEventListener('click', () => {
  setLogoMenu(!document.body.classList.contains('logo-menu-open'));
});
document.addEventListener('click', (event) => {
  if (!document.body.classList.contains('logo-menu-open')) return;
  if (event.target.closest?.('#map-toggle, #hint-help, .look-toggle, .room-toggle')) setLogoMenu(false);
});

const mapPanel = document.getElementById('map-panel');
const mapToggle = document.getElementById('map-toggle');

function setMapOpen(open) {
  if (open && nameGateActive()) return;
  mapPanel.hidden = !open;
  mapToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

mapToggle.addEventListener('click', () => setMapOpen(mapPanel.hidden));
document.getElementById('map-close').addEventListener('click', () => setMapOpen(false));

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM') setMapOpen(mapPanel.hidden);
  if (event.code !== 'Escape') return;
  setMapOpen(false);
  look.close();
  roomPanel.close();
  if (state.mode === 'place') placement.exit();
  else if (state.mode === 'menu') closeMenu();
  else if (state.mode === 'inspect') closeSheet();
});

document.getElementById('app').addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

function showBuild(id) {
  state.visualId = id;
  for (const [key, group] of Object.entries(cars)) group.visible = key === id;
  world.updatePartKit(BUILD_BY_ID[id]);
}

function openMenu() {
  state.selectedId = state.equippedId || state.visualId || 'street';
  showBuild(state.selectedId);
  ui.selectBuild(state.selectedId, state.equippedId);
  state.mode = 'menu';
  ui.openMenu();
  ui.setMode('menu');
  ui.setPrompt(null);
}

function closeMenu() {
  showBuild(state.equippedId || 'street');
  ui.closeMenu();
  state.mode = 'foot';
  ui.setMode('foot');
}

function nameGateActive() {
  return waiting && !readPlayerName();
}

function closeSheet() {
  if (nameGateActive()) {
    openNameGate();
    return;
  }
  ui.closeSheet();
  if (state.mode === 'inspect') {
    state.mode = 'foot';
    ui.setMode('foot');
  }
}

function equip(id) {
  state.equippedId = id;
  state.selectedId = id;
  showBuild(id);
  ui.closeMenu();
  ui.closeSheet();
  state.mode = 'foot';
  ui.setMode('foot');
  ui.toast(`${BUILD_BY_ID[id].name} build equipped.`);
  ui.hideHint();
}

function syncWaitingVisibility() {
  for (const child of scene.children) {
    if (child === avatar || child.name === 'waiting-room' || child.isLight) continue;
    if (waiting) {
      if (child.userData.waitingWasVisible == null) child.userData.waitingWasVisible = child.visible;
      child.visible = false;
    } else if (child.userData.waitingWasVisible != null) {
      child.visible = child.userData.waitingWasVisible;
      delete child.userData.waitingWasVisible;
    }
  }
}

const GARAGE_SPAWN = { x: 3.2, z: 4.4 };
const CIRCUIT_SPAWN = { x: 207.5, z: 178.8 };

function openNameEntrySheet({ required }) {
  state.mode = 'inspect';
  ui.setMode('inspect');
  ui.openNameEntry({
    name: waitingRoom.playerName() || readPlayerName(),
    required,
    onSave(value) {
      const saved = savePlayerName(value);
      if (!saved.ok) return saved;
      waitingRoom.setPlayerName(saved.name);
      closeSheet();
      ui.toast(`Name saved: ${saved.name}`);
      return saved;
    },
  });
}

function openNameGate() {
  openNameEntrySheet({ required: true });
}

function openNameBooth() {
  openNameEntrySheet({ required: false });
}

function leaveWaitingRoom(destination) {
  if (!waitingRoom.isLoaded()) {
    ui.toast('Still loading');
    return;
  }
  waiting = false;
  waitingRoom.hide();
  syncWaitingVisibility();
  const dest = destination === 'circuit' ? CIRCUIT_SPAWN : GARAGE_SPAWN;
  avatar.position.set(dest.x, surfaceY(dest.x, dest.z), dest.z);
  cam.yaw = avatar.rotation.y;
}

function useItem(item) {
  ui.hideHint();
  if (waiting) {
    if (item.id === 'booth') openNameBooth();
    else if (item.id === 'look') look.open();
    else if (item.id === 'room') roomPanel.open();
    else if (item.id === 'garage') leaveWaitingRoom('garage');
    else if (item.id === 'circuit') leaveWaitingRoom('circuit');
    return;
  }
  if (item.kind === 'menu') {
    openMenu();
    return;
  }
  if (item.kind === 'car') {
    const parkedAway = state.vehicle !== 'car';
    if (!state.equippedId && !parkedAway) openMenu();
    else {
      if (!state.equippedId) {
        state.equippedId = 'street';
        state.selectedId = 'street';
      }
      driveVehicle(carBody, 'car');
    }
    return;
  }
  if (item.kind === 'kart') {
    if (inPit(avatar.position.x, avatar.position.z)) openKartBay(item.mesh);
    else driveVehicle(item.mesh, 'kart');
    return;
  }
  if (item.kind === 'rest') {
    startRest(item);
    return;
  }
  if (item.kind === 'inspect') {
    state.mode = 'inspect';
    ui.setMode('inspect');
    ui.openSheet({
      title: item.title,
      paragraphs: item.paragraphs,
      actions: [{ label: 'Close', primary: true, onClick: closeSheet }],
    });
    return;
  }
  if (item.kind === 'build') {
    const build = BUILD_BY_ID[item.buildId];
    state.mode = 'inspect';
    ui.setMode('inspect');
    ui.openSheet({
      title: build.name,
      paragraphs: [
        build.tag,
        `Body — ${build.parts.body}`,
        `Suspension — ${build.parts.suspension}`,
        `Tires — ${build.parts.tires}`,
        `Aero — ${build.parts.aero}`,
        `Engine — ${build.parts.engine}`,
      ],
      stats: build.stats,
      actions: [
        { label: 'Equip this build', primary: true, onClick: () => equip(build.id) },
        {
          label: 'Open pre-battle',
          onClick: () => {
            closeSheet();
            openMenu();
          },
        },
        { label: 'Close', onClick: closeSheet },
      ],
    });
  }
}

function startRest(item) {
  state.mode = 'rest';
  state.rest = item;
  const ground = surfaceY(item.sit.x, item.sit.z);
  avatar.position.set(item.sit.x, ground + (item.sit.y || 0), item.sit.z);
  avatar.rotation.y = item.sit.yaw;
  ui.setMode('rest');
  ui.toast('Resting between builds.');
  ui.hideHint();
}

function standUp() {
  const item = state.rest;
  state.rest = null;
  state.mode = 'foot';
  const x = item?.stand?.x ?? avatar.position.x;
  const z = item?.stand?.z ?? avatar.position.z + 1.2;
  const solved = resolveCircle(x, z, avatarRadius(), world.solids);
  avatar.position.set(solved.x, surfaceY(solved.x, solved.z), solved.z);
  ui.setMode('foot');
}

const vehiclePoint = new THREE.Vector3();

function parkActiveMesh() {
  const mesh = carRig.userData.activeMesh;
  if (!mesh) return;
  mesh.getWorldPosition(vehiclePoint);
  mesh.userData.parkYaw = state.driveYaw;
  scene.add(mesh);
  mesh.position.set(vehiclePoint.x, vehiclePoint.y, vehiclePoint.z);
  mesh.rotation.set(0, state.driveYaw, 0);
  carRig.userData.activeMesh = null;
}

function mountMesh(mesh) {
  if (carRig.userData.activeMesh === mesh) return;
  parkActiveMesh();
  mesh.getWorldPosition(vehiclePoint);
  const yaw = mesh.userData.parkYaw ?? mesh.rotation.y;
  carRig.position.set(vehiclePoint.x, 0, vehiclePoint.z);
  carRig.rotation.set(0, yaw, 0);
  carRig.add(mesh);
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  carRig.userData.activeMesh = mesh;
  state.driveYaw = yaw;
}

const kartGrip = new THREE.Vector3();
const kartGripLocal = new THREE.Vector3();
// The standing rig is taller than the kart, so the seated driver is fitted
// to the cockpit. Walking scale comes back from the saved look.
const KART_DRIVER_FIT = 0.5;

function restoreAvatarScale() {
  applyAvatarConfig(avatar, avatarConfig);
}

function seatKartDriver(steer) {
  const kart = carRig.userData.activeMesh;
  const wheel = kart?.userData.steerWheel;
  const fit = KART_DRIVER_FIT;
  avatar.scale.set(
    avatarConfig.sliders.girth * fit,
    (avatarConfig.sliders.height / 1.75) * fit,
    avatarConfig.sliders.girth * fit,
  );
  // Sit in this kart's own seat. Nose is local −Z.
  const seat = kart?.userData.seat;
  if (seat) kartGripLocal.copy(seat);
  else kartGripLocal.set(0, 0.12, 0.18);
  kart.localToWorld(kartGrip.copy(kartGripLocal));
  avatar.position.copy(kartGrip);
  avatar.rotation.set(carRig.rotation.x, state.driveYaw, carRig.rotation.z);
  avatar.updateWorldMatrix(true, false);

  const turn = Math.max(-1, Math.min(1, steer)) * (Math.PI / 2);
  // Steer spins the rim in its own plane. Positive steer is a right turn,
  // and the top of the wheel follows that way. The column stays put.
  if (wheel && kart.userData.steerRest) {
    wheel.quaternion.copy(kart.userData.steerRest);
    wheel.rotateZ(turn);
  }

  const grips = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  if (wheel) {
    wheel.updateWorldMatrix(true, false);
    const grip = kart.userData.grip || 0.12;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      // Driver's left is local −X. The grip rides the tilted rim.
      wheel.localToWorld(grips[side].set(sign * grip, 0, 0));
      avatar.worldToLocal(grips[side]);
    }
  }
  poseKartDriver(avatar, steer, grips);
}

function setDriverHeadVisible(visible) {
  if (avatar.userData.headMesh) avatar.userData.headMesh.visible = visible;
}

const _eye = new THREE.Vector3();
const _look = new THREE.Vector3();

function placeFirstPersonCamera() {
  const driving = state.mode === 'drive';
  const karting = driving && state.vehicle === 'kart';
  setDriverHeadVisible(false);
  if (!driving) {
    const head = avatar.userData.headMesh;
    if (head) head.getWorldPosition(_eye);
    else _eye.set(avatar.position.x, avatar.position.y + (avatar.userData.standingHeight || 1.75) * 0.92, avatar.position.z);
    const ahead = forwardFromYaw(cam.yaw + cam.lookYaw);
    camera.position.copy(_eye);
    _look.set(_eye.x + ahead.x * 8, _eye.y + cam.lookPitch * -2, _eye.z + ahead.z * 8);
    camera.lookAt(_look);
    _lookTarget.copy(_look);
  } else if (karting) {
    const head = avatar.userData.headMesh;
    if (head) head.getWorldPosition(_eye);
    else _eye.set(carRig.position.x, carRig.position.y + 0.72, carRig.position.z);
    const ahead = forwardFromYaw(state.driveYaw + cam.lookYaw);
    camera.position.copy(_eye);
    _look.set(_eye.x + ahead.x * 10, _eye.y - 0.05 + cam.lookPitch * -2, _eye.z + ahead.z * 10);
    camera.lookAt(_look);
    _lookTarget.copy(_look);
    if (gyro.state.active) camera.rotateZ(gyro.state.roll);
  } else {
    const spec = cars[state.visualId].userData.spec;
    const ahead = forwardFromYaw(state.driveYaw + cam.lookYaw);
    // Bonnet view: just behind the nose, above the hood, looking down the road.
    camera.position.set(
      carRig.position.x + ahead.x * spec.halfL * 0.42,
      carRig.position.y + 1.02,
      carRig.position.z + ahead.z * spec.halfL * 0.42,
    );
    _look.set(
      camera.position.x + ahead.x * 12,
      camera.position.y - 0.15 + cam.lookPitch * -2,
      camera.position.z + ahead.z * 12,
    );
    camera.lookAt(_look);
    _lookTarget.copy(_look);
    if (gyro.state.active) camera.rotateZ(gyro.state.roll);
  }
  const targetFov = driving ? DRIVE_FOV : FOOT_FOV;
  if (Math.abs(camera.fov - targetFov) > 0.02) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }
  cam.fov = targetFov;
}

function driveVehicle(mesh, kind) {
  mountMesh(mesh);
  state.vehicle = kind;
  mesh.visible = true;
  if (kind === 'car') carBody.visible = true;
  state.rideId = kind === 'kart'
    ? 'personal'
    : (state.equippedId || state.visualId || 'street');
  state.mode = 'drive';
  state.speed = 0;
  state.lateral = 0;
  state.yawRate = 0;
  state.rearSlip = 0;
  state.cg = createVehicleCg(kind === 'kart' ? KART_CG : CAR_CG);
  // The coupe stays driverless. A kart shows the player in the seat.
  avatar.visible = kind === 'kart';
  state.kartSteer = 0;
  if (kind === 'kart') seatKartDriver(0);
  else {
    clearKartDriverPose(avatar);
    restoreAvatarScale();
  }
  cam.firstPerson = false;
  // The press that entered the vehicle is also the throttle button. Clear it
  // so the kart or car stays still until the player presses A again.
  input.releaseButtons();
  input.setDriveWheel(true);
  ui.setMode('drive');
  syncGyroPrompt();
  ui.setPrompt(null);
  ui.hideHint();
  ui.toast(kind === 'kart' ? 'Go-kart' : 'Coupe');
  lapTimer.reset();
}

function exitCar() {
  const spec = (state.vehicle === 'kart' ? carRig.userData.activeMesh : cars[state.visualId]).userData.spec;
  const right = rightFromYaw(state.driveYaw);
  const rx = right.x;
  const rz = right.z;
  const solved = resolveCircle(
    carRig.position.x + rx * (spec.halfW + 0.9),
    carRig.position.z + rz * (spec.halfW + 0.9),
    avatarRadius(),
    world.solids,
  );
  avatar.position.set(solved.x, surfaceY(solved.x, solved.z), solved.z);
  avatar.visible = true;
  setDriverHeadVisible(true);
  cam.firstPerson = false;
  input.setDriveWheel(false);
  leaveDriveDisplay();
  state.kartSteer = 0;
  clearKartDriverPose(avatar);
  restoreAvatarScale();
  const parked = carRig.userData.activeMesh;
  const parkedWheel = parked?.userData?.steerWheel;
  if (parkedWheel && parked.userData.steerRest) parkedWheel.quaternion.copy(parked.userData.steerRest);
  const faceX = carRig.position.x - solved.x;
  const faceZ = carRig.position.z - solved.z;
  avatar.rotation.y = yawFromForward(faceX, faceZ);
  cam.yaw = avatar.rotation.y;
  state.speed = 0;
  state.lateral = 0;
  state.yawRate = 0;
  state.mode = 'foot';
  state.rideId = '';
  ui.setMode('foot');
  syncGyroPrompt();
  lapTimer.reset();
}

function sampleSurfaceContacts(x, z, y, patches, vx, vz, yawRate) {
  const targets = world.trackSurfaces;
  if (!targets?.length) return [];
  const contacts = [];
  const axles = ['front', 'front', 'rear', 'rear'];
  const sides = [1, -1, 1, -1];
  for (let i = 0; i < patches.length; i += 1) {
    const [dx, dz] = patches[i];
    surfaceOrigin.set(x + dx, y + 2.4, z + dz);
    surfaceRay.set(surfaceOrigin, surfaceDown);
    surfaceRay.far = 4.2;
    const hits = surfaceRay.intersectObjects(targets, true);
    const hit = hits[0];
    const kind = hit?.object?.userData?.driveSurface;
    if (kind !== 'curb' && kind !== 'grass') continue;
    const faceNormal = hit.face?.normal;
    if (!faceNormal) continue;
    surfaceNormal.copy(faceNormal).transformDirection(hit.object.matrixWorld);
    contacts.push({
      surface: kind,
      axle: axles[i] || 'rear',
      side: sides[i] || 1,
      nx: surfaceNormal.x,
      ny: surfaceNormal.y,
      nz: surfaceNormal.z,
      vx: vx + yawRate * dz,
      vz: vz - yawRate * dx,
      px: x + dx,
      pz: z + dz,
    });
  }
  return contacts;
}

function driveMax(build, zone) {
  const base = 11 + (build.stats.power / 100) * 24;
  let speed = base;
  if (zone === 'offroad') speed = base * (0.38 + build.stats.offroad / 140);
  else if (zone === 'circuit') speed = base * (0.92 + build.stats.aero / 320 + build.stats.grip / 500);
  else if (zone === 'city' && build.id === 'street') speed = base * 1.08;
  return Math.min(38, speed);
}

function footprint(mesh, spec, yaw) {
  mesh.getWorldPosition(vehiclePoint);
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  const hx = spec.halfW * c + spec.halfL * s;
  const hz = spec.halfW * s + spec.halfL * c;
  return {
    minX: vehiclePoint.x - hx,
    maxX: vehiclePoint.x + hx,
    minZ: vehiclePoint.z - hz,
    maxZ: vehiclePoint.z + hz,
  };
}

const remoteRideMemory = new Map();

function localDrivingKart(kart) {
  return state.mode === 'drive' && state.vehicle === 'kart' && carRig.userData.activeMesh === kart.mesh;
}

function localDrivingCar() {
  return state.mode === 'drive' && state.vehicle === 'car';
}

function parkSharedVehicle(claim) {
  if (claim?.ride !== 'car' || localDrivingCar()) return;
  carBody.position.set(claim.x, 0, claim.z);
  carBody.rotation.set(0, claim.yaw || 0, 0);
  carBody.userData.parkYaw = claim.yaw || 0;
  carBody.visible = true;
  carRig.position.set(claim.x, 0, claim.z);
  const carItem = world.items.find((item) => item.id === 'car');
  if (carItem) carItem.taken = false;
}

function syncRemoteParkedVehicles() {
  let carClaimed = false;
  const seen = new Set();
  for (const peer of remotes.peers()) {
    seen.add(peer.id);
    const previous = remoteRideMemory.get(peer.id);
    if (peer.ride === 'car') carClaimed = true;
    if (previous?.ride && previous.ride !== peer.ride) parkSharedVehicle(previous);
    remoteRideMemory.set(peer.id, {
      ride: peer.ride || '',
      rideId: peer.rideId || '',
      x: peer.x,
      z: peer.z,
      yaw: peer.yaw || 0,
    });
  }
  for (const id of [...remoteRideMemory.keys()]) {
    if (seen.has(id)) continue;
    parkSharedVehicle(remoteRideMemory.get(id));
    remoteRideMemory.delete(id);
  }

  const carItem = world.items.find((item) => item.id === 'car');
  if (!localDrivingCar()) {
    carBody.visible = !carClaimed;
    if (carItem) carItem.taken = carClaimed;
    world.carSolid.active = !carClaimed;
  } else if (carItem) {
    carItem.taken = false;
  }
}

let pendingKartMesh = null;

function openKartBay(mesh) {
  pendingKartMesh = mesh;
  look.close();
  kartCustomiser?.refresh();
  const sheet = document.getElementById('kart-sheet');
  if (sheet) sheet.hidden = false;
  state.mode = 'inspect';
  ui.setMode('inspect');
  ui.setPrompt(null);
  // Widget drawing uses portrait pointer coordinates. Clear any driving hold.
  leaveDriveDisplay();
}

function closeKartBay() {
  const sheet = document.getElementById('kart-sheet');
  if (sheet) sheet.hidden = true;
  pendingKartMesh = null;
  if (state.mode === 'inspect') {
    state.mode = 'foot';
    ui.setMode('foot');
  }
  leaveDriveDisplay();
}

function syncCarSolid() {
  const carMesh = carBody;
  const carYaw = carMesh.parent === carRig ? state.driveYaw : (carMesh.userData.parkYaw || 0);
  const carSpec = cars[state.visualId].userData.spec;
  Object.assign(world.carSolid, footprint(carMesh, carSpec, carYaw));
  world.carSolid.active = !(state.mode === 'drive' && state.vehicle === 'car') && carBody.visible;
  for (const kart of world.karts) {
    const driving = localDrivingKart(kart);
    const yaw = driving ? state.driveYaw : kart.mesh.userData.parkYaw;
    Object.assign(kart.solid, footprint(kart.mesh, kart.mesh.userData.spec, yaw));
    kart.solid.active = !driving && kart.mesh.visible;
  }
}

function placeVehicleItem(item, mesh, markerLift) {
  mesh.getWorldPosition(vehiclePoint);
  item.x = vehiclePoint.x;
  item.z = vehiclePoint.z;
  const marker = world.markers.find((entry) => entry.userData.item === item);
  if (marker) marker.userData.baseY = hillHeight(item.x, item.z) + markerLift;
}

function updateCarItem() {
  const carItem = world.items.find((item) => item.id === 'car');
  if (!carItem) return;
  placeVehicleItem(carItem, carBody, 0.35);
  const parkedAway = state.vehicle !== 'car';
  carItem.prompt = state.equippedId || parkedAway ? 'A · Enter coupe' : 'A · Equip a build';
  for (const kart of world.karts) placeVehicleItem(kart.item, kart.mesh, 0.7);
}

function makeSkyTexture() {
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 8;
  skyCanvas.height = 256;
  const ctx = skyCanvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, BRAND.skyTop);
  gradient.addColorStop(0.45, BRAND.skyMid);
  gradient.addColorStop(0.78, BRAND.skyHorizon);
  gradient.addColorStop(1, BRAND.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(skyCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function visibleViewport() {
  const vv = window.visualViewport;
  // iPhone Safari often reports innerHeight shorter than the layout box the
  // page and the fixed controls actually use. The canvas was pinned to that
  // short height, so the sky background showed underneath. Take the largest
  // of the measurements the browser exposes.
  const width = Math.max(window.innerWidth || 0, vv?.width || 0);
  const height = Math.max(
    window.innerHeight || 0,
    vv?.height || 0,
    document.documentElement?.clientHeight || 0,
  );
  return {
    width: Math.round(width),
    height: Math.round(height),
    top: Math.round(vv?.offsetTop || 0),
    left: Math.round(vv?.offsetLeft || 0),
  };
}

function onResize() {
  const vp = visibleViewport();
  const held = document.body.classList.contains('drive-landscape');
  const app = document.getElementById('app');
  if (app) {
    app.style.top = `${vp.top}px`;
    app.style.left = held ? `${vp.left + vp.width}px` : `${vp.left}px`;
    app.style.width = `${held ? vp.height : vp.width}px`;
    app.style.height = `${held ? vp.width : vp.height}px`;
  }
  // Portrait-hold pedals use this span. 100vh on iPhone Safari is the large
  // viewport, which sits lower than the held stage when the toolbar is showing.
  document.documentElement.style.setProperty('--hold-span', `${held ? vp.height : vp.width}px`);
  const width = held ? vp.height : vp.width;
  const height = held ? vp.width : vp.height;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const ratio = Math.min(window.devicePixelRatio || 1, width < 700 ? 1.5 : 2);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, true);
  composer.setPixelRatio(ratio);
  composer.setSize(width, height);
  if (speedLines) {
    const lineRatio = Math.min(window.devicePixelRatio || 1, 2);
    speedLines.width = Math.max(1, Math.round(width * lineRatio));
    speedLines.height = Math.max(1, Math.round(height * lineRatio));
    speedLineDrawnFrame = -1;
    speedLineDrawnSize = '';
  }
}

function syncSpeedLines() {
  if (!speedLines || !speedLineCtx) return;
  const drivingKart = state.mode === 'drive' && state.vehicle === 'kart';
  const hold = speedLineHold(
    speedLineFullSince,
    performance.now(),
    kartAtStrokeSpeed({
      mode: state.mode,
      vehicle: state.vehicle,
      speed: state.speed,
      topSpeed: KART_HANDLING.topSpeed,
      steer: drivingKart ? state.driveSteer : 0,
    }),
  );
  speedLineFullSince = hold.heldSince;
  const on = hold.active;
  if (!on) {
    if (!speedLines.hidden) {
      speedLines.hidden = true;
      speedLineCtx.clearRect(0, 0, speedLines.width, speedLines.height);
    }
    speedLineStartedAt = 0;
    speedLineDrawnFrame = -1;
    speedLines.dataset.active = '0';
    return;
  }
  if (speedLines.hidden) {
    speedLines.hidden = false;
    speedLineStartedAt = performance.now();
  }
  const frame = speedLineFrameIndex(performance.now() - speedLineStartedAt);
  const size = `${speedLines.width}x${speedLines.height}`;
  speedLines.dataset.active = '1';
  speedLines.dataset.frame = String(frame);
  if (frame === speedLineDrawnFrame && size === speedLineDrawnSize) return;
  speedLineDrawnFrame = frame;
  speedLineDrawnSize = size;
  drawSpeedLines(speedLineCtx, frame, speedLines.width, speedLines.height);
}

window.addEventListener('resize', onResize);
window.visualViewport?.addEventListener('resize', onResize);
window.visualViewport?.addEventListener('scroll', onResize);

function frame() {
  requestAnimationFrame(frame);
  if (import.meta.env.DEV && window.__rwHold) {
    composer.render();
    return;
  }
  const dt = Math.min(clock.getDelta(), 0.05);
  const axis = input.axes();
  if (state.mode === 'drive' && gyro.state.active && !input.manualSteer()) {
    axis.x = gyro.state.steer;
  }
  const press = input.consumePress();
  const look = input.consumeLook();
  if (nameGateActive() && !ui.sheetOpen()) openNameGate();
  const uiLocked = state.mode === 'menu' || state.mode === 'inspect' || state.mode === 'place' || nameGateActive();

  if (!uiLocked && (look.dx || look.dy)) {
    // The landscape hold turns the stage clockwise. A finger moving down
    // the portrait screen is moving right in that landscape view.
    const held = document.body.classList.contains('drive-landscape');
    const dx = held ? look.dy : look.dx;
    const dy = held ? -look.dx : look.dy;
    if (state.mode === 'drive') {
      cam.lookYaw -= dx * 0.0052;
      cam.lookPitch = Math.max(-0.4, Math.min(0.85, cam.lookPitch + dy * 0.0034));
    } else {
      cam.yaw -= look.dx * 0.0052;
      cam.pitch = Math.max(0.16, Math.min(1.2, cam.pitch + look.dy * 0.0034));
    }
    cam.lookUntil = performance.now() + 700;
  }
  const zoom = input.consumeZoom();
  if (state.mode === 'place') placement.applyZoom(zoom);
  else if (!uiLocked && zoom) {
    if (cam.firstPerson) {
      if (zoom > 0) cam.firstPerson = false;
    } else if (state.mode === 'drive') {
      if (zoom < 0 && cam.driveDist <= DRIVE_ZOOM_MIN + 1e-3) cam.firstPerson = true;
      else cam.driveDist = Math.max(DRIVE_ZOOM_MIN, Math.min(40, cam.driveDist + zoom));
    } else if (zoom < 0 && cam.dist <= FOOT_ZOOM_MIN + 1e-3) {
      cam.firstPerson = true;
    } else {
      cam.dist = Math.max(FOOT_ZOOM_MIN, Math.min(34, cam.dist + zoom));
    }
  }

  syncRemoteParkedVehicles();
  syncCarSolid();
  updateCarItem();
  updateDoors(world.doors, dt, avatar.position.x, avatar.position.z, performance.now());

  let moving = false;
  motionSpeed = 0;
  if (state.mode === 'foot') {
    const speed = input.held.b ? 7.6 : 4.5;
    const forward = forwardFromYaw(cam.yaw);
    const fx = forward.x;
    const fz = forward.z;
    const right = rightFromYaw(cam.yaw);
    const rx = right.x;
    const rz = right.z;
    const vx = (fx * axis.y + rx * axis.x) * speed;
    const vz = (fz * axis.y + rz * axis.x) * speed;
    lastMove.x = vx;
    lastMove.z = vz;
    motionSpeed = Math.hypot(vx, vz);
    moving = motionSpeed > 0.2;
    if (moving) avatar.rotation.y = yawFromForward(vx, vz);
    const solved = stepCircle(
      avatar.position.x,
      avatar.position.z,
      vx * dt,
      vz * dt,
      avatarRadius(),
      waiting ? waitingRoom.solids : world.solids,
    );
    avatar.position.set(solved.x, waiting ? 0.02 : surfaceY(solved.x, solved.z), solved.z);
    updateAvatar(avatar, dt, motionSpeed, false);
    if (press.a && currentItem) useItem(currentItem);
  } else if (state.mode === 'rest') {
    motionSpeed = 0;
    const ground = surfaceY(avatar.position.x, avatar.position.z);
    avatar.position.y = ground + (state.rest?.sit.y || 0);
    updateAvatar(avatar, dt, 0, true);
    if (press.a) standUp();
  } else if (state.mode === 'drive') {
    motionSpeed = 0;
    const build = BUILD_BY_ID[state.equippedId || state.visualId];
    const karting = state.vehicle === 'kart';
    const zone = zoneAt(carRig.position.x, carRig.position.z);
    let throttle = axis.y;
    if (input.held.a) throttle = Math.max(throttle, input.throttle);
    if (input.held.b) throttle = -1;
    const grip = karting ? KART_HANDLING.grip : build.stats.grip / 100;
    const wheelBase = karting ? KART_HANDLING.wheelBase : CAR_HANDLING.wheelBase;
    const halfTrack = karting ? KART_HANDLING.halfTrack : CAR_HANDLING.halfTrack;
    const heading = forwardFromYaw(state.driveYaw);
    const flank = rightFromYaw(state.driveYaw);
    const previewPatches = [
      [heading.x * wheelBase + flank.x * halfTrack, heading.z * wheelBase + flank.z * halfTrack],
      [heading.x * wheelBase - flank.x * halfTrack, heading.z * wheelBase - flank.z * halfTrack],
      [-heading.x * wheelBase + flank.x * halfTrack, -heading.z * wheelBase + flank.z * halfTrack],
      [-heading.x * wheelBase - flank.x * halfTrack, -heading.z * wheelBase - flank.z * halfTrack],
    ];
    const previewContacts = sampleSurfaceContacts(
      carRig.position.x,
      carRig.position.z,
      carRig.position.y,
      previewPatches,
      heading.x * state.speed,
      heading.z * state.speed,
      state.yawRate,
    );
    const curbContacts = previewContacts.filter((hit) => hit.surface === 'curb').length;
    const curbSteer = kartCurbSteerScale(curbContacts);
    if (!state.cg) state.cg = createVehicleCg(karting ? KART_CG : CAR_CG);
    if (karting) {
      // Straight throttle can reach top speed. Steering lowers the cap and
      // the acceleration, then scrubs a little more speed. Yaw stays tight
      // when the kart is slow and opens out as speed rises. Above 55 km/h
      // front grip falls with the CG, so the same steer turns the kart less.
      const coasting = Math.abs(throttle) < 0.04 && !input.held.a && !input.held.b;
      const stepped = stepKartDrive(
        { speed: state.speed, yaw: state.driveYaw, cg: state.cg, rearSlip: state.rearSlip || 0 },
        {
          throttle,
          steer: axis.x,
          braking: input.held.b && state.speed > 1,
          coasting,
          curbContacts,
        },
        dt,
      );
      state.speed = stepped.speed;
      state.driveYaw = stepped.yaw;
      state.driveSteer = axis.x;
      state.cg = stepped.cg;
      state.rearSlip = stepped.rearSlip || 0;
      state.lateral += stepped.lateralKick || 0;
    } else {
      const prevSpeed = state.speed;
      const maxSpeed = driveMax(build, zone);
      const reverse = 0.32;
      const target = throttle >= 0 ? throttle * maxSpeed : throttle * maxSpeed * reverse;
      const rate = input.held.b && state.speed > 1 ? CAR_HANDLING.brake : CAR_HANDLING.accel;
      const step = Math.min(rate * dt, Math.max(-rate * dt, target - state.speed));
      state.speed += step;
      const coasting = Math.abs(throttle) < 0.04 && !input.held.a && !input.held.b;
      if (coasting) {
        state.speed *= Math.max(0, 1 - CAR_HANDLING.coast * dt);
      }
      // A stopped vehicle does not yaw. Turn rate rises with speed, and
      // reaches the previous full rate once the vehicle is moving at 6 m/s.
      const steerScale = Math.min(1, Math.abs(state.speed) / 6);
      const steer = (CAR_HANDLING.steerBase + grip) * curbSteer;
      const carYawRate = Math.abs(state.speed) > 0.05
        ? -axis.x * steer * steerScale * Math.sign(state.speed)
        : 0;
      stepVehicleCg(state.cg, {
        speed: state.speed,
        prevSpeed,
        yawRate: carYawRate,
        throttle,
        braking: input.held.b && prevSpeed > 1,
        coasting,
        speedShift: kartUndersteerAmount(state.speed),
        dt,
      }, CAR_CG);
      // +yaw swings the nose toward −X (a left turn when facing −Z). Right on
      // the pad is +axis.x, so the car subtracts that from yaw. Sign of speed
      // keeps the same swap while reversing.
      if (Math.abs(state.speed) > 0.05) {
        state.driveYaw -= axis.x * steer * steerScale * dt * Math.sign(state.speed);
      }
    }
    const slide = Math.abs(axis.x) * (1 - grip) * Math.min(1, Math.abs(state.speed) / 14);
    state.speed *= 1 - slide * dt * 1.5;
    const forward = forwardFromYaw(state.driveYaw);
    const fx = forward.x;
    const fz = forward.z;
    const side = rightFromYaw(state.driveYaw);
    const rx = side.x;
    const rz = side.z;
    let vx = fx * state.speed + rx * state.lateral;
    let vz = fz * state.speed + rz * state.lateral;
    const mass = karting ? KART_HANDLING.mass : CAR_HANDLING.mass;
    const patches = [
      [fx * wheelBase + rx * halfTrack, fz * wheelBase + rz * halfTrack],
      [fx * wheelBase - rx * halfTrack, fz * wheelBase - rz * halfTrack],
      [-fx * wheelBase + rx * halfTrack, -fz * wheelBase + rz * halfTrack],
      [-fx * wheelBase - rx * halfTrack, -fz * wheelBase - rz * halfTrack],
    ];
    const impulse = surfaceContactImpulse({
      contacts: sampleSurfaceContacts(
        carRig.position.x,
        carRig.position.z,
        carRig.position.y,
        patches,
        vx,
        vz,
        state.yawRate,
      ),
      forward: { x: fx, z: fz },
      right: { x: rx, z: rz },
      origin: { x: carRig.position.x, z: carRig.position.z },
      dt,
      phase: state.travel * 7.5,
    });
    vx += impulse.dvx / mass;
    vz += impulse.dvz / mass;
    state.yawRate += impulse.dyaw / mass;
    state.driveYaw += state.yawRate * dt;
    const headed = forwardFromYaw(state.driveYaw);
    const sided = rightFromYaw(state.driveYaw);
    state.speed = vx * headed.x + vz * headed.z;
    state.lateral = vx * sided.x + vz * sided.z;
    state.lateral *= Math.exp(-(state.rearSlip > 0.15 ? 1.15 : 3.2) * dt);
    state.yawRate *= Math.exp(-2.4 * dt);
    const moveX = headed.x * state.speed + sided.x * state.lateral;
    const moveZ = headed.z * state.speed + sided.z * state.lateral;
    const desiredX = carRig.position.x + moveX * dt;
    const desiredZ = carRig.position.z + moveZ * dt;
    const solved = stepCircle(
      carRig.position.x,
      carRig.position.z,
      moveX * dt,
      moveZ * dt,
      karting ? KART_HANDLING.collide : build.collide,
      world.solids,
      0.35,
    );
    if (Math.hypot(solved.x - desiredX, solved.z - desiredZ) > 0.04) {
      state.speed *= 0.35;
      state.lateral *= 0.35;
      state.yawRate *= 0.35;
    }
    // Nose is local −Z. Positive pitch lifts the nose; positive roll lifts
    // the right side. Sample the dirt under the four contact patches so the
    // body follows the slope instead of staying level to the horizon.
    const heights = patches.map(([dx, dz]) => hillHeight(solved.x + dx, solved.z + dz));
    const frontH = (heights[0] + heights[1]) * 0.5;
    const rearH = (heights[2] + heights[3]) * 0.5;
    const rightH = (heights[0] + heights[2]) * 0.5;
    const leftH = (heights[1] + heights[3]) * 0.5;
    const ground = (frontH + rearH) * 0.5;
    carRig.position.set(solved.x, ground, solved.z);
    carRig.rotation.y = state.driveYaw;
    carRig.rotation.x = Math.atan2(frontH - rearH, wheelBase * 2);
    carRig.rotation.z = Math.atan2(rightH - leftH, halfTrack * 2);
    if (karting) {
      // Follow the steer axis, and ease back to centre when it is released.
      state.kartSteer = damp(state.kartSteer, axis.x, 12, dt);
      seatKartDriver(state.kartSteer);
    }
    const bump = bounceVehicles(
      {
        x: carRig.position.x,
        z: carRig.position.z,
        vx: headed.x * state.speed + sided.x * state.lateral,
        vz: headed.z * state.speed + sided.z * state.lateral,
        radius: vehicleBumpRadius(state.vehicle),
      },
      remotes.peers(),
    );
    if (bump.hit) {
      carRig.position.x = bump.x;
      carRig.position.z = bump.z;
      const bounceForward = forwardFromYaw(state.driveYaw);
      const bounceSide = rightFromYaw(state.driveYaw);
      state.speed = bump.vx * bounceForward.x + bump.vz * bounceForward.z;
      state.lateral = bump.vx * bounceSide.x + bump.vz * bounceSide.z;
      if (karting) seatKartDriver(state.kartSteer);
    }
    state.travel += state.speed * dt;
    spinWheels(karting ? carRig.userData.activeMesh : cars[state.visualId], state.travel);
    moving = Math.abs(state.speed) > 0.4;
    const kmh = Math.round(Math.abs(state.speed) * 3.6);
    const driveName = karting ? KART_HANDLING.name : BUILD_BY_ID[state.equippedId || state.visualId].name;
    ui.setDrive(driveName, kmh);
    ui.setCg(state.cg);
  }

  if (state.mode === 'drive' && !input.looking && performance.now() > cam.lookUntil) {
    cam.lookYaw = damp(cam.lookYaw, 0, 2.4, dt);
    cam.lookPitch = damp(cam.lookPitch, 0, 2.4, dt);
  }

  const actor = state.mode === 'drive' ? carRig.position : avatar.position;
  const waitingStation = waiting && state.mode === 'foot' ? waitingRoom.nearest(actor.x, actor.z) : null;
  currentItem = waiting ? waitingStation : (state.mode === 'foot' ? nearestItem(actor.x, actor.z, world.items) : null);

  if (state.mode === 'rest') ui.setPrompt('A · Stand up');
  else if (state.mode === 'foot') ui.setPrompt(currentItem ? currentItem.prompt : null);
  else ui.setPrompt(null);

  if (!uiLocked && state.mode !== 'drive') ui.setMode(state.mode);
  ui.setZone(waiting ? 'Waiting room' : placeName(actor.x, actor.z));
  const kartingNow = state.mode === 'drive' && state.vehicle === 'kart';
  const lapNow = performance.now();
  const lapUpdate = lapTimer.update({
    x: actor.x,
    z: actor.z,
    karting: kartingNow,
    now: lapNow,
  });
  if (lapUpdate.event === 'start') ui.toast('Lap timer started.', { low: true });
  if (lapUpdate.event === 'lap') void onLapCompleted(lapUpdate.lapMs);
  const onCircuitNow = circuitSpawn || zoneAt(actor.x, actor.z) === 'circuit';
  if (worldRevealed && onCircuitNow) pollLapBoard(lapNow);
  lapUi.setTimer({
    visible: kartingNow,
    running: lapUpdate.running,
    lapCount: lapUpdate.lapCount,
    currentMs: lapUpdate.currentMs,
    lastLapMs: lapUpdate.lastLapMs,
  });

  if (topDownReview) {
    const line = startLineCenter();
    const close = pageParams.get('topdown') === 'line';
    camera.up.set(0, 0, -1);
    if (close) {
      camera.position.set(line.x, 36, line.z);
      camera.lookAt(line.x, 0, line.z);
      camera.fov = 38;
    } else {
      camera.position.set(220, 310, 215);
      camera.lookAt(220, 0, 215);
      camera.fov = 48;
    }
    camera.near = 0.5;
    camera.far = 1400;
    camera.updateProjectionMatrix();
  } else if (state.mode === 'place') {
    placement.writeCamera(camera);
  } else if (cam.firstPerson && (state.mode === 'foot' || state.mode === 'drive')) {
    placeFirstPersonCamera();
  } else {
  setDriverHeadVisible(true);
  const driving = state.mode === 'drive';
  const pace = Math.min(1, Math.abs(state.speed) / 32);
  if (driving) cam.driveDist = Math.max(3.8, Math.min(40, cam.driveDist));
  else cam.dist = Math.max(2.3, Math.min(waiting ? 2.8 : 34, cam.dist));
  const viewYaw = driving ? state.driveYaw + cam.lookYaw : cam.yaw;
  const pitch = driving ? DRIVE_PITCH + cam.lookPitch : cam.pitch;
  const offset = cameraOffset(viewYaw, pitch, 1);
  const ox = offset.x;
  const oy = offset.y;
  const oz = offset.z;
  let dist = driving ? cam.driveDist : cam.dist;
  // Same crown aim in the garage and the house. Walls fade instead of
  // pulling the boom in, and the aim follows a custom avatar's height.
  const bodyHeight = avatar.userData.standingHeight || avatarConfig.sliders.height;
  const focusTarget = driving ? 0.95 : outdoorFocus(bodyHeight);
  cam.focusLift = damp(cam.focusLift, focusTarget, driving ? 8 : 4, dt);
  const focusY = actor.y + cam.focusLift;
  const targetFov = driving ? DRIVE_FOV + DRIVE_FOV_SPEED * pace : FOOT_FOV;
  cam.fov = driving ? damp(cam.fov, targetFov, 5, dt) : FOOT_FOV;
  if (Math.abs(camera.fov - cam.fov) > 0.02) {
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
  }
  if (driving) {
    const floor = 3.8;
    for (let sample = 0.6; sample < dist; sample += 0.35) {
      const sx = actor.x + ox * sample;
      const sy = focusY + oy * sample;
      const sz = actor.z + oz * sample;
      if (world.cameraBlocked(sx, sy, sz)) {
        dist = Math.max(floor, sample - 0.08);
        break;
      }
    }
  } else if (!waiting) {
    // Chosen zoom stays. Structure between the lens and the figure fades
    // instead of shoving the lens at the avatar.
    // City blocks and the map wall still shorten the boom, and only when
    // the sample is inside that solid.
    for (let sample = 0.6; sample < dist; sample += 0.35) {
      const sx = actor.x + ox * sample;
      const sy = focusY + oy * sample;
      const sz = actor.z + oz * sample;
      if (world.cameraBlocked(sx, sy, sz, { ceilings: false, home: false })) {
        dist = Math.max(2.3, sample - 0.08);
        break;
      }
    }
  }
  camera.position.set(actor.x + ox * dist, focusY + oy * dist, actor.z + oz * dist);
  camera.lookAt(actor.x, focusY, actor.z);
  // Walking ignores the gyro. While driving, roll is the only camera
  // compensation, so the horizon stays level and the view stays behind the kart.
  if (driving && gyro.state.active) camera.rotateZ(gyro.state.roll);
  _lookTarget.set(actor.x, focusY, actor.z);
  }
  // The lounge fades structure between the lens and the figure, same as
  // before the editor existed. /furnish can turn that dissolve off. The
  // shader itself is unchanged, and the CAD camera never runs it.
  updateOcclusion(
    camera,
    _lookTarget,
    placement.walkFadeEnabled() && state.mode !== 'drive' && state.mode !== 'place',
  );

  sun.position.set(actor.x + 26, actor.y + 44, actor.z + 16);
  sun.target.position.set(actor.x, actor.y, actor.z);
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.updateProjectionMatrix();

  const time = clock.elapsedTime;
  for (const marker of world.markers) {
    const item = marker.userData.item;
    const bob = Math.sin(time * 2.1 + marker.userData.phase) * 0.08;
    marker.position.set(item.x, marker.userData.baseY + bob, item.z);
    const aheadX = -Math.sin(cam.yaw);
    const aheadZ = -Math.cos(cam.yaw);
    const dx = item.x - actor.x;
    const dz = item.z - actor.z;
    const flat = Math.hypot(dx, dz);
    const dot = flat > 0.001 ? (dx * aheadX + dz * aheadZ) / flat : 0;
    marker.visible = state.mode === 'foot' && !item.taken && flat > 2.4 && flat < 9 && dot > 0.5;
    marker.scale.setScalar(item === currentItem ? 1.3 : 1);
  }

  remotes.update(dt);
  syncRemoteParkedVehicles();
  const viewYaw = state.mode === 'drive' ? state.driveYaw + cam.lookYaw : cam.yaw + cam.lookYaw;
  peerCompass.update({
    visible: !waiting && remotes.count() > 0,
    fromX: actor.x,
    fromZ: actor.z,
    viewYaw,
    peers: remotes.peers(),
  });
  updatePositionMarker(localMarker, avatar, camera, time);
  syncSpeedLines();
  syncWaitingVisibility();
  if (waiting) waitingRoom.tick(clock.elapsedTime);
  composer.render();
}

if (import.meta.env.DEV) {
  window.__rw = {
    state,
    avatar,
    camera,
    scene,
    gyro: gyro.state,
    driveDisplay: driveDisplayState,
    carRig,
    get world() {
      return world;
    },
    loadProgress,
    placement,
    teleport(x, z) {
      state.mode = 'foot';
      state.rest = null;
      avatar.visible = true;
      cam.firstPerson = false;
      input.setDriveWheel(false);
      setDriverHeadVisible(true);
      const solved = resolveCircle(x, z, avatarRadius(), world.solids);
      avatar.position.set(solved.x, surfaceY(solved.x, solved.z), solved.z);
      ui.closeMenu();
      ui.closeSheet();
      ui.setMode('foot');
    },
    look(yaw, pitch) {
      cam.yaw = yaw;
      if (pitch != null) cam.pitch = Math.max(0.16, Math.min(1.2, pitch));
    },
    aim(yaw, pitch) {
      cam.yaw = yaw;
      if (pitch != null) cam.pitch = Math.max(0.16, Math.min(1.2, pitch));
    },
    zoom(dist) {
      cam.dist = Math.max(2.3, Math.min(34, dist));
    },
    wheelsAt(x, z, yaw = 0) {
      const forward = forwardFromYaw(yaw);
      const side = rightFromYaw(yaw);
      const patches = [
        [forward.x * 1.25 + side.x * 0.76, forward.z * 1.25 + side.z * 0.76],
        [forward.x * 1.25 - side.x * 0.76, forward.z * 1.25 - side.z * 0.76],
        [-forward.x * 1.25 + side.x * 0.76, -forward.z * 1.25 + side.z * 0.76],
        [-forward.x * 1.25 - side.x * 0.76, -forward.z * 1.25 - side.z * 0.76],
      ];
      return sampleSurfaceContacts(x, z, 0.2, patches, 0, 0, 0).map((hit) => ({
        surface: hit.surface,
        axle: hit.axle,
        side: hit.side,
      }));
    },
    driveAt(x, z, yaw, lookYaw = 0.9) {
      state.mode = 'drive';
      state.equippedId = 'street';
      state.visualId = 'street';
      state.vehicle = 'car';
      state.rideId = 'street';
      state.driveYaw = yaw;
      state.speed = 0;
      state.lateral = 0;
      state.yawRate = 0;
      cam.lookYaw = lookYaw;
      cam.lookPitch = -0.42;
      cam.driveDist = 7;
      carRig.position.set(x, 0, z);
    },
    get yaw() {
      return cam.yaw;
    },
    get dist() {
      return cam.dist;
    },
    get driveDist() {
      return cam.driveDist;
    },
    get firstPerson() {
      return cam.firstPerson;
    },
    get fov() {
      return camera.fov;
    },
    get look() {
      return avatarConfig;
    },
    get remoteCount() {
      return remotes.count();
    },
    remoteHats() {
      const hats = [];
      scene.traverse((node) => {
        if (typeof node.name === 'string' && node.name.startsWith('remote-')) hats.push(node.userData.hatId || 'none');
      });
      return hats;
    },
    get roomCode() {
      return room.code();
    },
    get charmPlace() {
      return charmPlace;
    },
    get lap() {
      return lapTimer.snapshot(performance.now());
    },
    startLine: startLineCenter(),
    show(id) {
      showBuild(id);
    },
  };
}

onResize();
frame();
void bootLevel();
