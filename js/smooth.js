import { corners } from './render.js';
import { el, icon } from './util.js';

const KEY = 'gn.smoothing';
const LEVELS = { off: null, low: { sigma: 2.5, limit: 1.2, hook: 6 }, medium: { sigma: 5, limit: 2.5, hook: 9 }, high: { sigma: 9, limit: 4.5, hook: 12 } };
const HOOK_MIN = 0.5;
const HOOK_PULL = 0.85;
const STRAIGHT = 0.96;
const SHORT = 14;
const CORNER_REACH = 6;
const STEPS = 8;

export const smoothingLevel = () => (localStorage.getItem(KEY) in LEVELS ? localStorage.getItem(KEY) : 'low');

function straightenTail(pts, reach) {
  const n = pts.length;
  if (n < 6) return pts;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let j = n - 1;
  let run = 0;
  while (j > 0 && run < reach) {
    run += dist(pts[j], pts[j - 1]);
    j--;
  }
  if (j < 3 || run < reach * 0.6) return pts;
  let k = j;
  let body = 0;
  while (k > 0 && body < reach * 3) {
    body += dist(pts[k], pts[k - 1]);
    k--;
  }
  if (body < reach * 2.5) return pts;
  const chord = dist(pts[j], pts[k]);
  if (chord / body < STRAIGHT) return pts;
  const bx = (pts[j][0] - pts[k][0]) / chord;
  const by = (pts[j][1] - pts[k][1]) / chord;
  const tx = pts[n - 1][0] - pts[j][0];
  const ty = pts[n - 1][1] - pts[j][1];
  const tl = Math.hypot(tx, ty);
  if (tl < reach * 0.25) return pts;
  const turn = Math.acos(Math.max(-1, Math.min(1, (bx * tx + by * ty) / tl)));
  if (turn < HOOK_MIN) return pts;
  const out = pts.slice();
  let along = 0;
  for (let i = j + 1; i < n; i++) {
    along += dist(pts[i], pts[i - 1]);
    const gx = pts[j][0] + bx * along;
    const gy = pts[j][1] + by * along;
    out[i] = [Math.round((pts[i][0] + (gx - pts[i][0]) * HOOK_PULL) * 100) / 100, Math.round((pts[i][1] + (gy - pts[i][1]) * HOOK_PULL) * 100) / 100, pts[i][2]];
  }
  return out;
}

function straightenHooks(pts, reach) {
  const end = straightenTail(pts, reach);
  return straightenTail(end.slice().reverse(), reach).reverse();
}

export function smoothStroke(pts, scale, level = smoothingLevel()) {
  const preset = LEVELS[level];
  if (!preset || pts.length < 3) return pts;
  pts = straightenHooks(pts, preset.hook / scale);
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  if (at.at(-1) * scale < SHORT) return pts;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const sigma = Math.min(preset.sigma / scale, extent / 8);
  const limit = preset.limit / scale;
  const fixed = [0, ...[...corners(pts, CORNER_REACH / scale)].sort((a, b) => a - b), pts.length - 1];
  const out = pts.slice();
  for (let part = 1; part < fixed.length; part++) {
    const first = fixed[part - 1];
    const last = fixed[part];
    let seg = first;
    const sample = (s) => {
      while (seg > first && at[seg] > s) seg--;
      while (seg < last - 1 && at[seg + 1] < s) seg++;
      const t = Math.max(0, Math.min(1, (s - at[seg]) / (at[seg + 1] - at[seg] || 1)));
      return [pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t, pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t];
    };
    for (let i = first + 1; i < last; i++) {
      const radius = Math.min(2.5 * sigma, at[i] - at[first], at[last] - at[i]);
      let x = 0;
      let y = 0;
      let total = 0;
      for (let k = -STEPS; k <= STEPS; k++) {
        const offset = (radius * k) / STEPS;
        const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
        const [px, py] = sample(at[i] + offset);
        x += px * weight;
        y += py * weight;
        total += weight;
      }
      const dx = x / total - pts[i][0];
      const dy = y / total - pts[i][1];
      const k = Math.min(1, limit / (Math.hypot(dx, dy) || 1));
      out[i] = [Math.round((pts[i][0] + dx * k) * 100) / 100, Math.round((pts[i][1] + dy * k) * 100) / 100, pts[i][2]];
    }
  }
  return out;
}

export function smoothingControl() {
  const buttons = Object.keys(LEVELS).map((level) => el('button', {
    class: smoothingLevel() === level ? 'on' : '',
    onclick: () => {
      localStorage.setItem(KEY, level);
      for (const button of buttons) button.classList.toggle('on', button.textContent.toLowerCase() === level);
    }
  }, level[0].toUpperCase() + level.slice(1)));
  return el('div', { class: 'smoothing' }, el('span', { class: 'with-icon' }, icon('smoothing'), 'Handwriting Smoothing'), el('div', { class: 'levels' }, buttons));
}
