import * as THREE from 'three';
import { applyPatch, configHash, normalizeConfig } from '../shared/avatarConfig.js';
import { samplePoses } from '../shared/pose.js';
import { vehicleBumpRadius } from '../shared/vehicleBump.js';
import { applyAvatarConfig, clearKartDriverPose, createAvatar, poseKartDriver, updateAvatar } from './avatar.js';
import { BUILD_BY_ID, createCoupe, spinWheels } from './car.js';
import { COUPE_NOSE_YAW, damp, dampAngle } from './facing.js';
import { createKart, paintKart } from './kart.js';
import { STREET_NOSE_YAW } from './prelude.js';
const KART_DRIVER_FIT = 0.5;
const _seat = new THREE.Vector3();

function disposeAvatar(root) {
  const seen = new Set();
  root.traverse((node) => {
    node.geometry?.dispose();
    const materials = node.material
      ? (Array.isArray(node.material) ? node.material : [node.material])
      : [];
    for (const material of materials) {
      if (seen.has(material)) continue;
      seen.add(material);
      material.map?.dispose();
      material.dispose();
    }
  });
}

function poseSample(pose, hash) {
  return {
    x: pose.x,
    y: pose.y,
    z: pose.z,
    yaw: pose.yaw || 0,
    speed: pose.speed || 0,
    sitting: pose.sitting === true,
    vx: pose.vx || 0,
    vz: pose.vz || 0,
    ride: pose.ride || '',
    rideId: pose.rideId || '',
    hash,
    t: performance.now(),
  };
}

function makeKart(config) {
  const mesh = createKart(config?.kartColor || '#2f6fe0', config?.kartPaint || '');
  mesh.userData.rideId = 'personal';
  return mesh;
}

function makeCar(rideId) {
  const build = BUILD_BY_ID[rideId] || BUILD_BY_ID.street;
  const group = createCoupe(build);
  group.rotation.y = build.id === 'street' ? STREET_NOSE_YAW : COUPE_NOSE_YAW;
  group.userData.rideId = build.id;
  return group;
}

export function createRemoteAvatars(scene, { onNeed }) {
  const people = new Map();

  function hideVehicle(entry) {
    if (!entry.vehicle) return;
    entry.vehicle.visible = false;
  }

  function ensureVehicle(entry, ride, rideId) {
    const key = `${ride}:${rideId || ''}`;
    if (entry.vehicle && entry.vehicleKey === key) {
      entry.vehicle.visible = true;
      return entry.vehicle;
    }
    if (entry.vehicle) {
      scene.remove(entry.vehicle);
      disposeAvatar(entry.vehicle);
    }
    const rig = new THREE.Group();
    rig.name = `remote-vehicle-${ride}`;
    rig.rotation.order = 'YXZ';
    const mesh = ride === 'kart' ? makeKart(entry.config) : makeCar(rideId);
    rig.add(mesh);
    rig.userData.mesh = mesh;
    scene.add(rig);
    entry.vehicle = rig;
    entry.vehicleKey = key;
    return rig;
  }

  function remove(id) {
    const entry = people.get(id);
    if (!entry) return;
    scene.remove(entry.avatar);
    disposeAvatar(entry.avatar);
    if (entry.vehicle) {
      scene.remove(entry.vehicle);
      disposeAvatar(entry.vehicle);
    }
    people.delete(id);
  }

  function upsert(peer) {
    const config = normalizeConfig(peer.config);
    let entry = people.get(peer.id);
    if (!entry) {
      const avatar = createAvatar(config);
      avatar.name = `remote-${peer.id}`;
      scene.add(avatar);
      entry = {
        id: peer.id,
        avatar,
        config,
        hash: peer.hash,
        samples: [],
        shown: null,
        vehicle: null,
        vehicleKey: '',
        travel: 0,
      };
      people.set(peer.id, entry);
    } else if (entry.hash !== peer.hash) {
      entry.config = config;
      entry.hash = peer.hash;
      applyAvatarConfig(entry.avatar, config);
      if (entry.vehicle?.userData.mesh && entry.shown?.ride === 'kart') {
        paintKart(entry.vehicle.userData.mesh, config.kartColor, config.kartPaint);
      }
    }
    if (peer.pose && entry.samples.length === 0) {
      const sample = poseSample(peer.pose, peer.hash);
      entry.samples.push(sample);
      entry.shown = { ...sample };
      entry.avatar.position.set(peer.pose.x, peer.pose.y, peer.pose.z);
      entry.avatar.rotation.y = peer.pose.yaw || 0;
    }
  }

  function seatKart(entry, yaw) {
    const kart = entry.vehicle?.userData.mesh;
    const fit = KART_DRIVER_FIT;
    const height = entry.config.sliders.height;
    const girth = entry.config.sliders.girth;
    entry.avatar.visible = true;
    entry.avatar.scale.set(girth * fit, (height / 1.75) * fit, girth * fit);
    const seat = kart?.userData.seat;
    if (kart && seat) {
      kart.localToWorld(_seat.copy(seat));
      entry.avatar.position.copy(_seat);
    } else {
      entry.avatar.position.set(entry.shown.x, entry.shown.y + 0.18, entry.shown.z);
    }
    entry.avatar.rotation.set(0, yaw, 0);
    poseKartDriver(entry.avatar, 0);
  }

  function restoreWalker(entry) {
    applyAvatarConfig(entry.avatar, entry.config);
    clearKartDriverPose(entry.avatar);
    entry.avatar.visible = true;
  }

  return {
    welcome(peers) {
      const keep = new Set(peers.map((peer) => peer.id));
      for (const id of [...people.keys()]) {
        if (!keep.has(id)) remove(id);
      }
      for (const peer of peers) upsert(peer);
    },
    upsert,
    remove,
    clear() {
      for (const id of [...people.keys()]) remove(id);
    },
    pose(message) {
      const entry = people.get(message.id);
      if (!entry) return;
      entry.samples.push(poseSample(message, message.hash));
      if (entry.samples.length > 20) entry.samples.shift();
      if (message.hash && message.hash !== entry.hash) onNeed(message.id, message.hash);
    },
    async delta(message) {
      const entry = people.get(message.id);
      if (!entry) {
        onNeed(message.id, message.hash);
        return;
      }
      const next = applyPatch(entry.config, message.patch);
      const hash = await configHash(next);
      if (hash !== message.hash) {
        onNeed(message.id, message.hash);
        return;
      }
      entry.config = next;
      entry.hash = hash;
      applyAvatarConfig(entry.avatar, next);
      if (entry.vehicle?.userData.mesh && entry.shown?.ride === 'kart') {
        paintKart(entry.vehicle.userData.mesh, next.kartColor, next.kartPaint);
      }
    },
    async config(message) {
      const config = normalizeConfig(message.config);
      const hash = await configHash(config);
      if (message.hash && hash !== message.hash) return;
      upsert({ id: message.id, config, hash, pose: null });
    },
    count() {
      return people.size;
    },
    list() {
      return [...people.values()].map((entry) => entry.avatar);
    },
    peers() {
      return [...people.values()].map((entry) => {
        const shown = entry.shown || entry.samples[entry.samples.length - 1] || { x: 0, y: 0, z: 0, yaw: 0 };
        return {
          id: entry.id,
          x: shown.x,
          y: shown.y,
          z: shown.z,
          yaw: shown.yaw,
          vx: shown.vx || 0,
          vz: shown.vz || 0,
          ride: shown.ride || '',
          rideId: shown.rideId || '',
          radius: vehicleBumpRadius(shown.ride),
        };
      });
    },
    update(dt) {
      const now = performance.now();
      for (const entry of people.values()) {
        const sample = samplePoses(entry.samples, now);
        if (!sample) continue;
        if (!entry.shown) entry.shown = { ...sample };
        else {
          entry.shown.x = damp(entry.shown.x, sample.x, 14, dt);
          entry.shown.y = damp(entry.shown.y, sample.y, 14, dt);
          entry.shown.z = damp(entry.shown.z, sample.z, 14, dt);
          entry.shown.yaw = dampAngle(entry.shown.yaw, sample.yaw, 14, dt);
          entry.shown.speed = damp(entry.shown.speed || 0, sample.speed || 0, 12, dt);
          entry.shown.vx = sample.vx || 0;
          entry.shown.vz = sample.vz || 0;
          entry.shown.sitting = sample.sitting;
          entry.shown.ride = sample.ride || '';
          entry.shown.rideId = sample.rideId || '';
        }
        const ride = entry.shown.ride;
        if (entry.rideShown !== ride) {
          if (ride !== 'kart' && ride !== 'car') restoreWalker(entry);
          entry.rideShown = ride;
        }
        if (ride === 'kart' || ride === 'car') {
          const vehicle = ensureVehicle(entry, ride, entry.shown.rideId);
          vehicle.position.set(entry.shown.x, entry.shown.y, entry.shown.z);
          vehicle.rotation.y = entry.shown.yaw;
          entry.travel += (entry.shown.speed || 0) * dt;
          spinWheels(vehicle.userData.mesh, entry.travel);
          if (ride === 'kart') seatKart(entry, entry.shown.yaw);
          else entry.avatar.visible = false;
        } else {
          hideVehicle(entry);
          entry.avatar.visible = true;
          entry.avatar.position.set(entry.shown.x, entry.shown.y, entry.shown.z);
          entry.avatar.rotation.y = entry.shown.yaw;
          updateAvatar(entry.avatar, dt, entry.shown.speed || 0, Boolean(entry.shown.sitting));
        }
      }
    },
  };
}
