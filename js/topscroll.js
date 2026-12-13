import { el } from './util.js';

export function watchTopTap(onTap, signal) {
  const spacer = el('div', { class: 'top-spacer' });
  document.body.append(spacer);
  let touching = false;
  let timer = 0;
  const arm = () => { if (scrollY !== 1) scrollTo(0, 1); };
  const down = () => { touching = true; clearTimeout(timer); };
  const up = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { touching = false; arm(); }, 350);
  };
  addEventListener('pointerdown', down, { capture: true, signal });
  addEventListener('pointerup', up, { capture: true, signal });
  addEventListener('pointercancel', up, { capture: true, signal });
  addEventListener('scroll', () => {
    if (touching) return;
    const hit = scrollY < 1;
    arm();
    if (hit) onTap();
  }, { signal });
  arm();
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    spacer.remove();
    scrollTo(0, 0);
  });
}
