import { el, openDialog } from './util.js';

const MIN = 0.06;
const HANDLES = [['l', 0, 0.5], ['r', 1, 0.5], ['t', 0.5, 0], ['b', 0.5, 1], ['tl', 0, 0], ['tr', 1, 0], ['bl', 0, 1], ['br', 1, 1]];

export async function cropImage(img, start, flip) {
  const box = 340;
  const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
  const dw = Math.round(img.naturalWidth * k);
  const dh = Math.round(img.naturalHeight * k);
  const canvas = el('canvas', { class: 'crop-canvas', width: dw * 2, height: dh * 2 });
  canvas.style.width = `${dw}px`;
  canvas.style.height = `${dh}px`;
  const ctx = canvas.getContext('2d');
  if (flip) {
    ctx.translate(dw * 2, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, 0, 0, dw * 2, dh * 2);
  const rect = { ...start };
  const frame = el('div', { class: 'crop-frame free' });
  const grips = new Map(HANDLES.map(([name]) => [name, el('i', { class: `grip ${name}`, 'data-grip': name })]));
  frame.append(...grips.values());
  const place = () => {
    Object.assign(frame.style, { left: `${rect.x * dw}px`, top: `${rect.y * dh}px`, width: `${rect.w * dw}px`, height: `${rect.h * dh}px` });
  };
  let drag = null;
  frame.addEventListener('pointerdown', (e) => {
    frame.setPointerCapture(e.pointerId);
    drag = { part: e.target.dataset.grip ?? 'move', at: [e.clientX, e.clientY], from: { ...rect } };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.at[0]) / dw;
    const dy = (e.clientY - drag.at[1]) / dh;
    const f = drag.from;
    if (drag.part === 'move') {
      rect.x = Math.max(0, Math.min(1 - f.w, f.x + dx));
      rect.y = Math.max(0, Math.min(1 - f.h, f.y + dy));
    } else {
      let { x, y, w, h } = f;
      if (drag.part.includes('l')) { const nx = Math.max(0, Math.min(f.x + f.w - MIN, f.x + dx)); w = f.x + f.w - nx; x = nx; }
      if (drag.part.includes('r')) w = Math.max(MIN, Math.min(1 - f.x, f.w + dx));
      if (drag.part.includes('t')) { const ny = Math.max(0, Math.min(f.y + f.h - MIN, f.y + dy)); h = f.y + f.h - ny; y = ny; }
      if (drag.part.includes('b')) h = Math.max(MIN, Math.min(1 - f.y, f.h + dy));
      Object.assign(rect, { x, y, w, h });
    }
    place();
  });
  const end = () => { drag = null; };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  const stage = el('div', { class: 'crop-stage' }, canvas, frame);
  stage.style.width = `${dw}px`;
  stage.style.height = `${dh}px`;
  place();
  return openDialog('Crop Photo', el('div', { class: 'crop' }, stage), [
    { label: 'Cancel', value: () => null },
    { label: 'Reset', value: () => ({ x: 0, y: 0, w: 1, h: 1 }) },
    { label: 'Crop', class: 'primary', value: () => ({ ...rect }) }
  ]);
}
