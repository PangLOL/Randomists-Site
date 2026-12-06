// Two clients, one local Durable Object. Run with: npm run test:room
// Requires `npm install` so wrangler is available. Does not deploy anything.

import { spawn } from 'node:child_process';
import { configHash, defaultConfig } from '../shared/avatarConfig.js';

const port = 8787;
const base = `http://127.0.0.1:${port}`;

function waitForReady(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Room server did not start\n${log.slice(-2000)}`)), 90000);
    let poll = 0;
    const pump = (chunk) => {
      log += chunk.toString();
    };
    child.stdout.on('data', pump);
    child.stderr.on('data', pump);
    child.on('exit', (code) => {
      clearTimeout(timer);
      clearInterval(poll);
      reject(new Error(`wrangler exited ${code} before it was ready\n${log.slice(-2000)}`));
    });
    poll = setInterval(async () => {
      try {
        const response = await fetch(`${base}/`);
        if (response.ok) {
          clearTimeout(timer);
          clearInterval(poll);
          resolve();
        }
      } catch {
        // Not listening yet.
      }
    }, 250);
  });
}

let log = '';

function connect(code) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/rooms/${code}/ws`);
    const messages = [];
    const waiters = [];
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      messages.push(message);
      for (const waiter of [...waiters]) {
        if (waiter.match(message)) {
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
    });
    socket.onerror = () => reject(new Error('socket error'));
    socket.onopen = () => resolve({
      socket,
      messages,
      send(message) {
        socket.send(JSON.stringify(message));
      },
      waitFor(match, timeout = 5000) {
        const index = messages.findIndex(match);
        if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
        return new Promise((resolveWait, rejectWait) => {
          const timer = setTimeout(() => rejectWait(new Error(`timed out waiting. saw ${messages.map((m) => m.t).join(',')}`)), timeout);
          waiters.push({
            match,
            resolve(message) {
              clearTimeout(timer);
              const found = messages.findIndex(match);
              if (found >= 0) messages.splice(found, 1);
              resolveWait(message);
            },
          });
        });
      },
    });
  });
}

const child = spawn(
  process.execPath,
  ['node_modules/wrangler/bin/wrangler.js', 'dev', '--config', 'wrangler.jsonc', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0'],
  {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  },
);

function stopServer() {
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

try {
  await waitForReady(child);
  const created = await fetch(`${base}/rooms`, { method: 'POST' }).then((response) => response.json());
  if (!created.code || created.code.length !== 4) throw new Error(`bad room ${JSON.stringify(created)}`);

  const missing = await fetch(`${base}/rooms/ZZZZ`);
  if (missing.status !== 404) throw new Error(`missing room status ${missing.status}`);

  const hostConfig = defaultConfig();
  hostConfig.hat = 'crown';
  hostConfig.paint = 'data:image/png;base64,hostpaint';
  const guestConfig = defaultConfig();
  guestConfig.hat = 'bow';
  guestConfig.sliders.height = 1.62;
  guestConfig.paint = 'data:image/png;base64,guestpaint';

  const host = await connect(created.code);
  const guest = await connect(created.code);
  const hostHash = await configHash(hostConfig);
  const guestHash = await configHash(guestConfig);
  host.send({
    t: 'hello',
    id: 'host-player-1',
    config: hostConfig,
    hash: hostHash,
    pose: { x: 3, y: 0, z: 4, yaw: 0.2, speed: 0, sitting: false },
  });
  guest.send({
    t: 'hello',
    id: 'guest-player-2',
    config: guestConfig,
    hash: guestHash,
    pose: { x: 5, y: 0, z: 4, yaw: 1, speed: 0, sitting: false },
  });

  const hostWelcome = await host.waitFor((message) => message.t === 'welcome');
  const guestWelcome = await guest.waitFor((message) => message.t === 'welcome');
  const hostSeesGuest = hostWelcome.peers.find((peer) => peer.id === 'guest-player-2')
    || await host.waitFor((message) => message.t === 'joined' && message.id === 'guest-player-2');
  const guestSeesHost = guestWelcome.peers.find((peer) => peer.id === 'host-player-1')
    || await guest.waitFor((message) => message.t === 'joined' && message.id === 'host-player-1');
  if (guestSeesHost.config.hat !== 'crown' || guestSeesHost.config.paint !== hostConfig.paint) {
    throw new Error(`guest did not get the host look: ${JSON.stringify(guestSeesHost.config)}`);
  }
  if (hostSeesGuest.config.hat !== 'bow' || hostSeesGuest.config.paint !== guestConfig.paint) {
    throw new Error(`host did not get the guest look: ${JSON.stringify(hostSeesGuest.config)}`);
  }
  if (hostSeesGuest.config.sliders.height !== 1.62) throw new Error('guest height was not in the join snapshot');

  host.send({
    t: 'pose',
    x: 3.4,
    y: 0,
    z: 4.2,
    yaw: 0.4,
    speed: 2,
    sitting: false,
    hash: hostHash,
    seq: 1,
    paint: hostConfig.paint,
  });
  const pose = await guest.waitFor((message) => message.t === 'pose' && message.id === 'host-player-1');
  if (pose.paint || JSON.stringify(pose).includes('hostpaint')) throw new Error(`paint leaked onto a pose: ${JSON.stringify(pose)}`);
  if (pose.hash !== hostHash) throw new Error('pose is missing the config hash');

  const patched = structuredClone(hostConfig);
  patched.hat = 'beanie';
  const patch = { hat: 'beanie' };
  const patchedHash = await configHash(patched);
  host.send({ t: 'delta', patch, hash: patchedHash });
  const delta = await guest.waitFor((message) => message.t === 'delta' && message.id === 'host-player-1');
  if (delta.patch.hat !== 'beanie') throw new Error(`delta missing hat: ${JSON.stringify(delta)}`);
  if (delta.patch.paint) throw new Error('unchanged paint was included in the delta');

  await new Promise((resolve) => setTimeout(resolve, 60));
  host.send({
    t: 'pose',
    x: 3.5,
    y: 0,
    z: 4.2,
    yaw: 0.5,
    speed: 1,
    sitting: false,
    hash: 'ffffeeeeffffeeee',
    seq: 2,
  });
  const need = await host.waitFor((message) => message.t === 'need');
  if (!need) throw new Error('hash mismatch did not ask for the config');
  const asked = await guest.waitFor((message) => message.t === 'pose' && message.hash === 'ffffeeeeffffeeee');
  guest.send({ t: 'need', id: 'host-player-1', hash: asked.hash });
  const refresh = await host.waitFor((message) => message.t === 'need');
  if (refresh.t !== 'need') throw new Error('peer request did not reach the owner');

  host.socket.close();
  guest.socket.close();
  console.log(`live room ok (${created.code})`);
} catch (error) {
  console.error(error);
  console.error(log.slice(-3000));
  process.exitCode = 1;
} finally {
  stopServer();
}
