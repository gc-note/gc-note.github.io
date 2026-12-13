import { densify, bounds } from './geometry.js';

function inside(poly, x, y) {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}

export function lassoTargets(poly, candidates) {
  if (poly.length < 3) return [];
  return candidates.filter((item) => {
    if (item.type === 'mark') return false;
    if (item.type === 'stroke') {
      const dense = densify(item.pts, 4);
      return dense.filter((p) => inside(poly, p[0], p[1])).length >= dense.length * 0.5;
    }
    const b = bounds([item]);
    return inside(poly, b.x + b.w / 2, b.y + b.h / 2);
  });
}
