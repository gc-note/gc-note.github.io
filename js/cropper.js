import { el, openDialog } from './util.js';

export async function cropSquare(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const box = 280;
  const k = Math.min(box / bitmap.width, box / bitmap.height);
  const dw = Math.round(bitmap.width * k);
  const dh = Math.round(bitmap.height * k);
  const canvas = el('canvas', { class: 'crop-canvas', width: dw * 2, height: dh * 2 });
  canvas.style.width = `${dw}px`;
  canvas.style.height = `${dh}px`;
  Object.assign(canvas.style, { position: 'absolute', left: '12px', top: '12px' });
  const view = canvas.getContext('2d');
  view.fillStyle = '#fff';
  view.fillRect(0, 0, canvas.width, canvas.height);
  view.drawImage(bitmap, 0, 0, dw * 2, dh * 2);
  const frame = el('div', { class: 'crop-frame free' });
  for (const name of ['l', 'r', 't', 'b', 'tl', 'tr', 'bl', 'br']) frame.append(el('i', { class: `grip ${name}`, 'data-grip': name }));
  const MIN = 28;
  let side = Math.min(dw, dh) * 0.7;
  let x = (dw - side) / 2;
  let y = (dh - side) / 2;
  const place = () => {
    x = Math.max(0, Math.min(dw - side, x));
    y = Math.max(0, Math.min(dh - side, y));
    Object.assign(frame.style, { left: `${x + 12}px`, top: `${y + 12}px`, width: `${side}px`, height: `${side}px` });
  };
  let drag = null;
  frame.addEventListener('pointerdown', (e) => {
    frame.setPointerCapture(e.pointerId);
    drag = { part: e.target.dataset.grip ?? 'move', at: [e.clientX, e.clientY], from: { x, y, side } };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const f = drag.from;
    const dx = e.clientX - drag.at[0];
    const dy = e.clientY - drag.at[1];
    if (drag.part === 'move') {
      x = f.x + dx;
      y = f.y + dy;
      place();
      return;
    }
    const sx = drag.part.includes('r') ? 1 : drag.part.includes('l') ? -1 : 0;
    const sy = drag.part.includes('b') ? 1 : drag.part.includes('t') ? -1 : 0;
    const ax = sx > 0 ? f.x : f.x + f.side;
    const ay = sy > 0 ? f.y : f.y + f.side;
    const cx = f.x + f.side / 2;
    const cy = f.y + f.side / 2;
    const px = (sx > 0 ? f.x + f.side : f.x) + dx;
    const py = (sy > 0 ? f.y + f.side : f.y) + dy;
    let want;
    let room;
    if (sx && sy) {
      want = Math.max(sx * (px - ax), sy * (py - ay));
      room = Math.min(sx > 0 ? dw - ax : ax, sy > 0 ? dh - ay : ay);
    } else if (sx) {
      want = sx * (px - ax);
      room = Math.min(sx > 0 ? dw - ax : ax, 2 * Math.min(cy, dh - cy));
    } else {
      want = sy * (py - ay);
      room = Math.min(sy > 0 ? dh - ay : ay, 2 * Math.min(cx, dw - cx));
    }
    side = Math.max(MIN, Math.min(room, want));
    if (sx && sy) {
      x = sx > 0 ? ax : ax - side;
      y = sy > 0 ? ay : ay - side;
    } else if (sx) {
      x = sx > 0 ? ax : ax - side;
      y = cy - side / 2;
    } else {
      y = sy > 0 ? ay : ay - side;
      x = cx - side / 2;
    }
    place();
  });
  const end = () => { drag = null; };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  const stage = el('div', { class: 'crop-stage' }, canvas, frame);
  stage.style.width = `${dw + 24}px`;
  stage.style.height = `${dh + 24}px`;
  place();
  const area = await openDialog('Crop a square', el('div', { class: 'crop' }, stage), [
    { label: 'Cancel', value: () => null },
    { label: 'Add', class: 'primary', value: () => ({ x: x / k, y: y / k, s: side / k }) }
  ]);
  if (!area) return null;
  const out = el('canvas', { width: 256, height: 256 });
  const octx = out.getContext('2d');
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, 256, 256);
  octx.drawImage(bitmap, area.x, area.y, area.s, area.s, 0, 0, 256, 256);
  return new Promise((resolve) => out.toBlob(resolve, 'image/jpeg', 0.9));
}
