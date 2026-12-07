import * as THREE from 'three';
import { cameraOffset } from './facing.js';
import { createDimensionLabels } from './dimensionLabel.js';
import { createFloorOverlay } from './floorOverlay.js';
import { createProp, furnitureName, loadFurnitureCatalog } from './furniture.js';
import { GRID_ORIGIN, GRID_SIZE, PROP_FLOOR_Y, snapAngle, snapToGrid } from './grid.js';
import { PLAN_MAX_X, PLAN_MAX_Y, PLAN_MIN_X, PLAN_MIN_Y, planToWorld } from './homePlan.js';

const STORAGE_KEY = 'randomists.furnitureLayout.v1';
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PROP_FLOOR_Y);

function isPreviewHost() {
  if (import.meta.env.DEV) return true;
  const host = location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function vec3(v) {
  return [round(v.x), round(v.y), round(v.z)];
}

export function createPlacement({ editor = false, scene, camera, canvas, ui, getMode, setMode }) {
  const layer = new THREE.Group();
  layer.name = 'placed-furniture';
  layer.userData.placedLayer = true;
  scene.add(layer);
  if (editor) scene.add(createFloorOverlay());

  const gizmo = makeGizmo();
  scene.add(gizmo);
  const helper = new THREE.BoxHelper(new THREE.Object3D(), 0xf5c518);
  helper.visible = false;
  scene.add(helper);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const sample = new THREE.Vector3();
  const keys = new Set();
  const pointers = new Set();

  let active = false;
  let resumeMode = 'foot';
  let walkFade = false;
  let wallsHidden = false;
  let authoredHidden = false;
  let snap = true;
  let armed = null;
  let ghost = null;
  let armToken = 0;
  let selected = null;
  let drag = null;
  let gridSize = GRID_SIZE;
  let gridOrigin = GRID_ORIGIN.slice();
  const usedIds = new Set();

  const orbit = {
    target: new THREE.Vector3(21.11, 1.05, 0),
    yaw: 0.55,
    pitch: 1.02,
    dist: 15,
  };
  frameHome();

  const furnishButton = editor ? document.getElementById('furnish-toggle') : null;
  const panel = editor ? document.getElementById('place-panel') : null;
  const status = editor ? document.getElementById('place-status') : null;
  const palette = editor ? document.getElementById('place-palette') : null;
  const wallsButton = editor ? document.getElementById('place-walls') : null;
  const fadeButton = editor ? document.getElementById('place-fade') : null;
  const snapButton = editor ? document.getElementById('place-snap') : null;
  const authoredButton = editor ? document.getElementById('place-authored') : null;

  if (editor) {
    furnishButton.addEventListener('click', toggle);
    document.getElementById('place-exit').addEventListener('click', exit);
    wallsButton.addEventListener('click', () => setWallsHidden(!wallsHidden));
    fadeButton.addEventListener('click', () => setWalkFade(!walkFade));
    snapButton.addEventListener('click', () => setSnap(!snap));
    authoredButton.addEventListener('click', () => setAuthoredHidden(!authoredHidden));
    document.getElementById('place-save').addEventListener('click', save);
    document.getElementById('place-reset').addEventListener('click', resetLayout);
    document.getElementById('place-delete').addEventListener('click', removeSelected);
    document.getElementById('place-rotate').addEventListener('click', () => turn(Math.PI / 2));
    document.getElementById('place-frame').addEventListener('click', () => {
      frameHome();
      if (active) writeCamera(camera);
    });

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', () => {
      if (ghost) ghost.visible = false;
    });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', (event) => keys.delete(event.code));
  }

  const dimensions = editor
    ? createDimensionLabels({
      onResize(prop) {
        if (prop === selected) fitGizmo();
      },
      onStatus(text) {
        setStatus(text);
      },
    })
    : null;

  loadFurnitureCatalog().then((entries) => {
    if (editor) renderPalette(entries);
    return loadInitial();
  }).then(() => {
    if (editor) enter();
  }).catch((error) => {
    console.error(error);
    if (!editor) return;
    setStatus('Furniture list failed to load.');
    enter();
  });

  function frameHome() {
    const [x, z] = planToWorld((PLAN_MIN_X + PLAN_MAX_X) / 2, (PLAN_MIN_Y + PLAN_MAX_Y) / 2);
    // From the garden, low enough that the glass wall shows the floor plan.
    // A steeper pitch looks at the roof until Walls is hidden.
    orbit.target.set(x, 0.4, z);
    orbit.yaw = -0.95;
    orbit.pitch = 0.22;
    orbit.dist = 13.5;
  }

  function writeCamera(cam) {
    const offset = cameraOffset(orbit.yaw, orbit.pitch, orbit.dist);
    const ox = offset.x;
    const oy = offset.y;
    const oz = offset.z;
    cam.position.set(orbit.target.x + ox, orbit.target.y + oy, orbit.target.z + oz);
    cam.up.set(0, 1, 0);
    cam.lookAt(orbit.target);
    if (Math.abs(cam.fov - 50) > 0.01) {
      cam.fov = 50;
      cam.updateProjectionMatrix();
    }
  }

  function applyZoom(delta) {
    if (!active || !delta) return;
    orbit.dist = Math.max(1.4, Math.min(70, orbit.dist + delta * 0.7));
  }

  function toggle() {
    if (active) exit();
    else enter();
  }

  function enter() {
    const mode = getMode();
    if (mode === 'drive' || mode === 'menu' || mode === 'inspect') {
      ui.toast('Leave the car or close the menu first.');
      return;
    }
    resumeMode = mode;
    active = true;
    setMode('place');
    panel.hidden = false;
    furnishButton.setAttribute('aria-expanded', 'true');
    furnishButton.textContent = 'Furnishing';
    if (selected) {
      gizmo.visible = true;
      helper.visible = true;
      fitGizmo();
    }
    syncDimensions();
    writeCamera(camera);
    if (selected) {
      const sizing = selected.userData.primitive ? ' Drag Width, Length, or Height to resize.' : '';
      setStatus(`${selected.userData.layoutId} · drag to move, drag the ring to rotate.${sizing}`);
    } else {
      setStatus(armed ? `Click the floor to place ${furnitureName(armed)}.` : 'Pick a prop, then click the floor.');
    }
  }

  function exit() {
    if (!active) return;
    active = false;
    drag = null;
    panel.hidden = true;
    furnishButton.setAttribute('aria-expanded', 'false');
    furnishButton.textContent = 'Furnish';
    gizmo.visible = false;
    helper.visible = false;
    syncDimensions();
    if (ghost) ghost.visible = false;
    const back = resumeMode === 'place' ? 'foot' : resumeMode;
    setMode(back || 'foot');
  }

  function setStatus(text) {
    if (status) status.textContent = text;
  }

  function renderPalette(entries) {
    palette.replaceChildren();
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'place-prop';
      button.dataset.asset = entry.asset;
      const name = document.createElement('strong');
      name.textContent = entry.name;
      const tag = document.createElement('span');
      tag.textContent = entry.kind === 'glb' ? 'GLB' : 'Stand-in';
      button.append(name, tag);
      button.addEventListener('click', () => arm(entry.asset));
      palette.append(button);
    }
    const note = document.createElement('p');
    note.className = 'place-note';
    note.textContent = 'Drop a .glb in public/assets/furniture/ and refresh. It is listed here without a code change. The pieces already in the lounge stay put.';
    palette.append(note);
    highlightPalette();
  }

  function highlightPalette() {
    for (const button of palette.querySelectorAll('.place-prop')) {
      const on = button.dataset.asset === armed;
      button.classList.toggle('is-armed', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  async function arm(asset) {
    if (!active) enter();
    if (getMode() !== 'place') return;
    if (armed === asset) {
      disarm();
      return;
    }
    const token = ++armToken;
    armed = asset;
    highlightPalette();
    clearGhost();
    setStatus(`Loading ${furnitureName(asset)}…`);
    try {
      const built = await createProp(asset, { near: false });
      if (token !== armToken) return;
      ghostify(built);
      ghost = built;
      ghost.visible = false;
      scene.add(ghost);
      setStatus(`Click the floor to place ${furnitureName(asset)}. Drag a placed prop to move it. Drag the gold ring to rotate.`);
    } catch (error) {
      console.error(error);
      if (token === armToken) {
        armed = null;
        highlightPalette();
        setStatus('That model did not load.');
      }
    }
  }

  function disarm() {
    armToken += 1;
    armed = null;
    highlightPalette();
    clearGhost();
    setStatus('Pick a prop, then click the floor.');
  }

  function clearGhost() {
    if (!ghost) return;
    ghost.removeFromParent();
    ghost = null;
  }

  function ghostify(group) {
    group.name = 'placement-ghost';
    group.traverse((node) => {
      if (!node.isMesh) return;
      const soften = (source) => {
        const next = source.clone();
        next.transparent = true;
        next.opacity = 0.42;
        next.depthWrite = false;
        return next;
      };
      node.material = Array.isArray(node.material) ? node.material.map(soften) : soften(node.material);
      node.castShadow = false;
      node.receiveShadow = false;
    });
  }

  function select(prop) {
    selected = prop;
    if (prop) {
      helper.setFromObject(prop);
      helper.visible = true;
      gizmo.visible = true;
      fitGizmo();
      const sizing = prop.userData.primitive ? ' Drag Width, Length, or Height to resize.' : '';
      setStatus(`${prop.userData.layoutId} · drag to move, drag the ring to rotate.${sizing}`);
    } else {
      helper.visible = false;
      gizmo.visible = false;
    }
    syncDimensions();
  }

  function syncDimensions() {
    if (!dimensions) return;
    if (active && selected?.userData?.primitive) dimensions.show(selected);
    else dimensions.hide();
  }

  function fitGizmo() {
    if (!selected) return;
    helper.update();
    const box = new THREE.Box3().setFromObject(selected);
    const size = box.getSize(sample);
    const radius = Math.max(0.55, Math.hypot(size.x, size.z) * 0.55);
    gizmo.scale.setScalar(radius);
    gizmo.position.set(selected.position.x, Math.max(selected.position.y + 0.2, box.max.y + 0.04), selected.position.z);
    gizmo.rotation.y = selected.rotation.y;
  }

  function remember(id) {
    if (id) usedIds.add(id);
  }

  function nextId(asset) {
    const base = asset.split('/').pop().replace(/\.glb$/i, '').replace(/^builtin:/, '');
    let n = 1;
    while (usedIds.has(`${base}-${n}`)) n += 1;
    const id = `${base}-${n}`;
    usedIds.add(id);
    return id;
  }

  async function placeAt(hit) {
    const asset = armed;
    if (!asset) return;
    const token = armToken;
    let prop;
    try {
      prop = await createProp(asset);
    } catch (error) {
      console.error(error);
      ui.toast('That model did not load.');
      return;
    }
    if (token !== armToken || !active) {
      prop.removeFromParent();
      return;
    }
    let x = hit.x;
    let z = hit.z;
    if (snap) [x, z] = snapToGrid(x, z, gridOrigin, gridSize);
    prop.position.set(x, PROP_FLOOR_Y, z);
    prop.userData.layoutId = nextId(asset);
    layer.add(prop);
    select(prop);
    disarm();
    const sizing = prop.userData.primitive ? ' Drag Width, Length, or Height to resize.' : '';
    setStatus(`Placed ${prop.userData.layoutId}. Drag to move, drag the ring to rotate.${sizing}`);
  }

  function removeSelected() {
    if (!selected) return;
    const id = selected.userData.layoutId;
    usedIds.delete(id);
    layer.remove(selected);
    select(null);
    setStatus(`Removed ${id}.`);
  }

  function turn(delta) {
    if (!selected) return;
    let y = selected.rotation.y + delta;
    if (snap) y = snapAngle(y);
    selected.rotation.y = y;
    fitGizmo();
  }

  function nudge(dx, dz) {
    if (!selected) return;
    const step = snap ? gridSize : 0.05;
    let x = selected.position.x + dx * step;
    let z = selected.position.z + dz * step;
    if (snap) [x, z] = snapToGrid(x, z, gridOrigin, gridSize);
    selected.position.x = x;
    selected.position.z = z;
    fitGizmo();
  }

  function setSnap(on) {
    snap = on;
    snapButton.textContent = on ? 'Snap: on' : 'Snap: off';
    snapButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function setWallsHidden(hidden) {
    wallsHidden = hidden;
    scene.traverse((node) => {
      if (!node.isMesh || node.userData.occlude !== 'structure') return;
      node.visible = !hidden;
    });
    wallsButton.textContent = hidden ? 'Walls: hidden' : 'Walls: shown';
    wallsButton.setAttribute('aria-pressed', hidden ? 'true' : 'false');
  }

  function setWalkFade(on) {
    walkFade = on;
    fadeButton.textContent = on ? 'Walk fade: on' : 'Walk fade: off';
    fadeButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function setAuthoredHidden(hidden) {
    authoredHidden = hidden;
    scene.traverse((node) => {
      if (!node.isMesh || node.userData.occlude !== 'near') return;
      if (belongsToLayer(node)) return;
      node.visible = !hidden;
    });
    authoredButton.textContent = hidden ? 'Existing items: hidden' : 'Existing items: shown';
    authoredButton.setAttribute('aria-pressed', hidden ? 'true' : 'false');
  }

  function belongsToLayer(node) {
    let cur = node;
    while (cur) {
      if (cur === layer) return true;
      cur = cur.parent;
    }
    return false;
  }

  function serialize() {
    return {
      version: 1,
      units: 'meters',
      rotation: { type: 'euler', order: 'XYZ', units: 'radians' },
      grid: { size: gridSize, origin: [round(gridOrigin[0]), round(gridOrigin[1]), round(gridOrigin[2])] },
      props: layer.children.map((prop) => ({
        id: prop.userData.layoutId,
        asset: prop.userData.asset,
        position: vec3(prop.position),
        rotation: [round(prop.rotation.x), round(prop.rotation.y), round(prop.rotation.z)],
        scale: vec3(prop.scale),
      })),
    };
  }

  function save() {
    const layout = serialize();
    const json = `${JSON.stringify(layout, null, 2)}\n`;
    if (isPreviewHost()) localStorage.setItem(STORAGE_KEY, json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'furniture.json';
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    const where = isPreviewHost()
      ? 'Saved in this browser and downloaded furniture.json.'
      : 'Downloaded furniture.json. Commit it over public/layouts/furniture.json.';
    ui.toast(where);
    setStatus(`${layout.props.length} props in the layout.`);
  }

  async function loadInitial() {
    let layout = null;
    try {
      const response = await fetch('/layouts/furniture.json');
      if (response.ok) layout = await response.json();
    } catch (error) {
      console.warn(error);
    }
    if (editor && isPreviewHost()) {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          layout = JSON.parse(saved);
        } catch (error) {
          console.warn('Ignoring stored layout', error);
        }
      }
    }
    if (layout) await applyLayout(layout);
  }

  async function resetLayout() {
    localStorage.removeItem(STORAGE_KEY);
    const response = await fetch('/layouts/furniture.json');
    if (!response.ok) {
      ui.toast('Shipped layout missing.');
      return;
    }
    await applyLayout(await response.json());
    ui.toast('Restored the shipped layout.');
  }

  async function applyLayout(layout) {
    if (!layout || layout.version !== 1) {
      ui.toast('Layout version is not supported.');
      return;
    }
    if (layout.grid?.size > 0) gridSize = layout.grid.size;
    if (Array.isArray(layout.grid?.origin) && layout.grid.origin.length >= 3) {
      gridOrigin = layout.grid.origin.slice(0, 3);
    }
    select(null);
    layer.clear();
    usedIds.clear();
    let skipped = 0;
    for (const spec of layout.props || []) {
      if (!spec?.asset) {
        skipped += 1;
        continue;
      }
      try {
        const prop = await createProp(spec.asset);
        const id = spec.id || nextId(spec.asset);
        prop.userData.layoutId = id;
        remember(id);
        const position = spec.position || [0, PROP_FLOOR_Y, 0];
        const rotation = spec.rotation || [0, 0, 0];
        const scale = spec.scale || [1, 1, 1];
        prop.position.set(position[0], position[1], position[2]);
        prop.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
        prop.scale.set(scale[0] || 1, scale[1] || 1, scale[2] || 1);
        layer.add(prop);
      } catch (error) {
        skipped += 1;
        console.warn('Skipped prop', spec, error);
      }
    }
    const count = layer.children.length;
    setStatus(skipped ? `Loaded ${count} props. ${skipped} missing.` : `Loaded ${count} props.`);
  }

  function groundPoint(clientX, clientY, target) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(FLOOR, target) ? target : null;
  }

  function propUnder(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(layer.children, true);
    for (const hit of hits) {
      let node = hit.object;
      while (node && node.parent !== layer) node = node.parent;
      if (node) return node;
    }
    return null;
  }

  function nearGizmo(clientX, clientY) {
    if (!selected || !gizmo.visible) return false;
    let best = Infinity;
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      sample.set(Math.cos(angle), 0, Math.sin(angle));
      gizmo.localToWorld(sample);
      const rect = canvas.getBoundingClientRect();
      const projected = sample.clone().project(camera);
      const sx = (projected.x * 0.5 + 0.5) * rect.width + rect.left;
      const sy = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
      best = Math.min(best, Math.hypot(sx - clientX, sy - clientY));
    }
    return best < 18;
  }

  canvas.addEventListener('mousedown', (event) => {
    if (!active || event.button === 0) return;
    event.preventDefault();
  });

  function onPointerDown(event) {
    if (!active || event.target !== canvas) return;
    pointers.add(event.pointerId);
    if (pointers.size > 1) {
      drag = null;
      return;
    }
    const kind = cameraGesture(event);
    if (kind) {
      drag = { id: event.pointerId, kind, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (event.button !== 0) return;
    if (selected && nearGizmo(event.clientX, event.clientY)) {
      const hit = groundPoint(event.clientX, event.clientY, sample);
      drag = {
        id: event.pointerId,
        kind: 'rotate',
        x: event.clientX,
        y: event.clientY,
        downX: event.clientX,
        downY: event.clientY,
        startRot: selected.rotation.y,
        startAngle: hit ? Math.atan2(hit.x - selected.position.x, hit.z - selected.position.z) : 0,
      };
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const prop = propUnder(event.clientX, event.clientY);
    if (prop) {
      select(prop);
      const hit = groundPoint(event.clientX, event.clientY, sample);
      drag = {
        id: event.pointerId,
        kind: 'move',
        x: event.clientX,
        y: event.clientY,
        downX: event.clientX,
        downY: event.clientY,
        ox: hit ? prop.position.x - hit.x : 0,
        oz: hit ? prop.position.z - hit.z : 0,
      };
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    drag = {
      id: event.pointerId,
      kind: event.pointerType === 'mouse' ? 'click' : 'touch',
      x: event.clientX,
      y: event.clientY,
      downX: event.clientX,
      downY: event.clientY,
      moved: false,
    };
  }

  function cameraGesture(event) {
    if (event.pointerType === 'mouse' && event.button === 1) return 'orbit';
    if (event.pointerType === 'mouse' && event.button === 2) return 'pan';
    if (event.button === 0 && keys.has('Space')) return 'pan';
    return null;
  }

  function onPointerMove(event) {
    if (!active) return;
    if (pointers.size > 1) return;
    if (drag && event.pointerId === drag.id && (drag.kind === 'orbit' || drag.kind === 'pan')) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (drag.kind === 'orbit') {
        orbit.yaw -= dx * 0.0052;
        orbit.pitch = Math.max(0.08, Math.min(1.52, orbit.pitch + dy * 0.004));
      } else {
        pan(dx, dy);
      }
      writeCamera(camera);
      event.preventDefault();
      return;
    }
    if (drag && event.pointerId === drag.id && drag.kind === 'touch') {
      const travel = Math.hypot(event.clientX - drag.downX, event.clientY - drag.downY);
      if (!drag.moved) {
        if (travel < 8) return;
        drag.moved = true;
        drag.x = event.clientX;
        drag.y = event.clientY;
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      orbit.yaw -= dx * 0.0052;
      orbit.pitch = Math.max(0.08, Math.min(1.52, orbit.pitch + dy * 0.004));
      writeCamera(camera);
      return;
    }
    if (drag && event.pointerId === drag.id && drag.kind === 'rotate' && selected) {
      const hit = groundPoint(event.clientX, event.clientY, sample);
      if (hit) {
        const angle = Math.atan2(hit.x - selected.position.x, hit.z - selected.position.z);
        let y = drag.startRot + (angle - drag.startAngle);
        if (snap) y = snapAngle(y);
        selected.rotation.y = y;
        fitGizmo();
      }
      event.preventDefault();
      return;
    }
    if (drag && event.pointerId === drag.id && drag.kind === 'move' && selected) {
      const hit = groundPoint(event.clientX, event.clientY, sample);
      if (hit) {
        let x = hit.x + drag.ox;
        let z = hit.z + drag.oz;
        if (snap) [x, z] = snapToGrid(x, z, gridOrigin, gridSize);
        selected.position.x = x;
        selected.position.z = z;
        fitGizmo();
      }
      event.preventDefault();
      return;
    }
    if (armed && ghost && !drag) {
      const hit = groundPoint(event.clientX, event.clientY, sample);
      if (!hit) {
        ghost.visible = false;
        return;
      }
      let x = hit.x;
      let z = hit.z;
      if (snap) [x, z] = snapToGrid(x, z, gridOrigin, gridSize);
      ghost.position.set(x, PROP_FLOOR_Y, z);
      ghost.visible = true;
    }
  }

  function pan(dx, dy) {
    camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const scale = orbit.dist * 0.00115;
    orbit.target.addScaledVector(right, -dx * scale);
    orbit.target.addScaledVector(up, dy * scale);
    orbit.target.y = Math.max(0.15, Math.min(8, orbit.target.y));
  }

  function onPointerUp(event) {
    pointers.delete(event.pointerId);
    if (!drag || event.pointerId !== drag.id) return;
    const ended = drag;
    drag = null;
    const tapped = ended.kind === 'click'
      ? Math.hypot(event.clientX - ended.downX, event.clientY - ended.downY) < 6
      : ended.kind === 'touch' && !ended.moved;
    if (tapped) {
      const hit = groundPoint(event.clientX, event.clientY, sample);
      if (armed && hit) placeAt(hit);
      else select(null);
    }
  }

  function onKeyDown(event) {
    if (event.target?.closest?.('input, textarea')) return;
    keys.add(event.code);
    if (!active) return;
    if (event.code === 'Escape') return;
    if (event.code === 'Delete' || event.code === 'Backspace') {
      event.preventDefault();
      removeSelected();
      return;
    }
    if (event.code === 'KeyR') {
      turn(snap ? Math.PI / 12 : Math.PI / 2);
      return;
    }
    if (event.code === 'ArrowLeft') nudge(-1, 0);
    else if (event.code === 'ArrowRight') nudge(1, 0);
    else if (event.code === 'ArrowUp') nudge(0, -1);
    else     if (event.code === 'ArrowDown') nudge(0, 1);
  }

  return {
    writeCamera,
    applyZoom,
    exit,
    walkFadeEnabled() {
      // The lounge always uses the walk-in dissolve. Only /furnish can turn it off.
      return editor ? walkFade : true;
    },
    get active() {
      return active;
    },
    get layer() {
      return layer;
    },
  };
}

function makeGizmo() {
  const group = new THREE.Group();
  group.name = 'rotate-gizmo';
  group.visible = false;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.025, 12, 64),
    new THREE.MeshBasicMaterial({ color: 0xf5c518, depthTest: false, transparent: true, opacity: 0.95 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.renderOrder = 12;
  const tick = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.2, 10),
    new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false }),
  );
  tick.position.set(0, 0, 1);
  tick.rotation.x = Math.PI / 2;
  tick.renderOrder = 12;
  group.add(ring, tick);
  return group;
}
