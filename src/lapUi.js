import { BOARD_SIZE, formatLapTime } from '../shared/leaderboard.js';
import { placeLabel } from './positionMarker.js';

export function mountLapUi() {
  const timer = document.createElement('div');
  timer.id = 'lap-timer';
  timer.className = 'lap-timer';
  timer.hidden = true;
  timer.innerHTML = `
    <p class="lap-timer-label" id="lap-timer-label">Lap</p>
    <p class="lap-timer-value" id="lap-timer-value">0:00.000</p>
    <p class="lap-timer-last" id="lap-timer-last" hidden></p>
  `;

  const board = document.createElement('div');
  board.id = 'lap-board';
  board.className = 'lap-board';
  board.hidden = true;
  board.innerHTML = `
    <div class="lap-board-head">
      <p>Lap records</p>
      <button type="button" id="lap-board-toggle" aria-expanded="true">Hide</button>
    </div>
    <ol id="lap-board-list" class="lap-board-list"></ol>
    <p class="lap-board-note" id="lap-board-note">Best lap times. Shared on this preview.</p>
  `;

  const app = document.getElementById('app');
  app?.append(timer, board);

  const timerLabel = timer.querySelector('#lap-timer-label');
  const timerValue = timer.querySelector('#lap-timer-value');
  const timerLast = timer.querySelector('#lap-timer-last');
  const list = board.querySelector('#lap-board-list');
  const note = board.querySelector('#lap-board-note');
  const toggle = board.querySelector('#lap-board-toggle');
  let boardOpen = true;

  toggle.addEventListener('click', () => {
    boardOpen = !boardOpen;
    list.hidden = !boardOpen;
    note.hidden = !boardOpen;
    toggle.textContent = boardOpen ? 'Hide' : 'Show';
    toggle.setAttribute('aria-expanded', boardOpen ? 'true' : 'false');
  });

  function paintBoard(entries, shared) {
    list.replaceChildren();
    for (let place = 1; place <= BOARD_SIZE; place += 1) {
      const entry = entries[place - 1];
      const item = document.createElement('li');
      item.innerHTML = `<span class="lap-board-place">${placeLabel(place)}</span><span class="lap-board-name"></span><span class="lap-board-time"></span>`;
      item.querySelector('.lap-board-name').textContent = entry ? entry.name : '—';
      item.querySelector('.lap-board-time').textContent = entry ? formatLapTime(entry.timeMs) : '';
      list.append(item);
    }
    note.textContent = shared
      ? 'Best lap times. Shared on this preview.'
      : 'Best lap times. Showing this device until the preview store answers.';
  }

  return {
    showBoard() {
      board.hidden = false;
    },
    hideBoard() {
      board.hidden = true;
    },
    setBoard: paintBoard,
    setTimer({ visible, running, lapCount, currentMs, lastLapMs }) {
      timer.hidden = !visible;
      if (!visible) return;
      timerLabel.textContent = running ? `Lap ${lapCount + 1}` : 'Lap timer';
      timerValue.textContent = formatLapTime(running ? currentMs : lastLapMs || 0);
      if (lastLapMs != null) {
        timerLast.hidden = false;
        timerLast.textContent = `Last ${formatLapTime(lastLapMs)}`;
      } else {
        timerLast.hidden = true;
      }
    },
  };
}
