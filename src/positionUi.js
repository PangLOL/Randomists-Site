import { PLACE_MARKS, clampPosition, placeLabel } from './positionMarker.js';

export function mountPositionUi({ onPick, onCycle }) {
  const root = document.createElement('div');
  root.id = 'position-prompt';
  root.className = 'position-prompt';
  root.hidden = true;
  root.innerHTML = `
    <p class="position-lead">You have a starting position to fill in.</p>
    <p class="position-now" id="position-now">No position filled yet.</p>
    <div class="position-picks" role="group" aria-label="Starting position">
      ${[1, 2, 3, 4, 5]
        .map(
          (n) =>
            `<button type="button" data-pos="${n}" aria-pressed="false">${PLACE_MARKS[n].label}</button>`,
        )
        .join('')}
    </div>
    <button type="button" class="position-cycle" id="position-cycle">Next marker</button>
  `;
  document.getElementById('app')?.append(root);

  const now = root.querySelector('#position-now');
  const buttons = [...root.querySelectorAll('[data-pos]')];

  function paint(position) {
    const picked = clampPosition(position);
    now.textContent = picked
      ? `Position filled: ${placeLabel(picked)}.`
      : 'No position filled yet.';
    for (const button of buttons) {
      const on = Number(button.dataset.pos) === picked;
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.classList.toggle('is-picked', on);
    }
  }

  root.addEventListener('click', (event) => {
    const pick = event.target.closest?.('[data-pos]');
    if (pick) {
      onPick?.(Number(pick.dataset.pos));
      return;
    }
    if (event.target.closest?.('#position-cycle')) onCycle?.();
  });

  return {
    show() {
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
    },
    setPosition: paint,
  };
}
