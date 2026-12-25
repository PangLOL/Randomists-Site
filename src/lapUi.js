import { formatLapTime } from '../shared/leaderboard.js';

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

  document.getElementById('app')?.append(timer);

  const timerLabel = timer.querySelector('#lap-timer-label');
  const timerValue = timer.querySelector('#lap-timer-value');
  const timerLast = timer.querySelector('#lap-timer-last');

  return {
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
