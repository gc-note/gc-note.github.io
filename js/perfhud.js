import { profile } from './auth.js';
import { el } from './util.js';

const KEY = 'gn.hud';
const TESTERS = ['anthd911@gachon.ac.kr'];

export const hudAllowed = () => TESTERS.includes(String(profile()?.email ?? '').toLowerCase());
const hudOn = () => localStorage.getItem(KEY) === '1';

let stop = null;

function start(signal) {
  stop?.();
  const box = el('div', { class: 'perf-hud' }, '');
  document.body.append(box);
  let last = performance.now();
  let frames = [];
  let shown = last;
  let id = 0;
  const tick = (now) => {
    frames.push(now - last);
    last = now;
    if (now - shown > 500) {
      shown = now;
      const total = frames.reduce((a, b) => a + b, 0);
      const worst = Math.max(...frames);
      const slow = frames.filter((f) => f > 24).length;
      box.textContent = `${Math.round((frames.length * 1000) / total)} fps  worst ${Math.round(worst)} ms  slow ${slow}/${frames.length}`;
      frames = [];
    }
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  stop = () => {
    cancelAnimationFrame(id);
    box.remove();
    stop = null;
  };
  signal?.addEventListener('abort', () => stop?.());
}

export function initHud(signal) {
  if (hudAllowed() && hudOn()) start(signal);
}

export function hudSwitch(signal) {
  if (!hudAllowed()) return null;
  return el('label', { class: 'switch-row' }, el('span', {}, 'Frame Time Overlay', el('small', {}, 'Shows fps while scrolling')),
    el('input', {
      type: 'checkbox',
      role: 'switch',
      checked: hudOn(),
      onchange: (e) => {
        localStorage.setItem(KEY, e.target.checked ? '1' : '0');
        if (e.target.checked) start(signal);
        else stop?.();
      }
    }));
}
