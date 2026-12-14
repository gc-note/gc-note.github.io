import * as store from './store.js';
import { el, pickFile, confirmDialog, toast } from './util.js';
import { shrink } from './editor-util.js';

export const STICKERS = [
  ['star', '별'], ['exclaim', '느낌표'], ['question', '물음표'], ['check', '체크'], ['cross', 'X'], ['bulb', '전구'], ['flag', '깃발'], ['pin', '압정'],
  ['flame', '불꽃'], ['heart', '하트'], ['arrow', '화살표'], ['bubble', '말풍선'], ['highlight', '형광 띠'], ['wavy', '밑줄'], ['circle', '동그라미'], ['bolt', '번개'],
  ['warning', '경고'], ['lock', '자물쇠'], ['bookmark', '북마크'], ['magnifier', '돋보기'], ['fist', '파이팅'], ['thumbs', '엄지척'], ['clap', '박수'], ['crown', '왕관'],
  ['laugh', '웃음'], ['cry', '울음'], ['sleepy', '졸림'], ['dizzy', '멘붕'], ['sweat', '땀'], ['think', '생각'], ['surprised', '놀람'], ['sparkle', '반짝'],
  ['review', '복습'], ['brain', '암기'], ['envelope', '과제'], ['done', '완료'], ['pass', '합격'], ['fail', '불합격'], ['exam', '시험지'],
  ['cat', '고양이'], ['dog', '강아지'], ['bear', '곰'], ['rabbit', '토끼'], ['cloud', '구름'], ['rainbow', '무지개'], ['moon', '달'], ['sun', '해']
];

const KEY = 'stickers';

export async function userStickers() {
  try { return (await store.getMeta(KEY)) ?? []; } catch { return []; }
}

export function stickerPanel({ onPick }) {
  const panel = el('div', { class: 'pop sticker-pop', hidden: true });
  const urls = [];
  let open = false;

  async function build() {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    const mine = await userStickers();
    const tile = (src, label, onclick, onhold) => {
      let timer = 0;
      let held = false;
      const button = el('button', {
        class: 'sticker-tile', title: label, 'aria-label': label,
        onclick: () => { if (held) { held = false; return; } onclick(); },
        onpointerdown: onhold ? () => {
          held = false;
          clearTimeout(timer);
          timer = setTimeout(() => { held = true; onhold(); }, 500);
        } : undefined,
        onpointerup: () => clearTimeout(timer),
        onpointerleave: () => clearTimeout(timer),
        oncontextmenu: (e) => e.preventDefault()
      }, el('img', { src, alt: '', draggable: 'false' }));
      return button;
    };
    const mineTiles = [];
    for (const entry of mine) {
      const found = await store.localBlob(entry.blob);
      if (!found?.blob) continue;
      const url = URL.createObjectURL(found.blob);
      urls.push(url);
      mineTiles.push(tile(url, 'My sticker', () => onPick({ blob: found.blob }), async () => {
        if (!(await confirmDialog('Remove this sticker?'))) return;
        await store.setMeta(KEY, mine.filter((m) => m.blob !== entry.blob));
        build();
      }));
    }
    const add = el('button', { class: 'sticker-tile sticker-add', title: 'Add your own', 'aria-label': 'Add your own sticker', onclick: addOwn }, '+');
    panel.replaceChildren(
      el('div', { class: 'sticker-grid' }, STICKERS.map(([id, label]) => tile(`icons/stickers/${id}.png`, label, async () => {
        const blob = await (await fetch(`icons/stickers/${id}.png`)).blob();
        onPick({ blob });
      }))),
      el('div', { class: 'sticker-mine' }, el('div', { class: 'sticker-grid' }, ...mineTiles, add)));
  }

  async function addOwn() {
    const files = await pickFile('image/*', true);
    if (!files?.length) return;
    const list = await userStickers();
    for (const file of files) {
      try {
        const { blob } = await shrink(file);
        list.push({ blob: await store.addBlob(blob) });
      } catch {
        toast('This image could not be loaded');
      }
    }
    await store.setMeta(KEY, list);
    build();
  }

  const close = (e) => {
    if (e && (panel.contains(e.target) || e.target.closest?.('.sticker-button'))) return;
    open = false;
    panel.hidden = true;
    document.removeEventListener('pointerdown', close, true);
  };

  return {
    node: panel,
    async toggle(anchor, stage) {
      if (open) { close(); return; }
      await build();
      open = true;
      panel.hidden = false;
      panel.scrollTop = 0;
      const box = anchor.getBoundingClientRect();
      const host = stage.getBoundingClientRect();
      const w = panel.offsetWidth;
      panel.style.left = `${Math.max(8, Math.min(stage.clientWidth - w - 8, box.left - host.left + box.width / 2 - w / 2))}px`;
      panel.style.top = `${Math.max(8, box.bottom - host.top + 8)}px`;
      setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
    },
    close: () => close()
  };
}
