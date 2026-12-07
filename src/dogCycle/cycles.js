import { BONE_NAMES } from './bones.js';
import { clonePose, interpolatePoses } from './pose.js';

export const CYCLES = ['idle', 'walk', 'run', 'sit'];

export const CYCLE_LABEL = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  sit: 'Sit',
};

export const FORMAT = 'randomists.dog-cycle';
export const VERSION = 1;

export function clampFps(fps) {
  const n = Number(fps);
  if (!Number.isFinite(n)) return 8;
  return Math.min(48, Math.max(1, Math.round(n)));
}

export function createDocument(fps = 8) {
  return {
    format: FORMAT,
    version: VERSION,
    fps: clampFps(fps),
    cycles: { idle: [], walk: [], run: [], sit: [] },
  };
}

function assertCycle(cycle) {
  if (!CYCLES.includes(cycle)) throw new Error(`Unknown cycle ${cycle}.`);
}

function isVec(value, size) {
  return Array.isArray(value)
    && value.length === size
    && value.every((entry) => typeof entry === 'number' && Number.isFinite(entry));
}

function normalizePose(input, restPose) {
  const source = input?.bones && typeof input.bones === 'object' ? input.bones : input;
  const pose = clonePose(restPose);
  if (!source || typeof source !== 'object') return pose;
  for (const name of BONE_NAMES) {
    const bone = source[name];
    if (!bone) continue;
    if (!isVec(bone.position, 3) || !isVec(bone.rotation, 4)) {
      throw new Error(`Frame has an invalid transform for ${name}.`);
    }
    const rotLen = Math.hypot(bone.rotation[0], bone.rotation[1], bone.rotation[2], bone.rotation[3]);
    if (rotLen < 1e-6) throw new Error(`Frame has an invalid transform for ${name}.`);
    pose[name] = {
      position: bone.position.slice(0, 3),
      rotation: bone.rotation.slice(0, 4),
    };
  }
  return pose;
}

export function declareFrame(doc, cycle, pose) {
  assertCycle(cycle);
  doc.cycles[cycle].push(clonePose(pose));
  return doc.cycles[cycle].length - 1;
}

export function replaceFrame(doc, cycle, index, pose) {
  assertCycle(cycle);
  const frames = doc.cycles[cycle];
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) return false;
  frames[index] = clonePose(pose);
  return true;
}

export function deleteFrame(doc, cycle, index) {
  assertCycle(cycle);
  const frames = doc.cycles[cycle];
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) return -1;
  frames.splice(index, 1);
  if (!frames.length) return -1;
  return Math.min(index, frames.length - 1);
}

export function moveFrame(doc, cycle, from, to) {
  assertCycle(cycle);
  const frames = doc.cycles[cycle];
  if (!Number.isInteger(from) || from < 0 || from >= frames.length) return from;
  const dest = Math.min(frames.length - 1, Math.max(0, to));
  if (dest === from) return from;
  const [item] = frames.splice(from, 1);
  frames.splice(dest, 0, item);
  return dest;
}

export function serializeDocument(doc) {
  return {
    format: FORMAT,
    version: VERSION,
    skeleton: 'dash-pet dual-joint spine, root-knee-ankle-paw, tail on hip',
    fps: clampFps(doc.fps),
    cycles: Object.fromEntries(
      CYCLES.map((cycle) => [cycle, { frames: doc.cycles[cycle].map((frame) => ({ bones: clonePose(frame) })) }]),
    ),
  };
}

export function parseDocument(data, restPose) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('This file is not a dog-cycle JSON.');
  }
  if (data.format !== FORMAT || data.version !== VERSION) {
    throw new Error('This file is not a dog-cycle JSON.');
  }
  const doc = createDocument(data.fps);
  for (const cycle of CYCLES) {
    const entry = data.cycles?.[cycle];
    const frames = Array.isArray(entry) ? entry : entry?.frames;
    if (!frames) continue;
    if (!Array.isArray(frames)) throw new Error(`The ${cycle} cycle is not a frame list.`);
    doc.cycles[cycle] = frames.map((frame) => normalizePose(frame, restPose));
  }
  return doc;
}

// Plays declared frames in order, blending from each frame into the next,
// then back to the first. `index` is the frame the playhead is leaving.
export function playbackSample(frames, time, fps) {
  const count = frames.length;
  if (!count) return null;
  if (count === 1) return { index: 0, pose: clonePose(frames[0]) };
  const rate = clampFps(fps);
  let x = (time * rate) % count;
  if (x < 0) x += count;
  const index = Math.floor(x) % count;
  const next = (index + 1) % count;
  const t = x - Math.floor(x);
  return { index, pose: interpolatePoses(frames[index], frames[next], t) };
}
