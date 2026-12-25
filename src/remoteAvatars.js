import { applyPatch, configHash, normalizeConfig } from '../shared/avatarConfig.js';
import { samplePoses } from '../shared/pose.js';
import { applyAvatarConfig, createAvatar, updateAvatar } from './avatar.js';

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

export function createRemoteAvatars(scene, { onNeed }) {
  const people = new Map();

  function remove(id) {
    const entry = people.get(id);
    if (!entry) return;
    scene.remove(entry.avatar);
    disposeAvatar(entry.avatar);
    people.delete(id);
  }

  function upsert(peer) {
    const config = normalizeConfig(peer.config);
    let entry = people.get(peer.id);
    if (!entry) {
      const avatar = createAvatar(config);
      avatar.name = `remote-${peer.id}`;
      scene.add(avatar);
      entry = { avatar, config, hash: peer.hash, samples: [] };
      people.set(peer.id, entry);
    } else if (entry.hash !== peer.hash) {
      entry.config = config;
      entry.hash = peer.hash;
      applyAvatarConfig(entry.avatar, config);
    }
    if (peer.pose && entry.samples.length === 0) {
      entry.samples.push({ ...peer.pose, hash: peer.hash, t: performance.now() });
      entry.avatar.position.set(peer.pose.x, peer.pose.y, peer.pose.z);
      entry.avatar.rotation.y = peer.pose.yaw || 0;
    }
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
      entry.samples.push({
        x: message.x,
        y: message.y,
        z: message.z,
        yaw: message.yaw,
        speed: message.speed,
        sitting: message.sitting === true,
        hash: message.hash,
        t: performance.now(),
      });
      if (entry.samples.length > 12) entry.samples.shift();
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
    update(dt) {
      const now = performance.now();
      for (const entry of people.values()) {
        const sample = samplePoses(entry.samples, now);
        if (!sample) continue;
        entry.avatar.position.set(sample.x, sample.y, sample.z);
        entry.avatar.rotation.y = sample.yaw;
        updateAvatar(entry.avatar, dt, sample.speed || 0, Boolean(sample.sitting));
      }
    },
  };
}
