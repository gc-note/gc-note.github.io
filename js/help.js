import { el } from './util.js';

const PAGE = '<rect x="20" y="8" width="200" height="104" rx="8" fill="#fff" stroke="#c9d8ec"/>';
const svg = (body) => `<svg viewBox="0 0 240 120" aria-hidden="true">${body}</svg>`;
const lines = (y, widths) => widths.map((w, i) => `<rect x="40" y="${y + i * 16}" width="${w}" height="7" rx="3.5" fill="#d7e1ef"/>`).join('');

const A_NEAT = [[[92, 96], [120, 28], [148, 96]], [[103, 74], [137, 74]]];
const A_MESSY = [[[84, 100], [100, 52], [114, 24], [128, 38], [140, 70], [156, 92]], [[96, 80], [112, 66], [128, 82], [144, 70]]];
const along = (pts, n) => {
  const out = [];
  const segs = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * segs;
    const k = Math.min(segs - 1, Math.floor(t));
    const f = t - k;
    out.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f]);
  }
  return out;
};
const letter = (strokes, n) => strokes.map((pts) => along(pts, n).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')).join(' ');
const NEAT_D = letter(A_NEAT, 10);
const MESSY_D = letter(A_MESSY, 10);

const SLIDES = [
  {
    title: 'Write with Apple Pencil',
    text: 'Pick Pen, Highlighter or Eraser in the toolbar. Tap a color, or the rainbow circle to choose your own. Turn on Apple Pencil Only in the More menu to let fingers scroll and zoom without drawing.',
    art: svg(`${PAGE}<path class="h-draw" pathLength="1" d="M40 82 C 56 30, 78 30, 90 70 S 120 104, 136 56 S 168 22, 200 62" fill="none" stroke="#12284c" stroke-width="3.5" stroke-linecap="round"/>`)
  },
  {
    title: 'Hold to Straighten',
    text: 'Draw a line, box or circle and keep the pen still at the end. G-Note straightens it for you. You can turn this off in the More menu.',
    art: svg(`${PAGE}<path d="M40 66 C 66 50,90 90,120 66 S 170 50,200 70" fill="none" stroke="#1668d9" stroke-width="3.5" stroke-linecap="round"><animate attributeName="d" dur="3.6s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.45;.6;1" values="M40 66 C 66 50,90 90,120 66 S 170 50,200 70;M40 66 C 66 50,90 90,120 66 S 170 50,200 70;M40 70 C 66 70,90 70,120 70 S 170 70,200 70;M40 70 C 66 70,90 70,120 70 S 170 70,200 70"/></path><circle cx="200" cy="70" r="5" fill="none" stroke="#1668d9" stroke-width="2"><animate attributeName="r" dur="3.6s" repeatCount="indefinite" values="4;4;16;4" keyTimes="0;.3;.55;1"/><animate attributeName="opacity" dur="3.6s" repeatCount="indefinite" values="0;1;0;0" keyTimes="0;.3;.55;1"/></circle>`)
  },
  {
    title: 'Handwriting Smoothing',
    text: 'Turns shaky strokes into neat ones, so even a rushed letter comes out clean. Choose Low, Medium or High in the More menu.',
    art: svg(`${PAGE}<path d="${MESSY_D}" fill="none" stroke="#12284c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><animate attributeName="d" dur="4s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.4;.6;1" values="${MESSY_D};${MESSY_D};${NEAT_D};${NEAT_D}"/></path>`)
  },
  {
    title: 'Masking Tape',
    text: 'Cover what you want to memorize. With no tool selected, tap a tape to peek underneath, and tap again to hide it. To remove a tape, erase it.',
    art: svg(`${PAGE}${lines(30, [150, 120, 140])}<g class="h-tape"><rect x="36" y="50" width="108" height="20" fill="#fda4af"/><path d="M36 50 l-4 5 4 5 -4 5 4 5 M144 50 l4 5 -4 5 4 5 -4 5" fill="none" stroke="#fda4af" stroke-width="3"/></g>`)
  },
  {
    title: 'Record while you write',
    text: 'Tap Record and write while you listen. Afterwards, tap any ink you wrote and choose Play Recording to hear it from that moment. Manage recordings in the More menu.',
    art: svg(`${PAGE}<path class="r-line r-1" pathLength="1" d="M40 42 C 56 26,66 58,82 40 S 108 30,124 44 S 150 52,166 40 S 186 38,198 44" fill="none" stroke="#12284c" stroke-width="3" stroke-linecap="round"/><path class="r-line r-2" pathLength="1" d="M40 66 C 54 52,70 82,86 64 S 112 56,128 68 S 156 76,172 64 S 190 62,200 68" fill="none" stroke="#12284c" stroke-width="3" stroke-linecap="round"/><path class="r-line r-3" pathLength="1" d="M40 90 C 58 76,70 102,90 88 S 118 80,136 92 S 160 98,180 88" fill="none" stroke="#12284c" stroke-width="3" stroke-linecap="round"/><g class="r-rec"><circle class="h-rec" cx="36" cy="22" r="6" fill="#dc2626"/><text x="48" y="26" font-size="11" font-weight="600" fill="#dc2626">REC</text></g><circle class="r-tap" cx="110" cy="64" r="16" fill="none" stroke="#1668d9" stroke-width="3"/><g class="r-play"><rect x="160" y="14" width="52" height="24" rx="12" fill="#1668d9"/><path d="M173 21 v10 l8 -5z" fill="#fff"/>${[0, 1, 2].map((i) => `<rect class="h-bar" style="animation-delay:${i * 0.2}s" x="${187 + i * 7}" y="20" width="4" height="12" rx="2" fill="#fff"/>`).join('')}</g>`)
  },
  {
    title: 'Your notes live in your Drive',
    text: 'Everything is saved in your own Google Drive, in a folder named G-Note. You can keep writing offline. G-Note syncs when you are back online.',
    art: svg(`<path d="M78 92 h86 a24 24 0 0 0 2 -48 a34 34 0 0 0 -64 -8 a28 28 0 0 0 -24 56z" fill="#dcecfd" stroke="#1668d9" stroke-width="3" stroke-linejoin="round"/><g class="h-sync"><path d="M120 82 v-24 m-10 10 l10 -12 l10 12" fill="none" stroke="#12284c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>`)
  }];

export function openHelp(anchor) {
  const abort = new AbortController();
  const close = () => {
    abort.abort();
    layer.remove();
  };
  let at = 0;
  const art = el('div', { class: 'help-art' });
  const title = el('h3', {});
  const text = el('p', {});
  const dots = el('div', { class: 'help-dots', role: 'tablist' }, SLIDES.map((slide, i) => el('button', {
    class: 'bare', role: 'tab', 'aria-label': slide.title, onclick: () => go(i)
  })));
  const back = el('button', { class: 'help-step', 'aria-label': 'Previous', title: 'Previous', onclick: () => go(at - 1) }, '‹');
  const next = el('button', { class: 'help-step', 'aria-label': 'Next', title: 'Next', onclick: () => go(at + 1) }, '›');
  const slide = el('div', { class: 'help-slide', 'aria-live': 'polite' }, art, title, text);

  function go(to) {
    at = Math.max(0, Math.min(SLIDES.length - 1, to));
    const s = SLIDES[at];
    art.innerHTML = s.art ?? '';
    title.textContent = s.title;
    text.textContent = s.text;
    [...dots.children].forEach((d, i) => { d.classList.toggle('on', i === at); d.setAttribute('aria-selected', String(i === at)); });
    back.disabled = at === 0;
    next.disabled = at === SLIDES.length - 1;
  }

  let start = null;
  slide.addEventListener('pointerdown', (e) => { start = e.clientX; });
  slide.addEventListener('pointerup', (e) => {
    if (start === null) return;
    const dx = e.clientX - start;
    start = null;
    if (Math.abs(dx) > 50) go(at + (dx < 0 ? 1 : -1));
  });

  const panel = el('div', { class: 'menu help-panel', role: 'dialog', 'aria-label': 'Help' },
    el('div', { class: 'help-head' }, el('strong', {}, 'Help'), el('button', { class: 'bare', 'aria-label': 'Close help', title: 'Close', onclick: close }, '×')),
    slide,
    el('div', { class: 'help-foot' }, back, dots, next));
  const layer = el('div', { class: 'menu-layer', onclick: (e) => { if (e.target === layer) close(); } }, panel);
  document.body.append(layer);
  const box = anchor.getBoundingClientRect();
  panel.style.top = `${box.bottom + 6}px`;
  panel.style.left = `${Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, box.right - panel.offsetWidth))}px`;
  go(0);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') go(at + 1);
    else if (e.key === 'ArrowLeft') go(at - 1);
  }, { signal: abort.signal });
  addEventListener('hashchange', close, { signal: abort.signal });
  addEventListener('resize', close, { signal: abort.signal });
  return close;
}
