// Joint layout for the Dash Pet customizer skeleton (structure only).
// Y is up, +Z is forward, +X is the dog's left.
// Chest and hip sit at the same height, each bodyLen * 0.3 from the torso center.
// Neck, head, and forelegs hang off chest. Hind legs and the tail hang off hip.
// Each leg is root → knee → ankle → paw. The tail is five segments off the hip.

export const DOG_LEAN = {
  length: 0.52,
  width: 0.48,
  height: 0.5,
  legLength: 0.5,
  legThickness: 0.58,
  neckLength: 0.5,
  tailLength: 0.58,
  tailCurl: 0.38,
  tailThickness: 0.52,
  headSize: 0.56,
};

export const BONE_PARENT = {
  hip: null,
  chest: null,
  neckBase: 'chest',
  neckTop: 'neckBase',
  head: 'neckTop',
  foreLeftRoot: 'chest',
  foreLeftKnee: 'foreLeftRoot',
  foreLeftAnkle: 'foreLeftKnee',
  foreLeftPaw: 'foreLeftAnkle',
  foreRightRoot: 'chest',
  foreRightKnee: 'foreRightRoot',
  foreRightAnkle: 'foreRightKnee',
  foreRightPaw: 'foreRightAnkle',
  hindLeftRoot: 'hip',
  hindLeftKnee: 'hindLeftRoot',
  hindLeftAnkle: 'hindLeftKnee',
  hindLeftPaw: 'hindLeftAnkle',
  hindRightRoot: 'hip',
  hindRightKnee: 'hindRightRoot',
  hindRightAnkle: 'hindRightKnee',
  hindRightPaw: 'hindRightAnkle',
  tail1: 'hip',
  tail2: 'tail1',
  tail3: 'tail2',
  tail4: 'tail3',
  tail5: 'tail4',
};

export const BONE_NAMES = Object.keys(BONE_PARENT);

const LEG_TITLES = {
  foreLeft: 'fore left',
  foreRight: 'fore right',
  hindLeft: 'hind left',
  hindRight: 'hind right',
};

export const BONE_LABEL = {
  hip: 'hip',
  chest: 'chest',
  neckBase: 'neck base',
  neckTop: 'neck top',
  head: 'head',
};

for (const [prefix, title] of Object.entries(LEG_TITLES)) {
  BONE_LABEL[`${prefix}Root`] = `${title} root`;
  BONE_LABEL[`${prefix}Knee`] = `${title} knee`;
  BONE_LABEL[`${prefix}Ankle`] = `${title} ankle`;
  BONE_LABEL[`${prefix}Paw`] = `${title} paw`;
}

for (let i = 1; i <= 5; i += 1) {
  BONE_LABEL[`tail${i}`] = `tail ${i}`;
}

export function boneLabel(id) {
  return BONE_LABEL[id] || id;
}

export function attachmentRoot(name) {
  let current = name;
  while (BONE_PARENT[current]) current = BONE_PARENT[current];
  return current;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function restMetrics(partial = {}) {
  const n = { ...DOG_LEAN, ...partial };
  const bodyLen = lerp(0.92, 1.9, n.length);
  const width = lerp(0.7, 1.55, n.width);
  const height = lerp(0.88, 1.22, n.height);
  const rx = 0.17 * width;
  const ry = 0.185 * height * (0.88 + 0.24 * n.width);
  const legLen = lerp(0.58, 1.18, n.legLength);
  const thick = lerp(0.055, 0.11, n.legThickness) * (0.82 + 0.22 * (width / 1.2));
  const pawY = Math.max(0.035, thick * 0.42);
  const spineY = pawY + legLen;
  const joint = bodyLen * 0.3;
  const neckLen = lerp(0.16, 0.46, n.neckLength);
  const headR = lerp(0.2, 0.34, n.headSize);
  const tailLen = lerp(0.28, 1.25, n.tailLength);
  const curl = n.tailCurl;
  return {
    bodyLen,
    width,
    height,
    rx,
    ry,
    legLen,
    thick,
    pawY,
    spineY,
    joint,
    neckLen,
    headR,
    tailLen,
    curl,
    thigh: legLen * 0.5,
    shin: legLen * 0.42,
    foot: legLen * 0.2,
    tailSeg: tailLen / 5,
  };
}

function quatX(angle) {
  const half = angle * 0.5;
  return [Math.sin(half), 0, 0, Math.cos(half)];
}

// Straight bind pose. Leg rotations stay identity here; the puppet plants
// the feet with IK so the standing pose has a knee bend and paws on the ground.
export function buildRestLocal(partial) {
  const m = restMetrics(partial);
  const pose = {};
  const put = (name, position, rotation = [0, 0, 0, 1]) => {
    pose[name] = { position, rotation };
  };

  put('hip', [0, m.spineY, -m.joint]);
  put('chest', [0, m.spineY, m.joint]);

  const side = m.rx * 1.45;
  const foreZ = m.bodyLen * 0.09;
  const hindZ = -m.bodyLen * 0.06;
  const rootDrop = -m.ry * 0.2;

  for (const [prefix, x, z] of [
    ['foreLeft', side, foreZ],
    ['foreRight', -side, foreZ],
    ['hindLeft', side, hindZ],
    ['hindRight', -side, hindZ],
  ]) {
    put(`${prefix}Root`, [x, rootDrop, z]);
    put(`${prefix}Knee`, [0, -m.thigh, 0]);
    put(`${prefix}Ankle`, [0, -m.shin, 0]);
    put(`${prefix}Paw`, [0, -m.foot, 0]);
  }

  put('neckBase', [0, m.ry * 0.45, m.bodyLen * 0.16]);
  put('neckTop', [0, m.neckLen * 0.58, m.neckLen * 0.5]);
  put('head', [0, m.headR * 0.22, m.headR * 0.7]);

  // Positive X rotation lifts a segment whose child sits on local −Z, so the tail curls up and back.
  const tailQ = quatX(0.18 + m.curl * 0.55);
  put('tail1', [0, m.ry * 0.28, -m.rx * 0.4], tailQ);
  for (let i = 2; i <= 5; i += 1) put(`tail${i}`, [0, 0, -m.tailSeg], tailQ);

  return { pose, metrics: m };
}
