import { COMPASS_ORBIT, compassOrbitPoints, headingOnOrbit, peerRelativeHeading } from '../shared/peerHeading.js';

const ICON_COLORS = ['#2f6fe0', '#e23b2f', '#f0c14a', '#3ddc84', '#d946ef', '#00b4e6'];

export function mountPeerCompass(root = document.getElementById('peer-compass')) {
  if (!root) {
    return { update() {} };
  }
  const icons = new Map();
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('peer-compass-orbit');
  svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  track.classList.add('peer-compass-track');
  svg.append(track);
  root.append(svg);

  function iconFor(id, index) {
    let icon = icons.get(id);
    if (icon) return icon;
    icon = document.createElement('span');
    icon.className = 'peer-compass-icon';
    icon.style.background = ICON_COLORS[index % ICON_COLORS.length];
    root.append(icon);
    icons.set(id, icon);
    return icon;
  }

  function stageSize() {
    const held = document.body.classList.contains('drive-landscape');
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    // The portrait drive hold lays the stage out as landscape and rotates it.
    if (held) return { width: viewHeight, height: viewWidth };
    return { width: viewWidth, height: viewHeight };
  }

  function orbitNow() {
    const timer = document.getElementById('lap-timer');
    if (!timer || timer.hidden) return COMPASS_ORBIT;
    // Layout offsets stay in the stage's own pixels when the drive hold
    // rotates #app. Screen rects would swap the timer onto the wrong axis.
    const timerWidth = timer.offsetWidth;
    const timerHeight = timer.offsetHeight;
    const timerTop = timer.offsetTop;
    if (timerWidth < 8 || timerHeight < 8) return COMPASS_ORBIT;
    return {
      ...COMPASS_ORBIT,
      timerWidth,
      timerHeight,
      timerTop,
    };
  }

  function drawTrack(width, height, orbit) {
    const points = compassOrbitPoints(width, height, orbit);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    const d = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    track.setAttribute('d', `${d} Z`);
  }

  return {
    update({ visible, showTrack, fromX, fromZ, viewYaw, peers }) {
      const list = Array.isArray(peers) ? peers : [];
      const show = Boolean(visible) && (list.length > 0 || showTrack);
      root.hidden = !show;
      if (!show) {
        for (const icon of icons.values()) icon.remove();
        icons.clear();
        return;
      }
      const keep = new Set(list.map((peer) => peer.id));
      for (const [id, icon] of icons) {
        if (!keep.has(id)) {
          icon.remove();
          icons.delete(id);
        }
      }
      const { width, height } = stageSize();
      const orbit = orbitNow();
      drawTrack(width, height, orbit);
      list.forEach((peer, index) => {
        const icon = iconFor(peer.id, index);
        const relative = peerRelativeHeading({
          fromX,
          fromZ,
          toX: peer.x,
          toZ: peer.z,
          viewYaw,
        });
        const point = headingOnOrbit(relative, width, height, orbit);
        icon.style.transform = `translate(${point.x}px, ${point.y}px)`;
        icon.title = peer.ride === 'kart' || peer.ride === 'car' ? 'Driving' : 'On foot';
      });
    },
  };
}
