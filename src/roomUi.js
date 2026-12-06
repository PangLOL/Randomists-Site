import { normalizeRoomCode } from '../shared/protocol.js';
import { roomLink, setWorkerOrigin, workerOrigin } from './roomClient.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function mountRoom({ onCreate, onJoin, onLeave, onToast }) {
  let code = '';
  let connected = false;
  let connecting = false;
  let others = 0;

  const toggle = el('button', 'presence-toggle room-toggle', 'Room');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'room-panel');

  const panel = el('section', 'presence-card room-card');
  panel.id = 'room-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'room-title');

  const head = el('div', 'presence-head');
  head.append(el('h2', 'presence-title', 'Room'));
  const close = el('button', 'presence-close', 'Close');
  close.type = 'button';
  head.append(close);

  const copy = el('p', 'presence-copy', 'Walk through each other. Share the code or the link. No room means you stay alone, like before.');
  const status = el('p', 'room-status', 'Single player');
  const codeLine = el('p', 'room-code');
  codeLine.hidden = true;

  const joinRow = el('div', 'room-join');
  const input = document.createElement('input');
  input.className = 'room-input';
  input.type = 'text';
  input.maxLength = 4;
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.inputMode = 'text';
  input.placeholder = 'Code';
  input.setAttribute('aria-label', 'Room code');
  const join = el('button', 'presence-primary', 'Join');
  join.type = 'button';
  joinRow.append(input, join);

  const actions = el('div', 'presence-actions');
  const create = el('button', 'presence-primary', 'Create room');
  create.type = 'button';
  const copyLink = el('button', 'presence-secondary', 'Copy link');
  copyLink.type = 'button';
  copyLink.hidden = true;
  const leave = el('button', 'presence-secondary', 'Leave');
  leave.type = 'button';
  leave.hidden = true;
  actions.append(create, copyLink, leave);

  const serverNote = el('p', 'presence-copy');
  const serverInput = document.createElement('input');
  serverInput.className = 'room-input room-server';
  serverInput.type = 'url';
  serverInput.placeholder = 'https://randomists-multiplayer-preview.example.workers.dev';
  serverInput.setAttribute('aria-label', 'Room server origin');
  serverInput.autocomplete = 'off';
  if (import.meta.env.DEV) {
    serverNote.textContent = 'This preview uses the local room server. In another terminal: npm run room';
  } else {
    serverInput.value = workerOrigin();
    serverNote.textContent = workerOrigin()
      ? 'Room server for this browser. Copy link includes it, so the other phone can open the link as-is.'
      : 'Deploy the preview worker with npx wrangler deploy, then paste its https://….workers.dev origin here. Copy link will include it.';
  }

  panel.append(head, copy, status, codeLine, joinRow, actions);
  if (!import.meta.env.DEV) {
    const saveServer = el('button', 'presence-secondary', 'Save server');
    saveServer.type = 'button';
    saveServer.addEventListener('click', () => {
      setWorkerOrigin(serverInput.value);
      serverNote.textContent = workerOrigin()
        ? 'Saved on this device. Create or join again.'
        : 'Paste the worker origin, including https://.';
      onToast?.(workerOrigin() ? 'Room server saved.' : 'Enter the room server address.');
    });
    panel.append(serverNote, serverInput, saveServer);
  } else {
    panel.append(serverNote);
  }

  function render() {
    const inRoom = connected && code;
    codeLine.hidden = !inRoom;
    codeLine.textContent = code;
    copyLink.hidden = !inRoom;
    leave.hidden = !inRoom;
    create.hidden = inRoom;
    joinRow.hidden = inRoom;
    if (connecting && code) status.textContent = `Joining ${code}…`;
    else if (inRoom) status.textContent = others > 0 ? `${others + 1} in this room` : 'Waiting for someone with the code';
    else status.textContent = 'Single player';
    toggle.textContent = inRoom ? (others > 0 ? `Room ${others + 1}` : 'Room') : 'Room';
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  create.addEventListener('click', () => onCreate?.());
  join.addEventListener('click', () => onJoin?.(input.value));
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      onJoin?.(input.value);
    }
  });
  leave.addEventListener('click', () => onLeave?.());
  copyLink.addEventListener('click', async () => {
    if (!import.meta.env.DEV && serverInput.value.trim()) setWorkerOrigin(serverInput.value);
    const link = roomLink(code);
    try {
      await navigator.clipboard.writeText(link);
      onToast?.('Link copied.');
    } catch {
      window.prompt('Copy this room link', link);
    }
  });

  document.body.append(toggle, panel);
  render();

  return {
    close() {
      setOpen(false);
    },
    isOpen() {
      return !panel.hidden;
    },
    setRoom({
      nextCode = code,
      nextConnected = connected,
      nextConnecting = connecting,
      nextOthers = others,
      open = false,
    }) {
      code = nextCode || '';
      connected = nextConnected && Boolean(code);
      connecting = Boolean(nextConnecting);
      others = nextOthers;
      if (code) input.value = code;
      render();
      if (open) setOpen(true);
    },
    fillCode(value) {
      const normal = normalizeRoomCode(String(value || '').replace(/\s+/g, ''));
      if (normal) input.value = normal;
    },
  };
}
