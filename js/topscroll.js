import { el } from './util.js';

export function watchTopTap(onTap, signal) {
  const spacer = el('div', { class: 'top-spacer' });
  document.body.append(spacer);
  document.body.classList.add('top-armed');
  let touching = false;
  let timer = 0;
  const HOME = 300;
  let moved = 0;
  const arm = () => { if (Math.abs(scrollY - HOME) > 0.5) scrollTo(0, HOME); };
  const down = () => { touching = true; clearTimeout(timer); };
  const up = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { touching = false; arm(); }, 350);
  };
  addEventListener('pointerdown', down, { capture: true, signal });
  addEventListener('pointerup', up, { capture: true, signal });
  addEventListener('pointercancel', up, { capture: true, signal });
  let last = 0;
  let settle = 0;
  addEventListener('scroll', () => {
    if (touching) return;
    const hit = scrollY < HOME - 100;
    moved = Date.now();
    clearTimeout(settle);
    settle = setTimeout(() => { if (!touching) arm(); }, 300);
    if (hit && Date.now() - last > 700) {
      last = Date.now();
      onTap();
    }
  }, { signal });
  const keep = setInterval(() => { if (!touching && Date.now() - moved > 600) arm(); }, 500);
  arm();
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    clearTimeout(settle);
    clearInterval(keep);
    spacer.remove();
    document.body.classList.remove('top-armed');
    scrollTo(0, 0);
  });
}
