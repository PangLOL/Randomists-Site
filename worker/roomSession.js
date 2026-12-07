// In-memory room rules. The Durable Object stores and fans out the results.
// Nothing here imports the Workers runtime, so the same rules run under node:test.

import { applyPatch, configHash, normalizeConfig } from '../shared/avatarConfig.js';
import { buildPoseFrame, ROOM_LIMIT, sanitizePose } from '../shared/protocol.js';

export class RoomSession {
  constructor(members = []) {
    this.members = new Map();
    for (const member of members) {
      this.members.set(member.id, {
        id: member.id,
        config: normalizeConfig(member.config),
        hash: member.hash,
        pose: member.pose ? sanitizePose(member.pose) : null,
        lastPoseAt: 0,
      });
    }
  }

  size() {
    return this.members.size;
  }

  get(id) {
    return this.members.get(id) || null;
  }

  present(member) {
    return {
      id: member.id,
      config: member.config,
      hash: member.hash,
      pose: member.pose,
    };
  }

  list(exceptId) {
    const peers = [];
    for (const member of this.members.values()) {
      if (member.id === exceptId) continue;
      peers.push(this.present(member));
    }
    return peers;
  }

  join({ id, config, hash, pose }) {
    const replacing = this.members.has(id);
    if (!replacing && this.members.size >= ROOM_LIMIT) {
      return { ok: false, reason: 'full', limit: ROOM_LIMIT };
    }
    const member = {
      id,
      config: normalizeConfig(config),
      hash,
      pose: pose ? sanitizePose(pose) : null,
      lastPoseAt: 0,
    };
    this.members.set(id, member);
    return {
      ok: true,
      welcome: {
        t: 'welcome',
        id,
        limit: ROOM_LIMIT,
        peers: this.list(id),
      },
      joined: { t: 'joined', ...this.present(member) },
    };
  }

  leave(id) {
    if (!this.members.delete(id)) return null;
    return { t: 'left', id };
  }

  async handle(id, message, now = Date.now()) {
    const member = this.members.get(id);
    if (!member) return { error: 'Not in the room' };
    if (!message || typeof message !== 'object') return { error: 'Bad message' };

    if (message.t === 'pose') {
      if (member.lastPoseAt && now - member.lastPoseAt < 40) return { drop: true };
      const frame = buildPoseFrame(
        id,
        message,
        typeof message.hash === 'string' ? message.hash : member.hash,
        message.seq || 0,
      );
      if (!frame) return { error: 'Bad pose' };
      member.lastPoseAt = now;
      member.pose = sanitizePose(frame);
      const result = { broadcastExcept: frame, pose: member.pose };
      if (frame.hash && frame.hash !== member.hash) result.sendToSelf = { t: 'need' };
      return result;
    }

    if (message.t === 'delta') {
      if (!message.patch || typeof message.patch !== 'object' || Array.isArray(message.patch)) {
        return { error: 'Bad delta' };
      }
      const next = applyPatch(member.config, message.patch);
      const hash = await configHash(next);
      if (hash !== message.hash) return { sendToSelf: { t: 'need' } };
      member.config = next;
      member.hash = hash;
      return {
        persist: true,
        broadcastExcept: { t: 'delta', id, patch: message.patch, hash },
      };
    }

    if (message.t === 'config') {
      if (!message.config || typeof message.config !== 'object') return { error: 'Bad config' };
      const config = normalizeConfig(message.config);
      const hash = await configHash(config);
      if (typeof message.hash === 'string' && message.hash !== hash) return { sendToSelf: { t: 'need' } };
      member.config = config;
      member.hash = hash;
      return {
        persist: true,
        broadcastExcept: { t: 'config', id, config, hash },
      };
    }

    if (message.t === 'need') {
      if (typeof message.id !== 'string') return { error: 'Bad request' };
      const target = this.members.get(message.id);
      if (!target) return {};
      if (typeof message.hash === 'string' && message.hash !== target.hash) {
        return { sendToId: target.id, message: { t: 'need' } };
      }
      return {
        sendToSelf: {
          t: 'config',
          id: target.id,
          config: target.config,
          hash: target.hash,
        },
      };
    }

    return {};
  }
}

// Drop stored members whose socket is gone. Pose on the live socket wins
// over the pose column, which is only a fallback from the last join.
export function membersFromStored(rows, liveSockets) {
  const livePose = new Map();
  for (const socket of liveSockets) {
    if (socket && typeof socket.id === 'string' && socket.id) {
      livePose.set(socket.id, socket.pose || null);
    }
  }
  const members = [];
  for (const row of rows) {
    if (!livePose.has(row.id)) continue;
    let config = row.config;
    if (typeof config === 'string') config = JSON.parse(config);
    let storedPose = row.pose;
    if (typeof storedPose === 'string' && storedPose) storedPose = JSON.parse(storedPose);
    const pose = livePose.get(row.id) || storedPose || null;
    members.push({
      id: row.id,
      config: normalizeConfig(config),
      hash: row.hash,
      pose,
    });
  }
  return members;
}
