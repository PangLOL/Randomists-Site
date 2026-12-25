import { headingOffset, peerRelativeHeading } from '../shared/peerHeading.js';

const ICON_COLORS = ['#2f6fe0', '#e23b2f', '#f0c14a', '#3ddc84', '#d946ef', '#00b4e6'];

export function mountPeerCompass(root = document.getElementById('peer-compass')) {
  if (!root) {
    return { update() {} };
  }
  const ring = root.querySelector('.peer-compass-ring') || root;
  const icons = new Map();

  function iconFor(id, index) {
    let icon = icons.get(id);
    if (icon) return icon;
    icon = document.createElement('span');
    icon.className = 'peer-compass-icon';
    icon.style.background = ICON_COLORS[index % ICON_COLORS.length];
    ring.append(icon);
    icons.set(id, icon);
    return icon;
  }

  return {
    update({ visible, fromX, fromZ, viewYaw, peers }) {
      const list = Array.isArray(peers) ? peers : [];
      const show = Boolean(visible) && list.length > 0;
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
      const radius = 22;
      list.forEach((peer, index) => {
        const icon = iconFor(peer.id, index);
        const relative = peerRelativeHeading({
          fromX,
          fromZ,
          toX: peer.x,
          toZ: peer.z,
          viewYaw,
        });
        const offset = headingOffset(relative, radius);
        icon.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
        icon.title = peer.ride === 'kart' || peer.ride === 'car' ? 'Driving' : 'On foot';
      });
    },
  };
}
