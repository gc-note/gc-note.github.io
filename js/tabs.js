import { spring } from './motion.js';
import * as store from './store.js';
import { el } from './util.js';

const KEY = 'gn.tabs';
const pages = new Map();
let kept = 0;

const alive = (id) => Boolean(store.get(id)) && !store.get(id).trashed;
const list = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const save = (ids) => localStorage.setItem(KEY, JSON.stringify(ids));

export const rememberPage = (docId, pageId) => pages.set(docId, pageId);
const go = (id) => { location.hash = id ? `doc/${id}${pages.has(id) ? `/${pages.get(id)}` : ''}` : ''; };

export function tabStrip(current) {
  const strip = el('nav', { class: 'doc-tabs' });
  if (!list().includes(current)) save([...list(), current]);

  strip.addEventListener('scroll', () => { if (strip.isConnected && strip.scrollWidth > strip.clientWidth) kept = strip.scrollLeft; });

  const leave = (id) => {
    dispatchEvent(new Event('gn:leave-tab'));
    go(id);
  };

  const close = (id) => {
    const open = list().filter(alive);
    const at = open.indexOf(id);
    const rest = open.filter((other) => other !== id);
    save(list().filter((other) => other !== id));
    if (id === current) leave(rest[Math.min(at, rest.length - 1)]);
    else render();
  };

  function render() {
    strip.replaceChildren(...list().filter(alive).map((id) => {
      const { title } = store.get(id);
      return el('div', { class: `doc-tab${id === current ? ' on' : ''}` },
        el('button', { class: 'name', onclick: () => { if (id !== current) leave(id); } }, title),
        el('button', { class: 'close', 'aria-label': `Close ${title}`, onclick: () => close(id) }, '×'));
    }));
    enableDrag();
    requestAnimationFrame(() => {
      strip.scrollLeft = kept;
      strip.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      kept = strip.scrollLeft;
    });
  }

  function enableDrag() {
    const tabs = [...strip.children];
    tabs.forEach((tab, index) => {
      let timer = 0;
      let start = null;
      let drag = null;
      const finish = (drop) => {
        clearTimeout(timer);
        timer = 0;
        start = null;
        if (!drag) return;
        const { to, ids, raf, slot, block } = drag;
        const from = tab.getBoundingClientRect().left;
        drag = null;
        cancelAnimationFrame(raf);
        document.removeEventListener('touchmove', block);
        slot.remove();
        strip.classList.remove('reordering');
        suppress = true;
        setTimeout(() => { suppress = false; }, 0);
        if (drop && to !== index) {
          const order = ids.filter((_, at) => at !== index);
          order.splice(to, 0, ids[index]);
          save([...order, ...list().filter((id) => !order.includes(id))]);
        }
        const target = drop ? to : index;
        render();
        const landed = strip.children[target];
        if (landed && drop) {
          const gap = from - landed.getBoundingClientRect().left;
          landed.classList.add('settling');
          spring(gap, 0, { response: 0.34, damping: 0.9 }, (x) => { landed.style.transform = x ? `translateX(${x}px)` : ''; }, () => landed.classList.remove('settling'));
        }
      };
      tab.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.close') || e.button > 0) return;
        start = { x: e.clientX, y: e.clientY, id: e.pointerId };
        timer = setTimeout(() => {
          const ids = list().filter(alive);
          const boxes = tabs.map((node) => ({ left: node.offsetLeft, width: node.offsetWidth }));
          const slot = el('div', { class: 'doc-tab-slot' });
          const block = (ev) => ev.preventDefault();
          slot.style.width = `${boxes[index].width}px`;
          slot.style.left = `${boxes[index].left}px`;
          strip.append(slot);
          document.addEventListener('touchmove', block, { passive: false });
          strip.classList.add('reordering');
          tab.classList.add('lifted');
          try { tab.setPointerCapture(start.id); } catch {}
          drag = { to: index, ids, slot, block, raf: 0, x: start.x, scroll: strip.scrollLeft, origin: start.x };
          const step = () => {
            if (!drag) return;
            const rect = strip.getBoundingClientRect();
            const edge = drag.x < rect.left + 50 ? -10 : drag.x > rect.right - 50 ? 10 : 0;
            if (edge) strip.scrollLeft += edge;
            update();
            drag.raf = requestAnimationFrame(step);
          };
          const update = () => {
            const shift = drag.x - drag.origin + (strip.scrollLeft - drag.scroll);
            const rect = strip.getBoundingClientRect();
            const px = drag.x - rect.left + strip.scrollLeft;
            const held = boxes[drag.to];
            const room = held.width * 0.18;
            let to = drag.to;
            if (px < held.left - room || px > held.left + held.width + room) {
              to = boxes.findIndex((box) => px < box.left + box.width);
              if (to < 0) to = boxes.length - 1;
            }
            drag.to = to;
            tab.style.transform = `translateX(${shift}px)`;
            const gap = boxes[index].width + 2;
            tabs.forEach((node, at) => {
              if (at === index) return;
              node.style.transform = at < index ? (to <= at ? `translateX(${gap}px)` : '') : (to >= at ? `translateX(${-gap}px)` : '');
            });
            slot.style.left = `${boxes[to].left}px`;
          };
          step();
        }, 380);
      });
      tab.addEventListener('pointermove', (e) => {
        if (drag) { drag.x = e.clientX; return; }
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) { clearTimeout(timer); start = null; }
      });
      tab.addEventListener('pointerup', () => finish(true));
      tab.addEventListener('pointercancel', () => finish(false));
    });
  }

  let suppress = false;
  strip.addEventListener('click', (e) => { if (suppress) { e.stopPropagation(); e.preventDefault(); } }, true);

  render();
  return { node: strip, render };
}
