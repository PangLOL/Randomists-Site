import { headingOnScreenEdge, peerRelativeHeading } from '../shared/peerHeading.js';

const ICON_COLORS = ['#2f6fe0', '#e23b2f', '#f0c14a', '#3ddc84', '#d946ef', '#00b4e6'];

export function mountPeerCompass(root = document.getElementById('peer-compass')) {
  if (!root) {
    return { update() {} };
  }
  const icons = new Map();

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

  return {
    update({ visible, fromX, fromZ, viewYaw, peers, insets }) {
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
      const width = window.innerWidth;
      const height = window.innerHeight;
      const inset = {
        top: insets?.top ?? 22,
        right: insets?.right ?? 22,
        bottom: insets?.bottom ?? 22,
        left: insets?.left ?? 22,
      };
      list.forEach((peer, index) => {
        const icon = iconFor(peer.id, index);
        const relative = peerRelativeHeading({
          fromX,
          fromZ,
          toX: peer.x,
          toZ: peer.z,
          viewYaw,
        });
        const edge = headingOnScreenEdge(relative, width, height, 22);
        const x = Math.min(width - inset.right, Math.max(inset.left, edge.x));
        let y = Math.min(height - inset.bottom, Math.max(inset.top, edge.y));
        if (edge.y <= 22 + 1) y = Math.max(y, inset.top);
        if (edge.y >= height - 22 - 1) y = Math.min(y, height - inset.bottom);
        icon.style.transform = `translate(${x}px, ${y}px)`;
        icon.title = peer.ride === 'kart' || peer.ride === 'car' ? 'Driving' : 'On foot';
      });
    },
  };
}
