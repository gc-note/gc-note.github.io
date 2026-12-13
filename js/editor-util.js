import { el } from './util.js';
import { FONT } from './render.js';

export function fitText(text, size, max) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `${size}px ${FONT}`;
  const widest = Math.max(0, ...text.split('\n').map((line) => ctx.measureText(line).width));
  const pad = size * 0.8;
  return Math.min(max, Math.max(size * 1.6, Math.ceil(widest + pad)));
}

export async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = el('canvas', { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const type = file.type === 'image/png' || file.type === 'image/gif' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.88));
  return { blob, w: canvas.width, h: canvas.height };
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const round = (n) => Math.round(n * 100) / 100;
