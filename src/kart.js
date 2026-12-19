import * as THREE from 'three';

// Lighter and shorter than the private car, with a quicker wheel and a
// lower top speed. Mass is relative to the car: the same surface impulse
// changes the kart's velocity by 1/mass.
export const KART_HANDLING = {
  id: 'kart',
  name: 'Go-kart',
  mass: 0.55,
  topSpeed: 22,
  reverse: 0.4,
  accel: 27,
  brake: 38,
  coast: 1.15,
  steer: 2.65,
  grip: 0.94,
  wheelBase: 1.04,
  halfTrack: 0.46,
  collide: 0.85,
  tireR: 0.17,
  halfW: 0.58,
  halfL: 0.96,
};

// Private car, street build, for the comparison. Top speed on the circuit
// comes from driveMax(); these are the rates the drive loop uses.
export const CAR_HANDLING = {
  mass: 1,
  accel: 16,
  brake: 30,
  coast: 1.8,
  steerBase: 1.1,
  wheelBase: 1.25,
  halfTrack: 0.76,
};

// Steering wheel, facing the seated driver. Hands grip the rim at this radius.
export const KART_STEER_WHEEL = { y: 0.63, z: -0.13, grip: 0.1 };

// Half of one seated torso thickness: 0.44 m times seated scale 0.56, then halved.
// The seat stays this far forward of its original place on every kart,
// parked or driven. Nose is local −Z.
export const KART_SEAT_SHIFT = 0.1232;

// Staggered start on the pit asphalt, in front of the pit buildings.
// Along-track x stays where the grass grid was. Nose points toward world -X,
// so the lap leaves the grid counterclockwise. Slot 4 stays empty.
const PIT_BAYS = [
  { id: 'kart-red', name: 'Red', color: '#e23b2f', x: 204.3, z: 176.1 },
  { id: 'kart-yellow', name: 'Yellow', color: '#f0c14a', x: 207.5, z: 174.3 },
  { id: 'kart-blue', name: 'Blue', color: '#2f6fe0', x: 210.7, z: 176.1 },
];

export const KART_PADDOCK = PIT_BAYS.map((bay) => ({
  ...bay,
  y: 0.06,
  yaw: Math.PI / 2,
}));

export function createKart(color) {
  const group = new THREE.Group();
  group.name = 'go-kart';
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.18 });
  const frame = new THREE.MeshStandardMaterial({ color: '#1c1c1c', roughness: 0.55, metalness: 0.35 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.92 });
  const rim = new THREE.MeshStandardMaterial({ color: '#d9dde3', metalness: 0.8, roughness: 0.28 });
  const seatMat = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.7 });

  const add = (geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Nose is local −Z. Open tub, no roof, wheels outside the pods.
  add(new THREE.BoxGeometry(0.62, 0.05, 1.35), frame, 0, 0.24, 0.05);
  add(new THREE.BoxGeometry(0.08, 0.08, 1.45), frame, 0.34, 0.22, 0.02);
  add(new THREE.BoxGeometry(0.08, 0.08, 1.45), frame, -0.34, 0.22, 0.02);
  add(new THREE.BoxGeometry(0.7, 0.1, 0.42), paint, 0, 0.3, -0.72);
  add(new THREE.BoxGeometry(0.78, 0.16, 0.55), paint, 0, 0.32, 0.42);
  const cushion = add(new THREE.BoxGeometry(0.36, 0.22, 0.34), seatMat, 0, 0.42, 0.28 - KART_SEAT_SHIFT);
  const back = add(new THREE.BoxGeometry(0.34, 0.28, 0.08), seatMat, 0, 0.5, 0.46 - KART_SEAT_SHIFT);
  cushion.name = 'kart-seat';
  back.name = 'kart-seat-back';
  group.userData.seat = { cushion, back };
  add(new THREE.BoxGeometry(0.05, 0.32, 0.05), frame, 0.16, 0.62, 0.5);
  add(new THREE.BoxGeometry(0.05, 0.32, 0.05), frame, -0.16, 0.62, 0.5);
  add(new THREE.BoxGeometry(0.42, 0.04, 0.05), frame, 0, 0.78, 0.5);
  // 45° from horizontal, 1.25 times the previous length. Lower end stays on the
  // floor just behind the front bumper. Nose is local −Z, so the longer column
  // carries the wheel up and back along the same line, ahead of the driver.
  const columnBottom = new THREE.Vector3(0, 0.28, -0.48);
  const columnTop = new THREE.Vector3(0, KART_STEER_WHEEL.y, KART_STEER_WHEEL.z);
  const columnDir = columnTop.clone().sub(columnBottom);
  const column = add(
    new THREE.CylinderGeometry(0.012, 0.012, columnDir.length(), 8),
    frame,
    0,
    (columnTop.y + columnBottom.y) / 2,
    (columnTop.z + columnBottom.z) / 2,
  );
  column.name = 'steer-column';
  column.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), columnDir.normalize());
  const wheel = new THREE.TorusGeometry(0.11, 0.018, 8, 16);
  const steer = new THREE.Mesh(wheel, rim);
  steer.name = 'steer-wheel';
  steer.position.set(0, KART_STEER_WHEEL.y, KART_STEER_WHEEL.z);
  // Torus lies in XY. Tilt the top 45° toward the nose, local −Z.
  steer.rotation.x = -Math.PI / 4;
  steer.castShadow = true;
  group.add(steer);
  group.userData.steerWheel = steer;

  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.14, 16);
  const rimGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.15, 12);
  const spots = [
    [0.48, -0.52],
    [-0.48, -0.52],
    [0.48, 0.52],
    [-0.48, 0.52],
  ];
  for (const [x, z] of spots) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.17, z);
    const tire = new THREE.Mesh(tireGeo, rubber);
    const rimMesh = new THREE.Mesh(rimGeo, rim);
    tire.rotation.z = Math.PI / 2;
    rimMesh.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    rimMesh.castShadow = true;
    pivot.add(tire, rimMesh);
    group.add(pivot);
    wheels.push(pivot);
  }

  group.userData.wheels = wheels;
  group.userData.vehicleKind = 'kart';
  group.userData.spec = {
    id: 'kart',
    tireR: KART_HANDLING.tireR,
    halfW: KART_HANDLING.halfW,
    halfL: KART_HANDLING.halfL,
    collide: KART_HANDLING.collide,
    spinAxis: 'x',
  };
  return group;
}
