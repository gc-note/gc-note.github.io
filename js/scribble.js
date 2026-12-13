import { el, icon } from './util.js';
import { densify, bounds } from './geometry.js';

const KEY = 'gn.scribble';

export const scribbleEnabled = () => localStorage.getItem(KEY) === '1';

const LEVEL = 'gn.scribble.level';
export const scribbleLevel = () => {
  const v = Number(localStorage.getItem(LEVEL));
  return localStorage.getItem(LEVEL) !== null && v >= 0 && v <= 100 ? v : 50;
};

export function scribbleSwitch() {
  const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, value: scribbleLevel(), 'aria-label': 'Scribble sensitivity', oninput: (e) => localStorage.setItem(LEVEL, e.target.value) });
  const box = el('div', { class: 'scribble-level' }, el('small', {}, 'Less'), slider, el('small', {}, 'More'));
  box.hidden = !scribbleEnabled();
  const row = el('label', { class: 'switch-row' }, el('span', { class: 'with-icon' }, icon('eraser'), el('span', {}, 'Scribble to Erase', el('small', {}, 'Scribble back and forth over ink'))),
    el('input', { type: 'checkbox', role: 'switch', checked: scribbleEnabled(), onchange: (e) => { localStorage.setItem(KEY, e.target.checked ? '1' : '0'); box.hidden = !e.target.checked; } }));
  return el('div', { class: 'scribble-group' }, row, box);
}

function turns(values, min) {
  let dir = 0;
  let edge = values[0];
  let count = 0;
  for (const v of values) {
    if (dir === 0) {
      if (Math.abs(v - edge) >= min) { dir = v > edge ? 1 : -1; edge = v; }
    } else if (dir === 1) {
      if (v > edge) edge = v;
      else if (edge - v >= min) { dir = -1; count++; edge = v; }
    } else if (v < edge) edge = v;
    else if (v - edge >= min) { dir = 1; count++; edge = v; }
  }
  return count;
}

export function scribbleTargets(pts, candidates) {
  if (pts.length < 12) return [];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const w = x1 - x0;
  const h = y1 - y0;
  const extent = Math.max(w, h);
  if (extent < 18) return [];
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const f = (scribbleLevel() - 50) / 50;
  if (length < extent * (4 - 1.5 * f)) return [];
  const swings = Math.max(turns(xs, Math.max(4, w * 0.3)), turns(ys, Math.max(4, h * 0.3)));
  if (swings < Math.round(5 - 2 * f)) return [];
  const inside = (x, y, pad) => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad;
  return candidates.filter((item) => {
    if (item.type === 'stroke') {
      const dense = densify(item.pts, 4);
      const pad = 3 + (item.size ?? 2);
      return dense.filter((p) => inside(p[0], p[1], pad)).length >= dense.length * (0.5 - 0.15 * f);
    }
    if (item.type === 'shape') {
      const b = bounds([item]);
      return inside(b.x, b.y, 6) && inside(b.x + b.w, b.y + b.h, 6);
    }
    return false;
  });
}
