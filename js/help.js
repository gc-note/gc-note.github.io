import { el, icon } from './util.js';
import { FEEDBACK, copyFeedback } from './account.js';

const PAGE = '<rect x="20" y="8" width="200" height="104" rx="8" fill="#fff" stroke="#c9d8ec"/>';
const svg = (body) => `<svg viewBox="0 0 240 120" aria-hidden="true">${body}</svg>`;
const lines = (y, widths) => widths.map((w, i) => `<rect x="40" y="${y + i * 16}" width="${w}" height="7" rx="3.5" fill="#d7e1ef"/>`).join('');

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
    text: 'Evens out shaky strokes so your notes look neat. Choose Low, Medium or High in the More menu.',
    art: svg(`${PAGE}<path d="M40 70 C 50 36,62 104,82 62 S 112 34,122 92 S 152 36,162 86 S 192 46,200 70" fill="none" stroke="#12284c" stroke-width="3.5" stroke-linecap="round"><animate attributeName="d" dur="3.6s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.4;.6;1" values="M40 70 C 50 36,62 104,82 62 S 112 34,122 92 S 152 36,162 86 S 192 46,200 70;M40 70 C 50 36,62 104,82 62 S 112 34,122 92 S 152 36,162 86 S 192 46,200 70;M40 70 C 62 52,76 52,92 64 S 116 84,130 68 S 160 56,176 68 S 194 76,200 70;M40 70 C 62 52,76 52,92 64 S 116 84,130 68 S 160 56,176 68 S 194 76,200 70"/></path>`)
  },
  {
    title: 'Shapes and text',
    text: 'Add shapes and text boxes from the toolbar. Select an item to move, resize or change its color.',
    art: svg(`${PAGE}<rect x="42" y="30" width="62" height="46" rx="4" fill="#dcecfd" stroke="#1668d9" stroke-width="3"/><circle cx="150" cy="54" r="24" fill="none" stroke="#12284c" stroke-width="3"/><text x="40" y="100" font-size="17" font-weight="600" fill="#12284c">Aa  Notes</text><rect class="h-select" x="34" y="22" width="76" height="62" rx="4" fill="none" stroke="#1668d9" stroke-width="1.6" stroke-dasharray="5 4"/>`)
  },
  {
    title: 'Masking Tape',
    text: 'Cover what you want to memorize. With no tool selected, tap a tape to peek underneath, and tap again to hide it. To remove a tape, erase it.',
    art: svg(`${PAGE}${lines(30, [150, 120, 140])}<g class="h-tape"><rect x="36" y="50" width="108" height="20" fill="#fda4af"/><path d="M36 50 l-4 5 4 5 -4 5 4 5 M144 50 l4 5 -4 5 4 5 -4 5" fill="none" stroke="#fda4af" stroke-width="3"/></g>`)
  },
  {
    title: 'Highlight, copy and translate',
    text: 'On a PDF, select words to copy them, highlight, underline, strike through or translate. Pick the highlight color from the swatches.',
    art: svg(`${PAGE}<rect class="h-mark" x="38" y="43" width="110" height="14" rx="3" fill="#facc15" opacity=".7"/>${lines(30, [150, 120, 140])}<rect x="40" y="94" width="120" height="3" rx="1.5" fill="#1668d9"/>`)
  },
  {
    title: 'Record while you write',
    text: 'Tap Record to capture a lecture. Later, tap ink you wrote at that moment and choose Play Recording to hear what was said. Open Recordings in the More menu to manage them.',
    art: svg(`<circle class="h-rec" cx="70" cy="60" r="18" fill="#dc2626"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect class="h-bar" style="animation-delay:${i * 0.16}s" x="${112 + i * 16}" y="40" width="8" height="40" rx="4" fill="#1668d9"/>`).join('')}`)
  },
  {
    title: 'Organize your files',
    text: 'Group notes in folders, and folders inside folders. Use the More button on a file or folder to rename, move or delete it. Deleted files wait in Trash.',
    art: svg(`<path d="M30 34 h44 l10 12 h78 a6 6 0 0 1 6 6 v52 a6 6 0 0 1 -6 6 h-132 a6 6 0 0 1 -6 -6 v-64 a6 6 0 0 1 6 -6z" fill="#dcecfd" stroke="#1668d9" stroke-width="3" stroke-linejoin="round"/><g class="h-inner"><path d="M82 66 h26 l6 8 h36 a4 4 0 0 1 4 4 v22 a4 4 0 0 1 -4 4 h-68 a4 4 0 0 1 -4 -4 v-30 a4 4 0 0 1 4 -4z" fill="#fff" stroke="#12284c" stroke-width="2.5" stroke-linejoin="round"/></g>`)
  },
  {
    title: 'Your notes live in your Drive',
    text: 'Everything is saved in your own Google Drive, in a folder named G-Note. You can keep writing offline. G-Note syncs when you are back online.',
    art: svg(`<path d="M78 92 h86 a24 24 0 0 0 2 -48 a34 34 0 0 0 -64 -8 a28 28 0 0 0 -24 56z" fill="#dcecfd" stroke="#1668d9" stroke-width="3" stroke-linejoin="round"/><g class="h-sync"><path d="M120 82 v-24 m-10 10 l10 -12 l10 12" fill="none" stroke="#12284c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>`)
  },
  {
    title: 'Questions or bugs?',
    text: 'Tell us what went wrong or what you would like to see. Chat with the developer on KakaoTalk.',
    chat: true
  }
];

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
  const actions = el('div', { class: 'help-actions' },
    el('a', { href: FEEDBACK, target: '_blank', rel: 'noopener noreferrer' }, icon('chat'), 'Open Chat'),
    el('button', { onclick: copyFeedback }, 'Copy Link'));
  const dots = el('div', { class: 'help-dots', role: 'tablist' }, SLIDES.map((slide, i) => el('button', {
    class: 'bare', role: 'tab', 'aria-label': slide.title, onclick: () => go(i)
  })));
  const back = el('button', { class: 'help-step', 'aria-label': 'Previous', title: 'Previous', onclick: () => go(at - 1) }, '‹');
  const next = el('button', { class: 'help-step', 'aria-label': 'Next', title: 'Next', onclick: () => go(at + 1) }, '›');
  const slide = el('div', { class: 'help-slide', 'aria-live': 'polite' }, art, title, text, actions);

  function go(to) {
    at = Math.max(0, Math.min(SLIDES.length - 1, to));
    const s = SLIDES[at];
    art.innerHTML = s.art ?? '';
    if (s.chat) art.replaceChildren(icon('chat'));
    title.textContent = s.title;
    text.textContent = s.text;
    actions.hidden = !s.chat;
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
