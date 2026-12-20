import * as store from './store.js';
import * as sync from './sync.js';
import * as pdf from './pdf.js';
import { pagesOf, itemsOf, recordingsOf, newPage, pdfPages, newMemoDoc, memoText, MEMO_PAGE } from './model.js';
import { drawItem, drawStroke, loadImage, drawTemplate, textHeight, linkWidth, MARK_COLORS, FONT } from './render.js';
import { display, displayPopup } from './display.js';
import { linkPopup, translatePopup, webAddress } from './popups.js';
import { search } from './search.js';
import { pencilOnly, pencilSwitch } from './account.js';
import { enterFrom, slideIn, slideOut, spring } from './motion.js';
import { openHelp } from './help.js';
import { watchTopTap } from './topscroll.js';
import { lassoTargets } from './lasso.js';
import { scribbleEnabled, scribbleSwitch, scribbleTargets } from './scribble.js';
import { HOLD, recognize, snapEnabled, snapSwitch } from './shapesnap.js';
import { smoothStroke, smoothingControl } from './smooth.js';
import { themeControl } from './theme.js';
import { bounds, hits, densify, dist, transform, cluster } from './geometry.js';
import { createRecorder, createPlayer } from './audio.js';
import { stickerPanel } from './stickers.js';
import { exportDoc, exportImage, pageCanvas, regionBlob } from './export.js';
import { el, uid, toast, confirmDialog, pickFile, debounce, icon, tinted, svgOf, dropdown, popover, download } from './util.js';
import { syncBadge } from './status.js';
import { configured, stale, renew } from './auth.js';
import * as pdftext from './pdftext.js';
import { tabStrip, rememberPage } from './tabs.js';
import { TOOLS, PEN_COLORS, HL_COLORS, TINTED, PAGE_GAP, MARGIN, FIT_GAP, GROUP_GAP, ERASERS, AUDIO, MARKS, MEMO, MARKER_COLORS, LINK_HEIGHT, FIXED, prefs, recentOf, savePrefs } from './editor-config.js';
import { fitText, shrink, clock, round } from './editor-util.js';
import { createTapes } from './editor-tape.js';

const sessions = new Map();
let clipboard = [];
let pageClip = null;

export function openEditor(root, docId, startPage, memo = null) {
  const compact = Boolean(memo);
  let locked = false;
  let noteSession = null;
  const abort = new AbortController();
  const { signal } = abort;
  const view = { s: 1, x: 0, y: 0 };
  const pointers = new Map();
  const session = sessions.get(docId) ?? { undo: [], redo: [] };
  sessions.set(docId, session);
  const { undo: undoStack, redo: redoStack } = session;
  let page = pagesOf(docId).find((p) => p.id === (startPage || session.page)) ?? pagesOf(docId)[0];
  let chipTimer = 0;
  let jumping = false;
  let scrubbing = false;
  let focused = false;
  let words = null;
  let pressTimer = 0;
  let holdTimer = 0;
  let placing = null;
  let note = null;
  let found = null;
  let tapped = null;
  let replaying = false;
  let right = null;
  let searches = 0;
  let unit = { w: 0, h: 0 };
  let scrollerTimer = 0;
  let backTimer = 0;
  let wake = null;
  let waking = false;
  let source = null;
  let gesture = null;
  let selection = new Set();
  let selectionPage = null;
  let preview = null;
  let layout = [];
  let content = { w: 0, h: 0 };
  let index = null;
  let size = { w: 0, h: 0 };
  let momentum = 0;
  let buttonPointer = '';
  let popOpen = false;
  let lastInk = 'pen';
  const revealed = new Set();
  const tapes = createTapes({
    revealed,
    rerender: () => renderOptions(),
    closePop: () => { popOpen = false; },
    items: (pageId) => items(pageId),
    draw: () => draw(),
    slider: (...args) => slider(...args)
  });
  let rendering = false;
  let renderTimer = 0;
  const backgrounds = new Map();
  const details = new Map();
  let detailTimer = 0;
  let detailing = false;
  let penUntil = 0;
  let textEditor = null;
  let recorder = null;
  let startingRecorder = false;
  let playback = null;
  let panel = null;
  let frame = 0;
  let liveFrame = 0;
  let spaceDown = false;

  const base = el('canvas', { class: 'layer' });
  const live = el('canvas', { class: 'layer' });
  const stage = el('div', { class: 'stage' }, base, live);
  const side = el('aside', { class: 'side', hidden: true });
  const pageChip = el('button', { class: 'page-chip', onclick: openJump });
  const jumper = el('form', { class: 'jumper', hidden: true, onsubmit: jump },
    el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', placeholder: 'Page number', 'aria-label': 'Page number' }),
    el('button', { type: 'submit' }, 'Go'));
  const options = el('div', { class: 'options' });
  const pop = el('div', { class: 'pop', hidden: true });
  let popPicked = false;
  pop.addEventListener('click', (e) => {
    const button = e.target.closest('.swatch, .choices-row button');
    const group = button?.closest('.swatches, .choices-row');
    if (!group) return;
    popPicked = { group: [...pop.querySelectorAll('.swatches, .choices-row')].indexOf(group), index: [...group.children].indexOf(button) };
  }, true);
  const dot = el('button', { class: 'dot', 'aria-label': 'Tool settings', onclick: () => { popOpen = !popOpen; renderOptions(); } });
  const isBoard = store.get(docId).type === 'whiteboard';
  if (MARKS.some(([id]) => id === prefs.tool)) prefs.tool = null;
  const toolButton = ([id, label]) => el('button', {
    'data-tool': id,
    'aria-label': label,
    title: label,
    onpointerdown: (e) => { buttonPointer = e.pointerType; },
    onclick: () => setTool(id)
  }, TINTED[id] ? tinted(id) : icon(id));
  let memoHeld = false;
  let memoHold = 0;
  const placeButton = (kind, label) => {
    const button = el('button', {
      class: 'iconic', 'data-place': kind, 'aria-label': label, title: label,
      onclick: () => { if (memoHeld) { memoHeld = false; return; } setPlacing(kind); }
    }, icon(kind));
    if (kind === 'memo') {
      button.addEventListener('pointerdown', () => {
        memoHeld = false;
        clearTimeout(memoHold);
        memoHold = setTimeout(() => { memoHeld = true; showMemoList(button); }, 450);
      });
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, () => clearTimeout(memoHold));
      button.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    return button;
  };
  const iconButton = (name, label, onclick) => el('button', { class: 'iconic', 'aria-label': label, title: label, onclick }, icon(name));
  const stickers = stickerPanel({
    onPick: ({ blob }) => {
      stickers.close();
      const file = new File([blob], 'sticker.png', { type: blob.type || 'image/png' });
      insertImages([file], undefined, 80);
    }
  });
  const stickerButton = () => {
    const button = el('button', { class: 'iconic sticker-button', 'aria-label': 'Stickers', title: 'Stickers', onclick: (e) => stickers.toggle(e.currentTarget, stage) }, icon('sticker'));
    return button;
  };
  let pen = 'pen';
  let penHeld = false;
  let penHold = 0;
  const penButton = compact
    ? el('button', {
      'data-tool': 'pen',
      'aria-label': 'Pen',
      title: 'Pen',
      onpointerdown: (e) => { buttonPointer = e.pointerType; },
      onclick: () => {
        if (penHeld) { penHeld = false; return; }
        setTool(pen);
      }
    }, tinted('pen'))
    : null;
  const clipButton = compact ? null : el('button', { class: 'iconic clip-button', 'aria-label': 'Copy Area', title: 'Copy Area', onclick: () => setClip(!clipMode) }, icon('clip'));
  const toolOf = (id) => TOOLS.find(([tool]) => tool === id);
  const tile = (name, label, onclick) => el('button', { class: 'iconic tile', onclick }, icon(name), el('span', {}, label));
  const dockGrip = compact ? null : el('button', { class: 'dock-grip', 'aria-label': 'Move toolbar', title: 'Hold and drag to move' },
    svgOf('<svg viewBox="0 0 24 24" width="22" height="22"><rect x="8" y="5" width="2.6" height="14" rx="1.3" fill="currentColor"/><rect x="13.4" y="5" width="2.6" height="14" rx="1.3" fill="currentColor"/></svg>'));
  const insertButton = compact ? null : el('button', {
    class: 'iconic insert-button', 'aria-label': 'Insert', title: 'Insert',
    onclick: (e) => openInsert(e.currentTarget)
  }, icon('add'));
  const toolbar = el('div', { class: 'tools' }, ...(compact
    ? [penButton, toolButton(['eraser', 'Eraser']), toolButton(['text', 'Text Box']), toolButton(toolOf('lasso')), iconButton('photo', 'Photo', addImage), stickerButton()]
    : [
      ['pen', 'hl', 'eraser', 'text', 'shape', 'tape'].map((id) => toolButton(toolOf(id))),
      el('span', { class: 'divider' }),
      toolButton(toolOf('lasso')),
      clipButton,
      el('span', { class: 'divider' }),
      insertButton]));
  if (compact) {
    penButton.addEventListener('pointerdown', () => {
      clearTimeout(penHold);
      penHeld = false;
      penHold = setTimeout(() => {
        penHeld = true;
        if (prefs.tool !== 'pen' && prefs.tool !== 'hl') {
          prefs.tool = pen;
          selection.clear();
          savePrefs();
        }
        popOpen = true;
        renderOptions();
      }, 450);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) penButton.addEventListener(type, () => clearTimeout(penHold));
    penButton.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const recordButton = iconButton('record', 'Record', toggleRecording);
  const redoButton = iconButton('redo', 'Redo', () => history(redoStack, undoStack, 'after'));
  const undoButton = iconButton('undo', 'Undo', () => history(undoStack, redoStack, 'before'));
  const bare = (name, label, onclick) => el('button', { class: 'bare', 'aria-label': label, title: label, onclick }, icon(name));
  const pagesButton = isBoard ? null : el('button', {
    class: 'pages-button', 'aria-label': 'Pages', title: 'Pages',
    onclick: (e) => pagesMenu(e.currentTarget)
  }, icon('page-blank'), el('span', {}, 'Pages'));
    const moreButton = bare('more', 'More', (e) => moreMenu(e.currentTarget));
  const extras = el('div', { class: 'extras' },
    pagesButton,
    isBoard ? null : bare('search', 'Search', () => toggleRight('search')),
    moreButton);
  const lead = el('div', { class: 'lead' },
    bare('back', 'My Files', () => { location.hash = ''; }),
    syncBadge(signal));
  const modes = el('div', { class: 'bar modes' }, lead, extras);
  const tabs = compact ? { node: null, render() {} } : tabStrip(docId);
  let memoFull = false;
  const expandButton = iconButton('fit-expand', 'Fill the screen', () => {
    memoFull = !memoFull;
    expandButton.classList.toggle('on', memoFull);
    expandButton.setAttribute('aria-label', memoFull ? 'Split the screen' : 'Fill the screen');
    expandButton.replaceChildren(icon(memoFull ? 'fit-shrink' : 'fit-expand'));
    memo.onFull(memoFull);
  });
  const memoBar = compact ? el('div', { class: 'bar memo-bar' },
    expandButton, undoButton, redoButton, el('span', { class: 'grow' }),
    iconButton('trash', 'Delete note', () => memo.onRemove()),
    el('button', { class: 'bare memo-close', 'aria-label': 'Close note', title: 'Close', onclick: () => memo.onClose() }, '\u00d7')) : null;

  root.replaceChildren(el('div', { class: `editor${compact ? ' compact' : ''}` },
    ...(compact ? [memoBar, el('div', { class: 'bar sub tool-bar' }, toolbar)] : [
      modes,
      el('div', { class: 'bar sub tool-bar' }, toolbar,
        el('div', { class: 'fixed' }, recordButton, el('span', { class: 'divider' }), undoButton, redoButton, dockGrip)),
      tabs.node]),
    el('div', { class: 'body' }, side, stage, el('aside', { class: 'side right', hidden: true })),
    el('div', { class: 'dimmer' }),
    ...(compact ? [] : ['top', 'left', 'right'].map((side) => el('div', { class: `dock-zone ${side}` }))),
    ...(compact ? [] : ['left', 'right'].map((side) => el('div', { class: `dock-edge ${side}` })))
  ));
  const editor = root.firstChild;
  if (!compact) enterFrom(editor);
  const rightSide = editor.querySelector('.side.right');
  const dimmer = editor.querySelector('.dimmer');
  const seekRange = el('input', { type: 'range', min: 0, step: 0.1, 'aria-label': 'Playback position' });
  const seekTime = el('span', {});
  const seekBar = el('div', { class: 'seek', hidden: true }, seekRange, seekTime);
  const handles = [0, 1].map((side) => el('div', { class: `grip ${side ? 'end' : 'start'}`, hidden: true }));
  const WORD_ACTIONS = [
    ['Copy', 'copy', copyWords],
    ['Note', 'memo', noteWords],
    ['Highlight', 'menu-hl', () => markWords('mark-hl')],
    ['Underline', 'menu-ul', () => markWords('mark-ul')],
    ['Strikeout', 'menu-st', () => markWords('mark-st')]
  ];
  const copyBar = el('div', { class: 'copy-bar', hidden: true });
  const selBar = el('div', { class: 'sel-bar', hidden: true });
  const selPop = el('div', { class: 'pop sel-pop', hidden: true });
  const blankBar = el('div', { class: 'sel-bar blank-bar', hidden: true });
  const clipBar = el('div', { class: 'sel-bar clip-bar', hidden: true });
  let clipMode = false;
  clipBar.append(
    el('button', { onclick: () => copyArea(true) }, 'Copy as Image'),
    el('button', { onclick: () => copyArea(false) }, 'Copy Writing'),
    el('button', { 'aria-label': 'Cancel', onclick: () => setClip(true) }, '\u00d7'));
  let clipRect = null;
  let propsOpen = false;
  let flipOpen = false;
  let cropping = null;
  let blank = null;
  let wordList = false;
  function renderWordMenu(list) {
    wordList = list;
    copyBar.classList.toggle('list', list);
    if (!list) {
      copyBar.replaceChildren(
        ...WORD_ACTIONS.map(([label, , action]) => el('button', { onclick: action }, label)),
        el('button', { class: 'more-words', 'aria-label': 'More', title: 'More', onclick: () => { renderWordMenu(true); placeWords(); } }, '›'));
      return;
    }
    const row = ([label, name, action]) => el('button', { onclick: action }, icon(name), el('span', {}, label));
    const colors = el('div', { class: 'marker-colors' }, [...MARKER_COLORS, recentOf('markColor', MARKER_COLORS)].filter(Boolean).map((color) => el('button', {
      class: `swatch${prefs.markColor === color ? ' on' : ''}`,
      style: `background:${color}`,
      'aria-label': `Highlight in ${color}`,
      onclick: () => { prefs.markColor = color; savePrefs(); markWords('mark-hl'); }
    })));
    const rows = WORD_ACTIONS.map(row);
    rows.splice(3, 0, colors);
    copyBar.replaceChildren(...rows, row(['Translate', 'translate', translateWords]));
  }
  renderWordMenu(false);
  const hint = el('div', { class: 'hint', hidden: true });
  const scroller = el('div', { class: 'scroller', role: 'scrollbar', 'aria-label': 'Scroll' }, icon('scroll-handle'));
  const backButton = el('button', { class: 'go-back', hidden: true });
  stage.append(options, pop, stickers.node, seekBar, ...handles, copyBar, selBar, selPop, blankBar, clipBar, hint, scroller, backButton, pageChip, jumper);
  let grab = null;
  scroller.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    scroller.setPointerCapture(e.pointerId);
    stopMomentum();
    finishText();
    const bar = scrollTrack();
    if (!bar) return;
    grab = { id: e.pointerId, offset: (bar.axis === 'x' ? local(e).x : local(e).y) - bar.at };
    flashScroller();
  });
  scroller.addEventListener('pointermove', (e) => {
    const bar = grab?.id === e.pointerId && scrollTrack();
    if (!bar) return;
    const at = (bar.axis === 'x' ? local(e).x : local(e).y) - grab.offset;
    view[bar.axis] = MARGIN - Math.max(0, Math.min(1, (at - 8) / bar.track)) * bar.range;
    moved();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    scroller.addEventListener(type, () => { grab = null; flashScroller(); });
  }
  handles.forEach((handle, side) => {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const at = local(e);
      const end = gripPoint(side);
      words.drag = { id: e.pointerId, side, dx: end[0] - at.x, dy: end[1] - at.y };
      draw();
    });
    handle.addEventListener('pointermove', (e) => {
      if (words?.drag?.id !== e.pointerId) return;
      const slot = slotOf(words.page);
      const at = local(e);
      const x = (at.x + words.drag.dx - view.x) / view.s - slot.x;
      const y = (at.y + words.drag.dy - view.y) / view.s - slot.y;
      const index = pdftext.charAt(words.chars, x, y);
      if (words.drag.side) words.to = Math.max(words.from + 1, index + 1);
      else words.from = Math.min(words.to - 1, index);
      draw();
    });
    for (const type of ['pointerup', 'pointercancel']) {
      handle.addEventListener(type, () => {
        if (words) words.drag = null;
        draw();
      });
    }
  });

  function gripPoint(side) {
    const slot = slotOf(words.page);
    const c = words.chars[side ? words.to - 1 : words.from];
    return [view.x + (slot.x + (side ? c.x1 : c.x0)) * view.s, view.y + (slot.y + (c.y0 + c.y1) / 2) * view.s];
  }

  function clearWords() {
    if (!words) return;
    words = null;
    draw();
  }

  function placeWords() {
    const slot = words && slotOf(words.page);
    if (!slot) words = null;
    handles.forEach((handle) => { handle.hidden = !words; });
    copyBar.hidden = !words || Boolean(words.drag);
    if (wordList && copyBar.hidden) renderWordMenu(false);
    if (!words) return;
    const list = pdftext.rects(words.chars, words.from, words.to);
    handles.forEach((handle, side) => {
      const r = side ? list.at(-1) : list[0];
      handle.style.left = `${view.x + (slot.x + (side ? r.x1 : r.x0)) * view.s}px`;
      handle.style.top = `${view.y + (slot.y + r.y0) * view.s}px`;
      handle.style.height = `${(r.y1 - r.y0) * view.s}px`;
    });
    if (copyBar.hidden) return;
    const top = view.y + (slot.y + list[0].y0) * view.s;
    const bottom = view.y + (slot.y + list.at(-1).y1) * view.s;
    const middle = view.x + (slot.x + (list[0].x0 + list[0].x1) / 2) * view.s;
    const half = copyBar.offsetWidth / 2;
    copyBar.style.left = `${Math.max(8 + half, Math.min(stage.clientWidth - half - 8, middle))}px`;
    const above = top - copyBar.offsetHeight - 14;
    copyBar.style.top = `${Math.max(8, Math.min(stage.clientHeight - copyBar.offsetHeight - 8, above >= 8 ? above : bottom + 26))}px`;
  }

  function markItem(pageId, chars, from, to, tool) {
    const rects = pdftext.rects(chars, from, to).map((r) => [r.x0, r.y0, r.x1, r.y1].map(round));
    const style = tool.slice(5);
    return rects.length ? newItem({ type: 'mark', style, rects, ...(style === 'hl' && { color: prefs.markColor }) }, pageId) : null;
  }

  function addMark(pageId, chars, from, to, tool) {
    const item = markItem(pageId, chars, from, to, tool);
    if (item) commit([item]);
  }

  function noteWords() {
    if (!words) return;
    const mark = markItem(words.page, words.chars, words.from, words.to, 'mark-hl');
    if (!mark) return;
    const [, top, , bottom] = mark.rects[0];
    const middle = (top + bottom) / 2;
    const row = words.chars.filter((c) => c.ch.trim() && c.y0 < middle && c.y1 > middle);
    const edge = Math.min(mark.rects[0][0], ...row.map((c) => c.x0));
    const side = Math.max(14, Math.min(MEMO, edge - 4));
    const { h } = slotOf(words.page).page;
    const x = Math.max(2, edge - side - 4);
    let y = Math.max(0, Math.min(h - side, middle - side / 2));
    const memos = items(words.page).filter((i) => i.type === 'memo');
    while (memos.some((m) => Math.abs(m.x - x) < side && Math.abs(m.y - y) < side) && y + side * 2 <= h) y += side + 1;
    const memoItem = newItem({ type: 'memo', x: round(x), y: round(y), w: round(side), h: round(side), text: '' }, words.page);
    commit([mark, memoItem]);
    clearWords();
    openNote(memoItem);
  }

  function translateWords() {
    if (!words) return;
    const text = pdftext.textOf(words.chars, words.from, words.to).slice(0, 1500);
    const korean = (text.match(/[가-힣]/g)?.length ?? 0) > text.replace(/\s/g, '').length * 0.3;
    const target = korean ? 'en' : 'ko';
    const slot = slotOf(words.page);
    const [first] = pdftext.rects(words.chars, words.from, words.to);
    clearWords();
    if (!slot || !first) return;
    closeNote();
    const query = new URLSearchParams({ sl: 'auto', tl: target, text, op: 'translate' });
    note = translatePopup(stage, anchorOf(slot, (first.x0 + first.x1) / 2, first.y1 + 2), {
      text, target, fallback: () => window.open(`https://translate.google.com/?${query}`, '_blank', 'noopener')
    }, { closed: () => { note = null; } });
  }

  function markWords(tool) {
    if (!words) return;
    addMark(words.page, words.chars, words.from, words.to, tool);
    clearWords();
  }

  function markRange(g, chars) {
    const word = pdftext.wordAt(chars, g.a[0], g.a[1], 10 / view.s);
    if (!word) return null;
    if (!g.dragged) return word;
    const end = pdftext.charAt(chars, g.b[0], g.b[1]);
    if (g.held) return [Math.min(word[0], end), Math.max(word[1], end + 1)];
    const start = pdftext.charAt(chars, g.a[0], g.a[1]);
    return [Math.min(start, end), Math.max(start, end) + 1];
  }

  function startMark(e) {
    const point = toWorld(e);
    const slot = slotAt(point);
    if (!slot?.page.bg) return false;
    const a = [point[0] - slot.x, point[1] - slot.y];
    const chars = pdftext.ready(slot.page.bg.blob, slot.page.bg.n);
    if (chars && !pdftext.wordAt(chars, a[0], a[1], 10 / view.s)) return false;
    const text = pdftext.pageText(slot.page.bg.blob, slot.page.bg.n).catch(() => null);
    const g = { type: 'mark', id: e.pointerId, slot, a, b: a, from: local(e), tool: prefs.tool, chars, text, held: false, dragged: false };
    gesture = g;
    text.then((loaded) => { g.chars = loaded; drawLive(); });
    pressTimer = setTimeout(() => {
      if (gesture !== g || g.dragged) return;
      g.held = true;
      drawLive();
    }, 450);
    return true;
  }

  async function finishMark(g) {
    if (!g.held && !g.dragged) return;
    const chars = g.chars ?? await g.text;
    const range = chars && !signal.aborted && markRange(g, chars);
    if (range) addMark(g.slot.page.id, chars, range[0], range[1], g.tool);
  }

  async function holdMark(e) {
    const held = gesture;
    const point = toWorld(e);
    const slot = slotAt(point);
    const tool = prefs.tool;
    if (!slot?.page.bg) return;
    const chars = await pdftext.pageText(slot.page.bg.blob, slot.page.bg.n).catch(() => null);
    if (!chars || signal.aborted || prefs.tool !== tool || (gesture && gesture !== held) || held.moved) return;
    const range = pdftext.wordAt(chars, point[0] - slot.x, point[1] - slot.y, 10 / view.s);
    if (!range) return;
    if (gesture) gesture = { type: 'hold', id: held.id };
    addMark(slot.page.id, chars, range[0], range[1], tool);
  }

  function preloadText() {
    if (!MARKS.some(([id]) => id === prefs.tool)) return;
    for (const { page: p } of visibleSlots()) if (p.bg) pdftext.pageText(p.bg.blob, p.bg.n).catch(() => {});
  }

  function setPlacing(kind) {
    finishText();
    closeNote();
    words = null;
    selection.clear();
    placing = placing === kind ? null : kind;
    if (placing) prefs.tool = null;
    popOpen = false;
    savePrefs();
    renderOptions();
    draw();
  }

  function closeNote() {
    note?.close();
    note = null;
  }

  const anchorOf = (slot, x, y) => [view.x + (slot.x + x) * view.s, view.y + (slot.y + y) * view.s];

  const badgeAt = (e) => {
    const point = toWorld(e);
    const slot = slotAt(point);
    if (!slot) return null;
    const item = [...items(slot.page.id)].reverse()
      .find((i) => (i.type === 'memo' || i.type === 'link') && hits(i, point[0] - slot.x, point[1] - slot.y, 5 / view.s));
    return item ? { slot, item } : null;
  };

  function openMemo(slot, item) {
    openNote(item);
  }

  async function openNote(item) {
    closeNote();
    if (noteSession) await closeNoteSession();
    let target = store.get(item.id)?.note;
    if (!target || !store.get(target)) target = store.all('memo', (d) => d.of === item.id)[0]?.id;
    if (target && store.get(item.id)?.note !== target) await store.patch(item.id, { note: target });
    if (!target) {
      const { doc, page: first } = newMemoDoc(item.id);
      const records = [doc, first];
      const old = store.get(item.id)?.text;
      if (old) {
        const width = first.w * 0.8;
        records.push({
          id: uid(), kind: 'item', doc: doc.id, page: first.id, z: Date.now(), t: Date.now(), type: 'text',
          x: round(first.w * 0.16), y: 26, w: round(width), h: round(textHeight(old, width, 16)), text: old, color: '#111827', size: 16
        });
      }
      await store.put(records);
      target = doc.id;
      await store.patch(item.id, { note: target });
    }
    const pane = el('div', { class: 'memo-pane' });
    editor.append(pane);
    editor.classList.add('split');
    slideIn(pane, matchMedia('(orientation: portrait)').matches ? '0, 100%' : '100%, 0');
    locked = true;
    selection.clear();
    words = null;
    const before = prefs.tool;
    const stop = openEditor(pane, target, null, {
      player,
      recDoc: docId,
      listen: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      onFull: (full) => { editor.classList.toggle('memo-full', full); },
      onClose: () => { closeNoteSession(); },
      onRemove: async () => {
        if (!await confirmDialog('Delete this note?')) return;
        const current = store.get(item.id);
        await closeNoteSession();
        if (current) commit([tombstone(current.id)]);
      }
    });
    noteSession = { id: item.id, target, pane, stop, before };
    renderOptions();
    draw();
  }

  async function closeNoteSession() {
    const open = noteSession;
    if (!open) return;
    noteSession = null;
    open.stop();
    open.pane.remove();
    editor.classList.remove('split', 'memo-full');
    locked = false;
    prefs.tool = open.before;
    savePrefs();
    const owner = store.get(open.id);
    if (owner) {
      const text = memoText(open.target);
      if (text !== (owner.text ?? '')) await store.patch(owner.id, { text });
    }
    renderOptions();
    draw();
  }

  const pageNumber = (id) => pagesOf(docId).findIndex((p) => p.id === id) + 1;

  function linkLabel(item) {
    if (item.url) {
      const host = webAddress(item.url) ? new URL(item.url).hostname.replace(/^www\./, '') : '?';
      return `↗ ${host.length > 20 ? `${host.slice(0, 19)}…` : host}`;
    }
    return `↗ p.${pageNumber(item.to) || '?'}`;
  }

  function editLink(slot, x, y, item) {
    closeNote();
    const pages = pagesOf(docId);
    note = linkPopup(stage, anchorOf(slot, x, y), { number: item?.to && pageNumber(item.to), url: item?.url, count: pages.length }, {
      save: ({ number, url }) => {
        const target = { url: url ?? null, to: url ? null : pages[number - 1].id };
        const label = linkLabel(target);
        const w = linkWidth(label);
        const base = item ? store.get(item.id) : newItem({
          type: 'link', h: LINK_HEIGHT,
          x: round(isBoard ? x - w / 2 : Math.max(0, Math.min(slot.page.w - w, x - w / 2))),
          y: round(Math.max(0, Math.min(slot.page.h - LINK_HEIGHT, y - LINK_HEIGHT / 2)))
        }, slot.page.id);
        if (base) commit([{ ...base, ...target, w }]);
      },
      remove: item && (() => { if (store.get(item.id)) commit([tombstone(item.id)]); }),
      closed: () => { note = null; }
    });
  }

  function follow(item) {
    if (item.url) {
      if (webAddress(item.url)) window.open(item.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const target = slotOf(item.to);
    if (!target) {
      toast('That page no longer exists');
      return;
    }
    leap(item.to, 3000);
  }

  function leap(pageId, hold) {
    const origin = slotOf(page.id);
    const from = { page: page.id, x: view.x + origin.x * view.s, y: view.y + origin.y * view.s, s: view.s };
    backButton.textContent = `Back to p.${pageNumber(from.page)}`;
    goTo(pageId);
    backButton.hidden = false;
    clearTimeout(backTimer);
    backTimer = setTimeout(() => { backButton.hidden = true; }, hold);
    backButton.onclick = () => {
      backButton.hidden = true;
      const slot = slotOf(from.page);
      if (!slot) return;
      stopMomentum();
      view.s = from.s;
      view.x = from.x - slot.x * view.s;
      view.y = from.y - slot.y * view.s;
      setCurrent(slot.page);
      moved();
    };
  }

  function topTap() {
    if (isBoard || !page || textEditor || gesture) return;
    const first = pagesOf(docId)[0];
    const slot = first && slotOf(first.id);
    if (!slot) return;
    if (page.id === first.id && view.y + slot.y * view.s > -40) return;
    stopMomentum();
    leap(first.id, 5000);
  }

  function drop(g) {
    const kind = placing;
    placing = null;
    const [x, y] = g.point;
    if (kind === 'memo') {
      const fit = (v, max) => round(isBoard ? v - MEMO / 2 : Math.max(0, Math.min(max - MEMO, v - MEMO / 2)));
      const item = newItem({ type: 'memo', w: MEMO, h: MEMO, x: fit(x, g.slot.page.w), y: fit(y, g.slot.page.h), text: '' }, g.slot.page.id);
      commit([item]);
      openNote(item);
    } else if (kind === 'link') editLink(g.slot, x, y);
    renderOptions();
  }

  function toggleRight(name) {
    closeNote();
    const wasOpen = !rightSide.hidden;
    right = right === name ? null : name;
    searches++;
    found = null;
    if (right) {
      rightSide.hidden = false;
      if (!wasOpen) slideIn(rightSide, '100%, 0');
      renderRight();
    } else {
      slideOut(rightSide, '100%, 0', () => {
        if (right) return;
        rightSide.hidden = true;
        renderRight();
      });
    }
    draw();
  }

  const rightHead = (text) => el('div', { class: 'side-head' },
    el('span', {}, text),
    el('button', { class: 'bare', 'aria-label': `Close ${text}`, onclick: () => toggleRight(right) }, '×'));

  function renderRight() {
    if (right === 'bookmarks') {
      const marked = pagesOf(docId).flatMap((p, i) => (p.bookmark ? [[p, i + 1]] : []));
      rightSide.replaceChildren(rightHead('Bookmarks'),
        marked.length ? '' : el('p', { class: 'muted' }, 'No bookmarks'),
        ...marked.map(([p, number]) => el('div', { class: 'mark-row' },
          el('button', { onclick: () => goTo(p.id) }, `Page ${number}`),
          el('input', {
            type: 'text', 'aria-label': `Title for page ${number}`, value: p.bookmarkTitle ?? '',
            placeholder: (p.text ?? '').trim().slice(0, 28) || 'Add a title',
            onchange: (e) => store.patch(p.id, { bookmarkTitle: e.target.value.trim() })
          }))));
    } else if (right === 'search') {
      const status = el('p', { class: 'muted', hidden: true });
      const list = el('div', { class: 'results' });
      const input = el('input', { type: 'search', placeholder: 'Search in PDF', 'aria-label': 'Search in PDF', enterkeyhint: 'search' });
      input.addEventListener('input', debounce(() => runSearch(input.value.trim(), list, status), 250));
      rightSide.replaceChildren(rightHead('Search'), input, status, list);
      input.focus();
    } else rightSide.replaceChildren();
  }

  async function runSearch(query, list, status) {
    if (right !== 'search') return;
    const token = ++searches;
    const stale = () => token !== searches || signal.aborted;
    found = query ? { pages: new Map(), at: null } : null;
    list.replaceChildren();
    status.hidden = !query;
    status.textContent = 'Searching';
    draw();
    if (!query) return;
    await search(pagesOf(docId), query, (result) => {
      found.pages.set(result.page, result);
      const rows = result.snippets.map(([before, hit, after], index) => el('button', {
        class: 'snippet',
        onclick: (e) => pick(e.currentTarget, index)
      }, before, el('mark', {}, hit), after));
      const pick = (row, index) => {
        if (found.at?.page === result.page && found.at.index === index) return;
        found.at = { page: result.page, index };
        for (const other of list.querySelectorAll('.snippet')) other.classList.toggle('on', other === row);
        reveal(result, index);
      };
      list.append(el('button', { class: 'result-page', 'data-result': result.page, onclick: () => pick(rows[0], 0) },
        `Page ${result.number} (${result.ranges.length} match${result.ranges.length > 1 ? 'es' : ''})`), ...rows);
      draw();
    }, stale);
    if (stale()) return;
    status.textContent = 'No matches';
    status.hidden = list.childElementCount > 0;
  }

  function reveal(result, index) {
    const slot = slotOf(result.page);
    if (!slot) return;
    finishText();
    stopMomentum();
    const [r] = pdftext.rects(result.chars, ...result.ranges[index]);
    const left = view.x + (slot.x + r.x0) * view.s;
    const end = view.x + (slot.x + r.x1) * view.s;
    if (left < 0 || end > stage.clientWidth) view.x = stage.clientWidth / 2 - (slot.x + (r.x0 + r.x1) / 2) * view.s;
    view.y = stage.clientHeight * 0.35 - (slot.y + r.y0) * view.s;
    clamp();
    setCurrent(slot.page);
    showChip();
    draw();
    renderBackgrounds();
  }

  async function keepAwake() {
    if (!display.awake || isBoard) {
      wake?.release().catch(() => {});
      wake = null;
      return;
    }
    if (wake || waking || document.hidden || !navigator.wakeLock) return;
    waking = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { if (wake === lock) wake = null; });
      if (signal.aborted || !display.awake) await lock.release();
      else wake = lock;
    } catch (error) {
      console.warn(error);
      toast('Could not keep the screen on');
    }
    waking = false;
  }

  function applyDisplay(key) {
    editor.dataset.toolbar = display.toolbar;
    if (!isBoard) {
      editor.dataset.theme = display.theme;
      dimmer.style.opacity = String((100 - display.brightness) / 100);
    }
    if (!key || key === 'awake') keepAwake();
    if (key === 'flow' || key === 'fit') {
      finishText();
      closeNote();
      stopMomentum();
      relayout();
      view.s = fitScale();
      view.x = (stage.clientWidth - unit.w * view.s) / 2;
      goTo(page.id);
    } else draw();
  }

  function scrollTrack() {
    if (isBoard || !layout.length) return null;
    const axis = flow() === 'horizontal' ? 'x' : 'y';
    const space = axis === 'x' ? stage.clientWidth : stage.clientHeight;
    const length = (axis === 'x' ? content.w : content.h) * view.s + MARGIN * 2;
    const range = length - space;
    const track = space - 42 - (axis === 'x' ? 100 : 70);
    if (range < 8 || track < 40) return null;
    const at = 8 + Math.max(0, Math.min(1, (MARGIN - view[axis]) / range)) * track;
    return { axis, range, track, at };
  }

  function placeScroller() {
    const bar = scrollTrack();
    scroller.hidden = !bar;
    if (!bar) return;
    scroller.classList.toggle('flat', bar.axis === 'x');
    scroller.style.top = bar.axis === 'y' ? `${bar.at}px` : '';
    scroller.style.left = bar.axis === 'x' ? `${bar.at}px` : '';
  }

  function flashScroller() {
    scroller.classList.add('show');
    clearTimeout(scrollerTimer);
    if (!grab) scrollerTimer = setTimeout(() => scroller.classList.remove('show'), 1800);
  }

  async function selectWord(e) {
    const held = gesture;
    const point = toWorld(e);
    const slot = slotAt(point);
    if (!slot?.page.bg) return false;
    const chars = await pdftext.pageText(slot.page.bg.blob, slot.page.bg.n).catch(() => null);
    if (!chars || signal.aborted || prefs.tool || (gesture && gesture !== held) || held.moved) return false;
    const range = pdftext.wordAt(chars, point[0] - slot.x, point[1] - slot.y, 8 / view.s);
    if (!range) return false;
    if (gesture) gesture = { type: 'hold', id: held.id };
    selection.clear();
    words = { page: slot.page.id, chars, from: range[0], to: range[1] };
    renderWordMenu(false);
    renderOptions();
    draw();
    return true;
  }

  async function copyWords() {
    if (!words) return;
    const text = pdftext.textOf(words.chars, words.from, words.to);
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied');
      clearWords();
    } catch {
      toast('Could not copy');
    }
  }
  seekRange.addEventListener('input', () => {
    scrubbing = true;
    seekTo(Number(seekRange.value));
  });
  seekRange.addEventListener('change', () => { scrubbing = false; });

  function soundSelected() {
    if (prefs.tool || selection.size !== 1) return null;
    const [item] = selected();
    return item?.type === 'audio' && store.get(item.rec) ? item : null;
  }

  function segmentsOf(item) {
    return chain(item.rec).map((id) => store.get(id));
  }

  function seekTo(seconds) {
    const item = soundSelected();
    if (!item) return;
    const list = segmentsOf(item);
    let rest = seconds;
    let at = 0;
    while (at < list.length - 1 && rest >= list[at].dur) rest -= list[at++].dur;
    seekTime.textContent = `${clock(seconds)} / ${clock(list.reduce((sum, r) => sum + r.dur, 0))}`;
    player.seek(list[at], rest).catch(() => toast('This recording cannot be played yet'));
  }

  function placeSeek() {
    const item = soundSelected();
    const slot = item && slotOf(selectionPage);
    const dragging = gesture && (gesture.type === 'move' || gesture.type === 'scale') && gesture.moved;
    const left = slot ? view.x + (slot.x + item.x + item.w / 2) * view.s : 0;
    const top = slot ? view.y + (slot.y + item.y) * view.s : 0;
    const bottom = slot ? top + item.h * view.s : 0;
    const off = !slot || dragging || bottom < 0 || top > stage.clientHeight;
    seekBar.hidden = off;
    if (off) return;
    const list = segmentsOf(item);
    const total = list.reduce((sum, r) => sum + r.dur, 0);
    const index = list.findIndex((r) => r.id === player.current?.id);
    const now = index < 0 ? 0 : list.slice(0, index).reduce((sum, r) => sum + r.dur, 0) + player.audio.currentTime;
    if (!scrubbing) {
      seekRange.max = total;
      seekRange.value = Math.min(total, now);
      seekTime.textContent = `${clock(Math.min(total, now))} / ${clock(total)}`;
    }
    const half = seekBar.offsetWidth / 2;
    const height = seekBar.offsetHeight;
    const fit = (y) => Math.max(8, Math.min(stage.clientHeight - height - 8, y));
    let y;
    if (selBar.hidden) {
      y = bottom + 14 + height < stage.clientHeight ? bottom + 14 : top - height - 14;
    } else {
      const bar = selBar.offsetHeight;
      if (top - bar - 18 >= 8) y = bottom + 14 + height < stage.clientHeight ? bottom + 14 : top - bar - 18 - height - 8;
      else y = top - height - 14 >= 8 ? top - height - 14 : bottom + 18 + bar + 8;
    }
    seekBar.style.left = `${Math.max(8, Math.min(stage.clientWidth - seekBar.offsetWidth - 8, left - half))}px`;
    seekBar.style.top = `${fit(y)}px`;
  }

  function showChip() {
    if (isBoard || !page) return;
    const pages = pagesOf(docId);
    pageChip.textContent = `${pages.findIndex((p) => p.id === page.id) + 1} of ${pages.length}`;
    pageChip.classList.add('show');
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => pageChip.classList.remove('show'), 1800);
  }

  function openJump() {
    jumping = true;
    jumper.hidden = false;
    jumper.firstChild.value = '';
    jumper.firstChild.focus();
  }

  function closeJump() {
    if (!jumping) return;
    jumping = false;
    jumper.hidden = true;
    jumper.firstChild.blur();
  }

  function jump(e) {
    e.preventDefault();
    const target = pagesOf(docId)[Number(jumper.firstChild.value.trim()) - 1];
    if (!target) return;
    closeJump();
    stopMomentum();
    goTo(target.id);
  }

  function items(pageId) {
    if (!index) {
      index = new Map(pagesOf(docId).map((p) => [p.id, itemsOf(p.id)]));
    }
    return index.get(pageId) ?? [];
  }
  const selected = () => items(selectionPage).filter((i) => selection.has(i.id));
  const local = (e) => {
    const rect = stage.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, type: e.pointerType };
  };
  const toWorld = (e) => {
    const at = local(e);
    return [(at.x - view.x) / view.s, (at.y - view.y) / view.s];
  };
  const toPage = (e, slot) => {
    const [x, y] = toWorld(e);
    return [x - slot.x, y - slot.y];
  };
  const slotOf = (pageId) => layout.find((slot) => slot.page.id === pageId);
  const slotAt = ([x, y]) => (isBoard ? layout[0]
    : layout.find((l) => x >= l.x && x <= l.x + l.page.w && y >= l.y && y <= l.y + l.page.h));

  const flow = () => (isBoard ? 'board' : compact ? (memoFull ? 'two' : 'vertical') : display.flow);

  function relayout() {
    const pages = pagesOf(docId);
    const width = isBoard ? 0 : Math.max(0, ...pages.map((p) => p.w));
    const height = isBoard ? 0 : Math.max(0, ...pages.map((p) => p.h));
    unit = { w: width, h: height };
    if (flow() === 'horizontal') {
      let x = 0;
      layout = pages.map((p) => {
        const slot = { page: p, x, y: (height - p.h) / 2 };
        x += p.w + PAGE_GAP;
        return slot;
      });
      content = { w: Math.max(0, x - PAGE_GAP), h: height };
    } else if (flow() === 'two' && pages.length > 1) {
      let y = 0;
      layout = [];
      for (let i = 0; i < pages.length; i += 2) {
        const pair = pages.slice(i, i + 2);
        pair.forEach((p, side) => layout.push({ page: p, x: side ? width + PAGE_GAP : width - p.w, y }));
        y += Math.max(...pair.map((p) => p.h)) + PAGE_GAP;
      }
      content = { w: width * 2 + PAGE_GAP, h: y - PAGE_GAP };
      unit.w = content.w;
    } else {
      let y = 0;
      layout = pages.map((p) => {
        const slot = { page: p, x: isBoard ? 0 : (width - p.w) / 2, y: isBoard ? 0 : y };
        y += p.h + PAGE_GAP;
        return slot;
      });
      content = { w: width, h: Math.max(0, y - PAGE_GAP) };
    }
  }

  function clamp() {
    if (isBoard || !layout.length) return;
    const fitAxis = (value, length, space, center) => (length <= space + 1
      ? (center ? (space - length) / 2 : MARGIN)
      : Math.min(MARGIN, Math.max(space - length - MARGIN, value)));
    const single = layout.length === 1;
    view.x = fitAxis(view.x, content.w * view.s, stage.clientWidth, flow() !== 'horizontal' || single);
    view.y = fitAxis(view.y, content.h * view.s, stage.clientHeight, flow() === 'horizontal' || single);
  }

  function visibleSlots(extra = 0) {
    if (isBoard) return layout;
    const top = -view.y / view.s;
    const bottom = top + stage.clientHeight / view.s;
    const left = -view.x / view.s;
    const end = left + stage.clientWidth / view.s;
    const shown = layout.flatMap((l, i) => (l.y + l.page.h >= top && l.y <= bottom && l.x + l.page.w >= left && l.x <= end ? [i] : []));
    return shown.length ? layout.slice(Math.max(0, shown[0] - extra), shown.at(-1) + 1 + extra) : [];
  }

  function setCurrent(next) {
    if (!next || next.id === page?.id) return;
    page = next;
    markThumb();
    saveLocation();
  }

  const saveLocation = debounce(() => {
    if (signal.aborted || !page) return;
    window.history.replaceState(null, '', `#doc/${docId}/${page.id}`);
    saveView();
  }, 600);

  function updateCurrent() {
    const top = -view.y / view.s;
    const bottom = top + stage.clientHeight / view.s;
    let best = null;
    let most = 0;
    const left = -view.x / view.s;
    const end = left + stage.clientWidth / view.s;
    for (const l of visibleSlots()) {
      const shown = Math.max(0, Math.min(bottom, l.y + l.page.h) - Math.max(top, l.y))
        * Math.max(0, Math.min(end, l.x + l.page.w) - Math.max(left, l.x)) / l.page.w;
      if (shown > most + 1) {
        most = shown;
        best = l.page;
      }
    }
    setCurrent(best);
  }

  function moved() {
    clamp();
    updateCurrent();
    showChip();
    flashScroller();
    closeNote();
    draw();
    renderBackgrounds();
    saveLocation();
  }

  function scrollBy(dx, dy) {
    view.x += dx;
    view.y += dy;
    moved();
  }

  function goTo(pageId) {
    const slot = slotOf(pageId);
    if (!slot) return;
    finishText();
    if (compact) {
      showPage(layout.indexOf(slot));
      return;
    }
    if (!isBoard) {
      const lead = (space, length) => (!compact && display.fit === 'page' ? Math.max(MARGIN, (space - length) / 2) : MARGIN);
      if (flow() === 'horizontal') view.x = Math.max(MARGIN, (stage.clientWidth - slot.page.w * view.s) / 2) - slot.x * view.s;
      else view.y = lead(stage.clientHeight, slot.page.h * view.s) - slot.y * view.s;
      clamp();
    }
    flashScroller();
    setCurrent(slot.page);
    showChip();
    draw();
    renderBackgrounds();
  }

  function showPage(index) {
    const slot = layout[Math.max(0, Math.min(layout.length - 1, index))];
    if (!slot) return;
    view.x = (stage.clientWidth - unit.w * view.s) / 2;
    view.y = FIT_GAP - slot.y * view.s;
    setCurrent(slot.page);
    clamp();
    draw();
    renderBackgrounds();
  }

  function onResize() {
    if (!stage.clientWidth || !stage.clientHeight) return;
    for (const canvas of [base, live]) {
      canvas.width = stage.clientWidth * devicePixelRatio;
      canvas.height = stage.clientHeight * devicePixelRatio;
    }
    const first = !size.w;
    const ratio = first ? 1 : stage.clientWidth / size.w;
    size = { w: stage.clientWidth, h: stage.clientHeight };
    if (compact) {
      relayout();
      view.s = fitScale();
      showPage(first ? 0 : Math.max(0, layout.findIndex((l) => l.page.id === page?.id)));
      return;
    }
    if (first) {
      if (!restoreView()) fit();
      return;
    }
    if (!isBoard && ratio !== 1) {
      const x = -view.x / view.s;
      const y = -view.y / view.s;
      view.s *= ratio;
      view.x = -x * view.s;
      view.y = -y * view.s;
    }
    clamp();
    draw();
    renderBackgrounds();
  }

  function saveView() {
    if (compact) return;
    const slot = page && size.w && slotOf(page.id);
    if (!slot) return;
    localStorage.setItem(`gn.view:${docId}`, JSON.stringify({
      page: page.id, s: view.s, x: view.x + slot.x * view.s, y: view.y + slot.y * view.s, width: size.w
    }));
  }

  function restoreView() {
    if (compact) return false;
    const saved = JSON.parse(localStorage.getItem(`gn.view:${docId}`) || 'null');
    const slot = saved && (!startPage || startPage === saved.page) && slotOf(saved.page);
    if (!slot) return false;
    const ratio = isBoard ? 1 : stage.clientWidth / saved.width;
    view.s = saved.s * ratio;
    view.x = saved.x * ratio - slot.x * view.s;
    view.y = saved.y * ratio - slot.y * view.s;
    page = slot.page;
    moved();
    return true;
  }

  function fit() {
    if (!page) return;
    stopMomentum();
    if (isBoard) {
      const list = items(page.id);
      const b = list.length ? bounds(list) : { x: -300, y: -200, w: 600, h: 400 };
      view.s = Math.min(1.5, (stage.clientWidth - 60) / Math.max(b.w, 100), (stage.clientHeight - 60) / Math.max(b.h, 100));
      view.x = stage.clientWidth / 2 - (b.x + b.w / 2) * view.s;
      view.y = stage.clientHeight / 2 - (b.y + b.h / 2) * view.s;
      draw();
      return;
    }
    view.s = fitScale();
    goTo(page.id);
  }

  function fitScale() {
    const width = (stage.clientWidth - FIT_GAP * 2) / unit.w;
    if (compact) return (stage.clientWidth - FIT_GAP * 2) / unit.w;
    return layout.length === 1 || display.fit === 'page' ? Math.min(width, (stage.clientHeight - FIT_GAP * 2) / unit.h) : width;
  }

  function snapToFit() {
    if (isBoard || !layout.length) return;
    const target = fitScale();
    const from = view.s;
    if (from < target * 0.85 || from > target * 1.18 || from === target) return;
    stopMomentum();
    const start = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / 180);
      const next = k === 1 ? target : from + (target - from) * k * (2 - k);
      zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, next / view.s);
      momentum = k < 1 ? requestAnimationFrame(tick) : 0;
    };
    momentum = requestAnimationFrame(tick);
  }
  const snapSoon = debounce(() => { if (!signal.aborted) snapToFit(); }, 220);

  function zoomAt(cx, cy, factor) {
    finishText();
    const lowest = isBoard ? 0.1 : Math.min(0.4, (stage.clientWidth / unit.w) * 0.4);
    const next = Math.max(lowest, Math.min(8, view.s * factor));
    view.x = cx - ((cx - view.x) / view.s) * next;
    view.y = cy - ((cy - view.y) / view.s) * next;
    view.s = next;
    moved();
  }

  function renderBackgrounds() {
    renderTimer ||= setTimeout(drainBackgrounds, 120);
    preloadText();
    clearTimeout(detailTimer);
    detailTimer = setTimeout(sharpen, 220);
  }

  const baseScale = (p) => Math.max(1, Math.min(view.s * devicePixelRatio, Math.sqrt(6e6 / (p.w * p.h))));

  function dropDetail(id) {
    const entry = details.get(id);
    if (!entry) return;
    entry.canvas.width = 0;
    details.delete(id);
  }

  async function calm() {
    for (let waited = 0; momentum && waited < 600 && !signal.aborted; waited += 60) await new Promise((r) => setTimeout(r, 60));
  }

  async function sharpen() {
    if (signal.aborted) return;
    if (detailing || gesture || momentum) {
      clearTimeout(detailTimer);
      detailTimer = setTimeout(sharpen, 220);
      return;
    }
    detailing = true;
    try {
      const scale = view.s * devicePixelRatio;
      const shown = visibleSlots().filter((l) => l.page.bg);
      for (const id of [...details.keys()]) if (!shown.some((l) => l.page.id === id)) dropDetail(id);
      for (const slot of shown) {
        const p = slot.page;
        if (scale <= baseScale(p) * 1.05) {
          dropDetail(p.id);
          continue;
        }
        const left = -view.x / view.s - slot.x;
        const top = -view.y / view.s - slot.y;
        const w = stage.clientWidth / view.s;
        const h = stage.clientHeight / view.s;
        const clip = (margin) => {
          const x = Math.max(0, left - w * margin);
          const y = Math.max(0, top - h * margin);
          return { x, y, w: Math.min(p.w, left + w * (1 + margin)) - x, h: Math.min(p.h, top + h * (1 + margin)) - y };
        };
        const seen = clip(0);
        if (seen.w <= 0 || seen.h <= 0) continue;
        const have = details.get(p.id);
        if (have && have.blob === p.bg.blob && have.n === p.bg.n && Math.abs(have.scale - scale) < scale * 0.02
          && have.x <= seen.x + 0.5 && have.y <= seen.y + 0.5 && have.x + have.w >= seen.x + seen.w - 0.5 && have.y + have.h >= seen.y + seen.h - 0.5) continue;
        const area = clip(0.12);
        const canvas = await pdf.renderRegion(p.bg.blob, p.bg.n, scale, area);
        await calm();
        if (signal.aborted) {
          canvas.width = 0;
          break;
        }
        dropDetail(p.id);
        details.set(p.id, { ...area, w: canvas.width / scale, h: canvas.height / scale, canvas, scale, blob: p.bg.blob, n: p.bg.n });
        draw();
      }
    } catch (error) {
      console.warn(error);
    }
    detailing = false;
  }

  async function drainBackgrounds() {
    renderTimer = 0;
    if (rendering || signal.aborted) return;
    rendering = true;
    try {
      for (;;) {
        const shown = visibleSlots();
        const wanted = [...shown, ...visibleSlots(1).filter((l) => !shown.includes(l))].filter((l) => l.page.bg);
        const target = wanted.map(({ page: p }) => {
          const scale = baseScale(p);
          const have = backgrounds.get(p.id);
          const stale = !have || have.blob !== p.bg.blob || have.n !== p.bg.n || Math.abs(have.scale - scale) > scale * 0.2;
          return stale ? { p, scale } : null;
        }).find(Boolean);
        for (const [id, entry] of backgrounds) {
          if (backgrounds.size <= 4) break;
          if (wanted.some((l) => l.page.id === id)) continue;
          entry.canvas.width = 0;
          backgrounds.delete(id);
          pdf.release(entry.blob, entry.n).catch(() => {});
        }
        if (!target || signal.aborted) break;
        const { p, scale } = target;
        const canvas = await pdf.renderPage(p.bg.blob, p.bg.n, scale);
        await calm();
        if (signal.aborted) {
          canvas.width = 0;
          break;
        }
        backgrounds.set(p.id, { canvas, scale, blob: p.bg.blob, n: p.bg.n });
        draw();
      }
    } catch (error) {
      console.warn(error);
      setTimeout(renderBackgrounds, 3000);
    }
    rendering = false;
  }

  function prepare(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const d = devicePixelRatio;
    ctx.setTransform(view.s * d, 0, 0, view.s * d, view.x * d, view.y * d);
    return ctx;
  }

  function draw() {
    if (signal.aborted) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }

  function paintSlot(ctx, slot, area) {
    const p = slot.page;
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.fillStyle = p.color;
    if (p.infinite) {
      ctx.fillRect(area.x, area.y, area.w, area.h);
      drawTemplate(ctx, p, area);
    } else {
      ctx.fillRect(0, 0, p.w, p.h);
      ctx.beginPath();
      ctx.rect(0, 0, p.w, p.h);
      ctx.clip();
      if (p.bg) {
        const entry = backgrounds.get(p.id);
        if (entry) ctx.drawImage(entry.canvas, 0, 0, p.w, p.h);
        const detail = details.get(p.id);
        if (detail && detail.blob === p.bg.blob && detail.n === p.bg.n) ctx.drawImage(detail.canvas, detail.x, detail.y, detail.w, detail.h);
      } else drawTemplate(ctx, p, { x: 0, y: 0, w: p.w, h: p.h });
    }
    for (const item of items(p.id)) {
      if (textEditor?.id === item.id || cropping?.id === item.id) continue;
      const shown = preview?.has(item.id) ? preview.get(item.id) : [item];
      const unheard = playback && item.t > playback.time && item.t <= playback.rec.start + playback.rec.dur * 1000;
      if (item.type === 'audio') ctx.globalAlpha = !prefs.tool && selection.has(item.id) ? 1 : 0.4;
      else ctx.globalAlpha = unheard ? 0.18 : 1;
      if (item.type === 'tape' && revealed.has(item.id)) ctx.globalAlpha *= 0.12;
      for (const part of shown) drawItem(ctx, part, draw, part.type === 'audio' && isPlaying(part), part.type === 'link' ? linkLabel(part) : undefined);
    }
    ctx.restore();
  }

  function paint() {
    const ctx = prepare(base);
    const area = { x: -view.x / view.s, y: -view.y / view.s, w: stage.clientWidth / view.s, h: stage.clientHeight / view.s };
    for (const slot of visibleSlots()) paintSlot(ctx, slot, area);
    paintLive();
    placeWords();
    placeSelection();
    placeClip();
    placeSeek();
    placeScroller();
    markPicked();
  }

  function markPicked() {
    if (panel !== 'recordings') return;
    const item = soundSelected();
    const ids = item ? chain(item.rec) : playback ? [playback.rec.id] : [];
    for (const row of side.querySelectorAll('.rec-row')) row.classList.toggle('picked', ids.includes(row.dataset.row));
  }

  function drawLive() {
    liveFrame ||= requestAnimationFrame(paintLive);
  }

  function paintLive() {
    cancelAnimationFrame(liveFrame);
    liveFrame = 0;
    const ctx = prepare(live);
    live.style.mixBlendMode = (gesture?.type === 'draw' && gesture.item.tool === 'hl') || (gesture?.type === 'mark' && gesture.tool === 'mark-hl') ? 'multiply' : '';
    ctx.lineWidth = 1.2 / view.s;
    ctx.strokeStyle = '#2563eb';
    if (gesture?.type === 'draw' || gesture?.type === 'shape') {
      const { slot, item } = gesture;
      ctx.save();
      ctx.translate(slot.x, slot.y);
      if (!isBoard) {
        ctx.beginPath();
        ctx.rect(0, 0, slot.page.w, slot.page.h);
        ctx.clip();
      }
      if (gesture.type === 'draw') drawStroke(ctx, item, true);
      else drawItem(ctx, item);
      ctx.restore();
    }
    if (gesture?.type === 'lasso' && gesture.pts.length > 1) {
      ctx.save();
      ctx.translate(gesture.slot.x, gesture.slot.y);
      ctx.beginPath();
      gesture.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.fillStyle = 'rgba(37, 99, 235, .08)';
      ctx.fill();
      ctx.setLineDash([6 / view.s, 4 / view.s]);
      ctx.lineWidth = 1.6 / view.s;
      ctx.stroke();
      ctx.restore();
    }
    {
      const box = gesture?.type === 'clip'
        ? { slot: gesture.slot, x: Math.min(gesture.from[0], gesture.to[0]), y: Math.min(gesture.from[1], gesture.to[1]), w: Math.abs(gesture.to[0] - gesture.from[0]), h: Math.abs(gesture.to[1] - gesture.from[1]) }
        : clipRect && slotOf(clipRect.page) ? { slot: slotOf(clipRect.page), ...clipRect } : null;
      if (box) {
        ctx.save();
        ctx.translate(box.slot.x, box.slot.y);
        ctx.fillStyle = 'rgba(37, 99, 235, .08)';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.setLineDash([6 / view.s, 4 / view.s]);
        ctx.lineWidth = 1.6 / view.s;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
        ctx.restore();
      }
    }
    if (gesture?.type === 'erase') {
      ctx.beginPath();
      ctx.arc(gesture.at[0], gesture.at[1], gesture.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const slot of found ? visibleSlots() : []) {
      const result = found.pages.get(slot.page.id);
      result?.ranges.forEach((range, i) => {
        const current = found.at?.page === slot.page.id && found.at.index === i;
        ctx.fillStyle = current ? 'rgba(255, 183, 0, .6)' : 'rgba(255, 236, 61, .38)';
        for (const r of pdftext.rects(result.chars, ...range)) ctx.fillRect(slot.x + r.x0, slot.y + r.y0, r.x1 - r.x0, r.y1 - r.y0);
      });
    }
    if (gesture?.type === 'mark' && gesture.chars && (gesture.held || gesture.dragged)) {
      const range = markRange(gesture, gesture.chars);
      if (range) {
        ctx.fillStyle = gesture.tool === 'mark-hl' ? prefs.markColor : MARK_COLORS[gesture.tool.slice(5)];
        ctx.globalAlpha = 0.35;
        for (const r of pdftext.rects(gesture.chars, ...range)) ctx.fillRect(gesture.slot.x + r.x0, gesture.slot.y + r.y0, r.x1 - r.x0, r.y1 - r.y0);
        ctx.globalAlpha = 1;
      }
    }
    if (gesture?.type === 'badge' && gesture.armed) {
      const [shown] = preview?.get(gesture.item.id) ?? [gesture.item];
      ctx.strokeRect(gesture.slot.x + shown.x - 3, gesture.slot.y + shown.y - 3, shown.w + 6, shown.h + 6);
    }
    const marked = words && slotOf(words.page);
    if (marked) {
      ctx.fillStyle = 'rgba(22, 104, 217, .28)';
      for (const r of pdftext.rects(words.chars, words.from, words.to)) {
        ctx.fillRect(marked.x + r.x0, marked.y + r.y0, r.x1 - r.x0, r.y1 - r.y0);
      }
    }
    const slot = selection.size && slotOf(selectionPage);
    if (!slot) return;
    if (cropping && cropping.page === selectionPage) {
      ctx.translate(slot.x, slot.y);
      drawCropMode(ctx);
      return;
    }
    const list = selected().flatMap((i) => preview?.get(i.id) ?? [i]);
    if (!list.length) return;
    const b = bounds(list);
    ctx.translate(slot.x, slot.y);
    ctx.setLineDash([6 / view.s, 4 / view.s]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);
    if (list.every((i) => i.type === 'mark')) return;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2 / view.s;
    for (const g of gripsOf(b)) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, 6 / view.s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function commit(changes) {
    const before = changes.map((r) => structuredClone(store.get(r.id) ?? { id: r.id, kind: r.kind, del: true }));
    undoStack.push({ before, after: changes.map((r) => structuredClone(r)) });
    if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0;
    store.put(changes);
    updateHistoryButtons();
    if (compact) spareSoon();
  }

  const spareSoon = debounce(() => {
    if (signal.aborted || gesture) return;
    const pages = pagesOf(docId);
    let blank = 0;
    while (blank < pages.length && !itemsOf(pages[pages.length - 1 - blank].id).length) blank++;
    const want = 1;
    if (blank < want) {
      const last = pages.at(-1).order;
      store.put(Array.from({ length: want - blank }, (_, n) => newPage(docId, last + n + 1, MEMO_PAGE)));
    } else if (blank > want) {
      const extra = pages.slice(pages.length - blank + want).filter((p) => p.id !== page?.id);
      if (extra.length === blank - want) store.put(extra.map((p) => ({ id: p.id, kind: p.kind, del: true })));
    }
  }, 500);

  function splitLegacy() {
    const pages = pagesOf(docId);
    const tall = pages.filter((p) => p.h > MEMO_PAGE.h * 1.5);
    if (!tall.length) return;
    const records = [];
    for (const old of tall) {
      const list = itemsOf(old.id);
      const reach = list.length ? bounds(list) : { y: 0, h: 0 };
      const count = Math.max(1, Math.ceil((reach.y + reach.h) / MEMO_PAGE.h));
      const fresh = [{ ...old, h: MEMO_PAGE.h }];
      for (let k = 1; k < count; k++) fresh.push(newPage(docId, old.order + k / (count + 1), MEMO_PAGE));
      for (const item of list) {
        const b = bounds([item]);
        const k = Math.min(count - 1, Math.max(0, Math.floor((b.y + b.h / 2) / MEMO_PAGE.h)));
        records.push(k ? { ...transform(item, (x) => x, (y) => y - k * MEMO_PAGE.h, 1), page: fresh[k].id } : item);
      }
      records.push(...fresh);
    }
    store.put(records);
  }

  function history(from, to, side) {
    const entry = from.pop();
    if (!entry) return;
    to.push(entry);
    selection.clear();
    store.put(entry[side].map((r) => structuredClone(r)));
    if (compact) spareSoon();
    const target = entry[side].find((r) => !r.del && (r.page || r.kind === 'page'));
    const at = target && (target.page ?? target.id);
    if (at && !visibleSlots().some((l) => l.page.id === at)) goTo(at);
    updateHistoryButtons();
    renderOptions();
  }

  function updateHistoryButtons() {
    undoButton.disabled = !undoStack.length;
    redoButton.disabled = !redoStack.length;
  }

  const newItem = (fields, pageId = page.id) => ({ id: uid(), kind: 'item', doc: docId, page: pageId, z: Date.now() + Math.random(), t: Date.now(), ...fields });
  const tombstone = (id) => ({ id, kind: 'item', del: true });

  const memoList = el('div', { class: 'pop memo-list', hidden: true });
  stage.append(memoList);
  function showMemoList(anchor) {
    const order = new Map(pagesOf(docId).map((p, i) => [p.id, i]));
    const list = pagesOf(docId).flatMap((p) => itemsOf(p.id).filter((i) => i.type === 'memo' && !i.del))
      .sort((a, b) => order.get(a.page) - order.get(b.page) || a.y - b.y || a.x - b.x);
    memoList.replaceChildren(...(list.length
      ? list.map((item, n) => {
        const text = item.note ? memoText(item.note).replace(/\s+/g, ' ').slice(0, 24) : '';
        return el('button', {
          onclick: async () => {
            memoList.hidden = true;
            goTo(item.page);
            await new Promise((r) => setTimeout(r, 60));
            openNote(item);
          }
        }, `Memo ${n + 1} \u00b7 Page ${order.get(item.page) + 1}${text ? ` \u00b7 ${text}` : ''}`);
      })
      : [el('span', { class: 'empty' }, 'No memos yet')]));
    memoList.hidden = false;
    const box = anchor.getBoundingClientRect();
    const host = stage.getBoundingClientRect();
    memoList.style.left = `${Math.max(8, Math.min(stage.clientWidth - memoList.offsetWidth - 8, box.left - host.left))}px`;
    memoList.style.top = `${Math.max(8, box.bottom - host.top + 8)}px`;
    const close = (e) => {
      if (memoList.contains(e.target)) return;
      memoList.hidden = true;
      document.removeEventListener('pointerdown', close, true);
    };
    setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  }

  function setClip(on) {
    clipMode = on;
    clipRect = null;
    clipBar.hidden = true;
    if (clipButton) clipButton.classList.toggle('on', on);
    if (on) {
      finishText();
      closeNote();
      placing = null;
      prefs.tool = null;
      selection.clear();
      savePrefs();
      renderOptions();
    }
    draw();
    drawLive();
  }

  function placeClip() {
    if (!clipRect) { clipBar.hidden = true; return; }
    const slot = slotOf(clipRect.page);
    if (!slot) { clipBar.hidden = true; return; }
    clipBar.hidden = false;
    const half = clipBar.offsetWidth / 2;
    const h = clipBar.offsetHeight;
    const top = view.y + (slot.y + clipRect.y) * view.s;
    const bottom = view.y + (slot.y + clipRect.y + clipRect.h) * view.s;
    const mid = view.x + (slot.x + clipRect.x + clipRect.w / 2) * view.s;
    const y = top - h - 14 >= 8 ? top - h - 14 : bottom + 14;
    clipBar.style.left = `${Math.max(8 + half, Math.min(stage.clientWidth - half - 8, mid))}px`;
    clipBar.style.top = `${Math.max(8, Math.min(stage.clientHeight - h - 8, y))}px`;
  }

  async function copyArea(asImage) {
    const r = clipRect;
    const target = pagesOf(docId).find((p) => p.id === r?.page) ?? page;
    if (!r) return;
    if (asImage) {
      try {
        const blob = await regionBlob(target, r);
        const item = newItem({ type: 'image', blob: await store.addBlob(blob), x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) }, target.id);
        clipboard = [item];
        navigator.clipboard?.writeText(CLIP_MARK).catch(() => {});
        toast('Copied as image');
      } catch (error) {
        console.warn(error);
        toast('Could not copy the area');
      }
    } else {
      const poly = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      const found = lassoTargets(poly, items(target.id));
      if (!found.length) { toast('No writing in this area'); return; }
      clipboard = structuredClone(found);
      navigator.clipboard?.writeText(CLIP_MARK).catch(() => {});
      toast('Copied writing');
    }
    setClip(false);
  }

  function setTool(tool) {
    if (clipMode) setClip(false);
    finishText();
    closeNote();
    if (words && MARKS.some(([id]) => id === tool)) {
      markWords(tool);
      return;
    }
    words = null;
    placing = null;
    if (prefs.tool === tool) prefs.tool = null;
    else {
      prefs.tool = tool;
      prefs.finger = buttonPointer === 'touch';
    }
    buttonPointer = '';
    popOpen = prefs.tool === 'shape';
    selection.clear();
    savePrefs();
    renderOptions();
    preloadText();
    draw();
  }

  function swatches(key, colors = PEN_COLORS, picked) {
    const apply = (color) => {
      prefs[key] = color;
      if (!colors.includes(color)) (prefs.recent ||= {})[key] = color;
      picked?.();
      savePrefs();
      if (selection.size) commit(selected().filter((i) => i.type !== 'image' && i.type !== 'tape').map((i) => ({ ...i, color })));
      renderOptions();
    };
    return [
      ...[...colors, recentOf(key, colors)].filter(Boolean).map((color) => el('button', {
        class: `swatch${prefs[key] === color ? ' on' : ''}`,
        style: `background:${color}`,
        'aria-label': color,
        onclick: () => apply(color)
      })),
      el('label', { class: 'picker', title: 'Custom color' },
        el('input', { type: 'color', value: prefs[key], 'aria-label': 'Custom color', onchange: (e) => apply(e.target.value) }))
    ];
  }

  const SHAPES = [
    ['line', 'Line', '<path d="M5 19 L19 5"/>'],
    ['arrow', 'Arrow', '<path d="M5 19 L19 5 M10 5 H19 V14"/>'],
    ['rect', 'Rectangle', '<rect x="4" y="6" width="16" height="12" rx="2"/>'],
    ['ellipse', 'Ellipse', '<ellipse cx="12" cy="12" rx="8" ry="6"/>']
  ];

  const nib = (variable, color) => svgOf(variable
    ? `<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="${color}" stroke-linecap="round"><path d="M4 19 C7 12 10 6 14 7" stroke-width="1"/><path d="M14 7 C18 8 19 14 22 17" stroke-width="4.4"/><path d="M22 17 C25 20 30 15 36 5" stroke-width="1.2"/></svg>`
    : `<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="${color}" stroke-linecap="round" stroke-width="2.2"><path d="M4 19 C7 12 10 6 14 7 C18 8 19 14 22 17 C25 20 30 15 36 5"/></svg>`);

  let dock = 'top';
  let tucked = false;
  const toolBarEl = compact ? null : editor.querySelector('.tool-bar');

  let barX = 0;
  let barMotion = null;
  function moveBar() {
    barMotion?.stop();
    toolBarEl.style.visibility = '';
    if (dock === 'top') {
      barX = 0;
      toolBarEl.style.removeProperty('--tx');
      return;
    }
    const width = toolBarEl.offsetWidth;
    const to = !tucked ? 0 : dock === 'left' ? -(width + 20) : width + 50;
    barMotion = spring(barX, to, { response: 0.4, damping: tucked ? 1 : 0.86 }, (x) => {
      barX = x;
      toolBarEl.style.setProperty('--tx', `${x}px`);
    }, () => { if (to !== 0) toolBarEl.style.visibility = 'hidden'; });
  }

  function applyDock() {
    editor.dataset.dock = dock;
    toolBarEl.classList.toggle('tucked', dock !== 'top' && tucked);
    editor.dataset.tucked = dock !== 'top' && tucked ? '1' : '';
    moveBar();
    popOpen = false;
    renderOptions();
  }

  function initDock() {
    dock = ['top', 'left', 'right'].includes(prefs.dock) ? prefs.dock : 'top';
    const zones = Object.fromEntries(['top', 'left', 'right'].map((side) => [side, editor.querySelector(`.dock-zone.${side}`)]));
    const zoneAt = (x) => {
      const box = editor.getBoundingClientRect();
      if (x < box.left + box.width * 0.22) return 'left';
      if (x > box.right - box.width * 0.22) return 'right';
      return 'top';
    };
    let timer = 0;
    let start = null;
    let target = null;
    const mark = () => { for (const [side, zone] of Object.entries(zones)) zone.classList.toggle('on', side === target); };
    dockGrip.addEventListener('pointerdown', (e) => {
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        target = dock;
        editor.classList.add('docking');
        dockGrip.setPointerCapture(e.pointerId);
        mark();
      }, 380);
    });
    dockGrip.addEventListener('pointermove', (e) => {
      if (target) { target = zoneAt(e.clientX); mark(); return; }
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) { clearTimeout(timer); start = null; }
    });
    const release = (drop) => {
      clearTimeout(timer);
      start = null;
      if (!target) return;
      const next = target;
      target = null;
      editor.classList.remove('docking');
      if (drop && next !== dock) {
        dock = next;
        tucked = false;
        prefs.dock = dock;
        savePrefs();
        applyDock();
      }
    };
    dockGrip.addEventListener('pointerup', () => release(true));
    dockGrip.addEventListener('pointercancel', () => release(false));

    let swipe = null;
    let swiped = false;
    toolBarEl.addEventListener('pointerdown', (e) => {
      swiped = false;
      swipe = dock !== 'top' && !e.target.closest('.dock-grip') ? { x: e.clientX, y: e.clientY } : null;
    });
    toolBarEl.addEventListener('pointermove', (e) => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      if (Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const toward = dock === 'left' ? dx < 0 : dx > 0;
      if (toward === tucked) return;
      tucked = toward;
      swiped = true;
      swipe = null;
      applyDock();
    });
    for (const type of ['pointerup', 'pointercancel']) toolBarEl.addEventListener(type, () => { swipe = null; });
    let rim = null;
    editor.addEventListener('pointerdown', (e) => {
      const box = editor.getBoundingClientRect();
      const near = dock === 'right' ? e.clientX > box.right - 70 : dock === 'left' ? e.clientX < box.left + 40 : false;
      rim = tucked && near ? { x: e.clientX, y: e.clientY } : null;
    }, true);
    editor.addEventListener('pointermove', (e) => {
      if (!rim) return;
      const dx = e.clientX - rim.x;
      if (Math.abs(dx) < 16 || Math.abs(dx) < Math.abs(e.clientY - rim.y)) return;
      if (dock === 'right' ? dx < 0 : dx > 0) { rim = null; tucked = false; applyDock(); }
    }, true);
    for (const type of ['pointerup', 'pointercancel']) editor.addEventListener(type, () => { rim = null; }, true);
    for (const edge of editor.querySelectorAll('.dock-edge')) {
      let from = null;
      const reveal = () => { from = null; if (!tucked) return; tucked = false; applyDock(); };
      edge.addEventListener('pointerdown', (e) => { from = e.clientX; try { edge.setPointerCapture(e.pointerId); } catch {} });
      edge.addEventListener('pointermove', (e) => {
        if (from === null) return;
        const dx = e.clientX - from;
        if (edge.classList.contains('left') ? dx > 16 : dx < -16) reveal();
      });
      edge.addEventListener('click', reveal);
      edge.addEventListener('pointerup', () => { from = null; });
      edge.addEventListener('pointercancel', () => { from = null; });
    }
    toolBarEl.addEventListener('click', (e) => {
      if (swiped) {
        swiped = false;
        e.stopPropagation();
        e.preventDefault();
      } else if (tucked && dock !== 'top') {
        tucked = false;
        e.stopPropagation();
        e.preventDefault();
        applyDock();
      }
    }, true);
    applyDock();
  }

  let textMore = false;

  function toolPanel(tool, colorKey) {
    return [el('div', { class: 'pop-scroll' }, ...panelParts(tool, colorKey))];
  }

  function panelParts(tool, colorKey) {
    const section = (label, ...body) => el('div', { class: 'sec' }, el('div', { class: 'sec-label' }, label), ...body);
    const choice = (on, onclick, ...content) => el('button', { class: on ? 'on' : '', onclick }, ...content);
    const pick = (key, value) => () => { prefs[key] = value; savePrefs(); renderOptions(); };
    const thickness = (key, { min = 0.5, max = 10, step = 0.5, tint = colorKey, real = 0 } = {}) => {
      if (prefs[key] > max) { prefs[key] = max; savePrefs(); }
      const value = el('span', { class: 'thick-val' });
      const mark = el('i', { class: 'thick-dot' });
      const box = real ? (key === 'hlSize' ? 40 : 20) : 16;
      const input = el('input', {
        type: 'range', min: String(min), max: String(max), step: String(step), value: String(prefs[key]), 'aria-label': 'Thickness',
        oninput: (e) => { prefs[key] = Number(e.target.value); savePrefs(); sync(); }
      });
      const sync = () => {
        const size = Number(input.value);
        value.textContent = `${size} pt`;
        input.style.setProperty('--p', `${(size - min) / (max - min) * 100}%`);
        const px = real ? Math.min(box, Math.max(2, real(size) * view.s)) : Math.min(16, 2 + size * 0.9);
        mark.style.width = mark.style.height = `${px}px`;
        mark.style.background = prefs[tint] || '#9ca3af';
      };
      sync();
      return el('div', { class: 'thick' }, el('span', { class: 'thick-mark', style: real ? `flex-basis:${box}px;height:${box}px` : '' }, mark), input, value);
    };
    const names = { pen: 'Pen', hl: 'Highlighter', eraser: 'Eraser', shape: 'Shape', text: 'Text' };
    if (tool === 'tape') {
      return [...tapes.tapeOptions({ section, range: (key, min, max, step) => thickness(key, { min, max, step, tint: '' }) })];
    }
    const parts = [el('div', { class: 'pop-title' }, names[tool])];
    if (compact && (tool === 'pen' || tool === 'hl')) {
      parts.push(el('div', { class: 'choices-row' }, [['pen', 'Pen'], ['hl', 'Highlighter']].map(([id, label]) =>
        choice(tool === id, () => { prefs.tool = id; savePrefs(); renderOptions(); }, label))));
    }
    if (tool === 'text') {
      const tintRow = (key, colors) => el('div', { class: 'swatches' },
        el('button', { class: `swatch none${prefs[key] ? '' : ' on'}`, 'aria-label': 'None', onclick: pick(key, '') }),
        ...colors.map((color) => el('button', { class: `swatch${prefs[key] === color ? ' on' : ''}`, style: `background:${color}`, 'aria-label': color, onclick: pick(key, color) })),
        el('label', { class: 'picker', title: 'Custom color' },
          el('input', { type: 'color', value: prefs[key] || '#111827', 'aria-label': 'Custom color', onchange: (e) => pick(key, e.target.value)() })));
      const bump = (step) => () => { prefs.textSize = Math.max(6, Math.min(96, prefs.textSize + step)); savePrefs(); renderOptions(); };
      const dashes = [['solid', ''], ['dotted', '1 3'], ['dashed', '4 3'], ['long', '8 3'], ['dashdot', '6 2 1 2']];
      parts.push(
        section('Text color', el('div', { class: 'swatches' }, swatches('textColor'))),
        section('Font settings', el('div', { class: 'stepper-row' },
          el('span', { class: 'stepper-label' }, 'Size'),
          el('span', { class: 'stepper-val' }, `${prefs.textSize} pt`),
          el('div', { class: 'stepper' },
            el('button', { 'aria-label': 'Smaller', onclick: bump(-1) }, '\u2212'),
            el('button', { 'aria-label': 'Larger', onclick: bump(1) }, '+')))),
        el('button', { class: `more-head${textMore ? ' open' : ''}`, onclick: () => { textMore = !textMore; renderOptions(); } },
          el('span', {}, 'Additional settings'),
          svgOf('<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9 L12 15 L18 9"/></svg>')));
      if (textMore) {
        parts.push(
          section('Border color', tintRow('textBorder', ['#dc2626', '#f59e0b', '#facc15', '#16a34a', '#2563eb'])),
          section('Border thickness', thickness('textBorderSize', { max: 6, tint: 'textBorder' })),
          section('Border style', el('div', { class: 'choices-row' }, dashes.map(([value, dash]) => {
            const button = choice(prefs.textBorderStyle === value, pick('textBorderStyle', value),
              svgOf(`<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="${dash}"><path d="M5 19 L19 5"/></svg>`));
            button.setAttribute('aria-label', value);
            return button;
          }))),
          section('Background color', tintRow('textBg', ['#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#bfdbfe'])));
      }
      return parts;
    }
    if (tool === 'eraser') {
      parts.push(section('Mode', el('div', { class: 'choices-row' }, [['object', 'Whole'], ['partial', 'Partial']].map(([value, label]) =>
        choice(prefs.eraser === value, pick('eraser', value), label)))));
      if (prefs.eraser !== 'object') {
        parts.push(section('Size', el('div', { class: 'choices-row' }, ERASERS.map(([value, label, width]) =>
          choice(prefs.eraserSize === value, pick('eraserSize', value), el('i', { class: 'eraser-dot', style: `width:${width * 0.7}px;height:${width * 0.7}px` }))))));
      }
      return parts;
    }
    if (tool === 'shape') {
      parts.push(section('Shape', el('div', { class: 'choices-row' }, SHAPES.map(([value, label, body]) => {
        const button = choice(prefs.shape === value, pick('shape', value),
          svgOf(`<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`));
        button.setAttribute('aria-label', label);
        return button;
      }))));
    }
    parts.push(
      section('Color', el('div', { class: 'swatches' }, swatches(colorKey, tool === 'hl' ? HL_COLORS : PEN_COLORS, () => { popOpen = false; }))),
      section('Thickness', tool === 'pen' ? thickness('penSize', { real: (v) => v * 0.95 }) : tool === 'hl' ? thickness('hlSize', { max: 5, real: (v) => v * 6 }) : thickness('size')));
    if (tool === 'pen') {
      parts.push(section('Tip sensitivity', el('div', { class: 'choices-row' }, [[false, 'Persistent'], [true, 'Variable']].map(([value, label]) =>
        choice(prefs.pressure === value, pick('pressure', value), nib(value, prefs.color), el('span', {}, label))))));
    }
    if (tool === 'hl') {
      parts.push(section('Opacity', el('div', { class: 'choices-row' }, [[0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']].map(([value, label]) =>
        choice(prefs.hlOpacity === value, pick('hlOpacity', value), label)))));
    }
    return parts;
  }

  const slider = (label, key, min, max, step) => el('label', {}, label, el('input', {
    type: 'range', min: String(min), max: String(max), step: String(step), value: String(prefs[key]), 'aria-label': label,
    oninput: (e) => { prefs[key] = Number(e.target.value); savePrefs(); }
  }));

  const segments = (key, choices) => choices.map(([value, label]) => el('button', {
    class: prefs[key] === value ? 'on' : '',
    onclick: () => { prefs[key] = value; savePrefs(); renderOptions(); }
  }, label));

  function setFocus(next) {
    if (focused === next) return;
    focused = next;
    const from = stage.getBoundingClientRect();
    stage.closest('.editor').classList.toggle('focus', focused);
    const to = stage.getBoundingClientRect();
    closeJump();
    view.x += from.left - to.left;
    view.y += from.top - to.top;
    size = { w: stage.clientWidth, h: stage.clientHeight };
    onResize();
  }

  const colorable = (list) => list.filter((i) => i.type !== 'image' && i.type !== 'tape' && i.type !== 'audio');

  const CROP_MIN = 0.06;
  const cropBox = () => {
    const { full, rect } = cropping;
    return { x: full.x + rect.x * full.w, y: full.y + rect.y * full.h, w: rect.w * full.w, h: rect.h * full.h };
  };
  const cropGrips = (b) => [
    ['tl', b.x, b.y], ['t', b.x + b.w / 2, b.y], ['tr', b.x + b.w, b.y],
    ['l', b.x, b.y + b.h / 2], ['r', b.x + b.w, b.y + b.h / 2],
    ['bl', b.x, b.y + b.h], ['b', b.x + b.w / 2, b.y + b.h], ['br', b.x + b.w, b.y + b.h]
  ].map(([name, x, y]) => ({ name, x, y }));

  async function cropPhoto(held) {
    const item = store.get(held.id);
    if (!item) return;
    const entry = loadImage(item.blob);
    await (entry.img ?? entry.promise);
    const c = item.crop ?? [0, 0, 1, 1];
    const flip = Boolean(item.flip);
    const here = { x: flip ? 1 - (c[0] + c[2]) : c[0], y: c[1], w: c[2], h: c[3] };
    const fw = item.w / here.w;
    const fh = item.h / here.h;
    cropping = { id: item.id, page: selectionPage, flip, full: { x: item.x - here.x * fw, y: item.y - here.y * fh, w: fw, h: fh }, rect: { ...here }, dirty: false };
    flipOpen = false;
    renderOptions();
    draw();
  }

  function finishCrop(apply) {
    const state = cropping;
    cropping = null;
    const item = state && store.get(state.id);
    if (apply && item && state.dirty) {
      const b = { x: state.full.x + state.rect.x * state.full.w, y: state.full.y + state.rect.y * state.full.h, w: state.rect.w * state.full.w, h: state.rect.h * state.full.h };
      const d = state.rect;
      commit([{
        ...item,
        x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h),
        crop: [state.flip ? 1 - (d.x + d.w) : d.x, d.y, d.w, d.h]
      }]);
    }
    renderOptions();
    draw();
  }

  function drawCropMode(ctx) {
    const item = store.get(cropping.id);
    const entry = item && loadImage(item.blob);
    if (!entry?.img) return;
    const { full } = cropping;
    ctx.save();
    if (cropping.flip) {
      ctx.translate(full.x * 2 + full.w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(entry.img, full.x, full.y, full.w, full.h);
    ctx.restore();
    const b = cropBox();
    ctx.fillStyle = 'rgba(55, 65, 81, .55)';
    ctx.beginPath();
    ctx.rect(full.x, full.y, full.w, full.h);
    ctx.rect(b.x, b.y, b.w, b.h);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5 / view.s;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#111';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 / view.s;
    for (const g of cropGrips(b)) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, 6.5 / view.s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function grabCrop(e) {
    const slot = slotOf(cropping.page);
    if (!slot) return false;
    const [x, y] = toPage(e, slot);
    const b = cropBox();
    const reach = 18 / view.s;
    const near = cropGrips(b).map((g) => ({ g, d: dist(x, y, g.x, g.y) })).filter(({ d }) => d < reach).sort((p, q) => p.d - q.d)[0]?.g;
    const inside = x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    if (!near && !inside) return false;
    gesture = { type: 'crop', part: near?.name ?? 'move', id: e.pointerId, slot, from: [x, y], start: { ...cropping.rect } };
    renderSelection();
    return true;
  }

  function moveCrop(point) {
    const { full, rect } = cropping;
    const { start, part, from } = gesture;
    const dx = (point[0] - from[0]) / full.w;
    const dy = (point[1] - from[1]) / full.h;
    let { x, y, w, h } = start;
    if (part === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      if (part.includes('l')) { const nx = Math.max(0, Math.min(start.x + start.w - CROP_MIN, start.x + dx)); w = start.x + start.w - nx; x = nx; }
      if (part.includes('r')) w = Math.max(CROP_MIN, Math.min(1 - start.x, start.w + dx));
      if (part.includes('t')) { const ny = Math.max(0, Math.min(start.y + start.h - CROP_MIN, start.y + dy)); h = start.y + start.h - ny; y = ny; }
      if (part.includes('b')) h = Math.max(CROP_MIN, Math.min(1 - start.y, start.h + dy));
    }
    Object.assign(rect, { x, y, w, h });
    cropping.dirty = true;
    draw();
  }

  async function savePhoto(held) {
    const item = store.get(held.id);
    if (!item) return;
    const entry = loadImage(item.blob);
    const img = entry.img ?? await entry.promise;
    const [cx, cy, cw, ch] = item.crop ?? [0, 0, 1, 1];
    const w = Math.max(1, Math.round(cw * img.naturalWidth));
    const h = Math.max(1, Math.round(ch * img.naturalHeight));
    const canvas = el('canvas', { width: w, height: h });
    const ctx = canvas.getContext('2d');
    if (item.flip) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, cx * img.naturalWidth, cy * img.naturalHeight, w, h, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    canvas.width = 0;
    if (!blob) { toast('Could not save the image'); return; }
    const file = new File([blob], 'G-Note image.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    download(blob, 'G-Note image.png');
  }

  function renderSelection() {
    const list = !prefs.tool && !placing && selection.size ? selected() : [];
    if (!list.length) { propsOpen = false; flipOpen = false; cropping = null; }
    if (cropping && !store.get(cropping.id)) cropping = null;
    selBar.dataset.on = list.length ? '1' : '';
    selPop.dataset.on = '';
    if (!list.length) {
      selBar.hidden = true;
      selPop.hidden = true;
      return;
    }
    const marksOnly = list.every((i) => i.type === 'mark');
    const highlights = list.every((i) => i.type === 'mark' && i.style === 'hl');
    const stylable = colorable(list).length > 0 && (highlights || !list.some((i) => i.type === 'mark' || i.type === 'audio'));
    const [photo] = list;
    const parts = [];
    const single = list.length === 1 && photo.type === 'image';
    selBar.classList.toggle('stack', Boolean(single && flipOpen && !cropping));
    if (cropping) {
      parts.push(
        el('button', { onclick: () => finishCrop(false) }, 'Cancel'),
        el('button', { class: 'strong', onclick: () => finishCrop(true) }, 'Done'));
    } else if (single && flipOpen) {
      const fresh = () => store.get(photo.id);
      parts.push(
        el('button', { onclick: () => savePhoto(photo) }, icon('download'), 'Save Image'),
        el('button', { onclick: copySelection }, icon('copy'), 'Copy'),
        el('button', { class: 'danger', onclick: deleteSelection }, icon('trash'), 'Delete'),
        el('button', { onclick: () => cropPhoto(photo) }, icon('crop'), 'Crop'),
        el('button', { onclick: () => { const now = fresh(); if (now) commit([{ ...now, flip: !now.flip }]); draw(); } }, icon('flip'), 'Flip'),
        el('button', { class: 'more', 'aria-label': 'Show less', onclick: () => { flipOpen = false; renderSelection(); } }, '\u2039'));
    } else if (single) {
      parts.push(
        el('button', { onclick: copySelection }, 'Copy'),
        el('button', { class: 'danger', onclick: deleteSelection }, 'Delete'),
        el('button', { onclick: () => cropPhoto(photo) }, 'Crop'),
        el('button', { class: 'more', 'aria-label': 'Show more', onclick: () => { flipOpen = true; renderSelection(); } }, '\u203A'));
    } else {
      if (stylable) parts.push(el('button', { class: propsOpen ? 'on' : '', 'aria-label': 'Properties', title: 'Properties', onclick: () => { propsOpen = !propsOpen; renderSelection(); } }, icon('properties')));
      const moment = recordedMoment();
      if (moment) parts.push(el('button', { onclick: () => playFrom(moment) }, 'Play Recording'));
      if (!marksOnly) parts.push(el('button', { onclick: copySelection }, 'Copy'), el('button', { onclick: duplicateSelection }, 'Duplicate'));
      parts.push(el('button', { class: 'danger', onclick: deleteSelection }, 'Delete'));
    }
    selBar.replaceChildren(...parts);
    selBar.hidden = false;
    if (cropping) propsOpen = false;
    if (propsOpen && stylable) {
      const sized = list.filter((i) => i.type === 'stroke' || i.type === 'shape');
      const highlighter = sized.length > 0 && sized.every((i) => i.type === 'stroke' && i.tool === 'hl');
      const rows = [el('div', { class: 'row' }, highlights ? swatches('markColor', MARKER_COLORS) : swatches('color', highlighter ? HL_COLORS : PEN_COLORS))];
      if (sized.length) {
        const min = highlighter ? 3 : 0.5;
        const max = highlighter ? 60 : 10;
        const step = highlighter ? 1 : 0.5;
        const apply = (value) => sized.map((i) => store.get(i.id)).filter(Boolean).map((i) => ({ ...i, size: value }));
        rows.push(el('label', { class: 'row' }, 'Thickness', el('input', {
          type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': 'Thickness',
          value: String(Math.max(min, Math.min(max, sized[0].size))),
          oninput: (e) => {
            preview = new Map(apply(Number(e.target.value)).map((i) => [i.id, [i]]));
            draw();
          },
          onchange: (e) => {
            preview = null;
            commit(apply(Number(e.target.value)));
            draw();
          }
        })));
      }
      selPop.replaceChildren(...rows);
      selPop.hidden = false;
    } else selPop.hidden = true;
    placeSelection();
  }

  function placeSelection() {
    const slot = selBar.dataset.on && selection.size && slotOf(selectionPage);
    const hide = !slot || gesture?.type === 'move' || gesture?.type === 'scale' || gesture?.type === 'crop' || Boolean(cropping && !cropping.dirty);
    selBar.hidden = hide || !selBar.childElementCount;
    selPop.hidden = hide || !propsOpen || !selPop.childElementCount;
    placeSeek();
    if (!slot || selBar.hidden) return;
    const list = selected().flatMap((i) => preview?.get(i.id) ?? [i]);
    if (!list.length) return;
    const b = cropping ? cropBox() : bounds(list);
    const top = view.y + (slot.y + b.y) * view.s;
    const bottom = view.y + (slot.y + b.y + b.h) * view.s;
    const middle = view.x + (slot.x + b.x + b.w / 2) * view.s;
    const half = selBar.offsetWidth / 2;
    const height = selBar.offsetHeight;
    const above = top - height - 18;
    const useAbove = above >= 8;
    const y = Math.max(8, Math.min(stage.clientHeight - height - 8, useAbove ? above : bottom + 18));
    selBar.style.left = `${Math.max(8 + half, Math.min(stage.clientWidth - half - 8, middle))}px`;
    selBar.style.top = `${y}px`;
    if (!selPop.hidden) {
      const w = selPop.offsetWidth;
      const h = selPop.offsetHeight;
      const py = useAbove ? y - h - 8 : y + height + 8;
      selPop.style.left = `${Math.max(8, Math.min(stage.clientWidth - w - 8, middle - w / 2))}px`;
      selPop.style.top = `${Math.max(8, Math.min(stage.clientHeight - h - 8, py))}px`;
    }
  }

  function renderOptions() {
    const { tool } = prefs;
    if (tool === 'pen' || tool === 'hl') lastInk = tool;
    if (tool) setFocus(false);
    if (compact) {
      if (tool === 'pen' || tool === 'hl') pen = tool;
      if (penButton.dataset.tool !== pen) {
        penButton.dataset.tool = pen;
        penButton.setAttribute('aria-label', pen === 'hl' ? 'Highlighter' : 'Pen');
        penButton.title = pen === 'hl' ? 'Highlighter' : 'Pen';
        penButton.replaceChildren(tinted(pen));
      }
    }
    for (const button of toolbar.querySelectorAll('[data-tool]')) {
      const on = button.dataset.tool === tool;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
      const key = TINTED[button.dataset.tool];
      if (key) button.firstChild.style.setProperty('--c', key === 'tape' ? tapes.tapePaint() : prefs[key]);
    }
    for (const button of editor.querySelectorAll('[data-place]')) {
      const on = button.dataset.place === placing;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    insertButton?.classList.toggle('on', Boolean(placing));
    hint.hidden = !placing;
    hint.textContent = `Tap where you want to insert ${placing === 'link' ? 'link' : 'note'}`;
    const dotted = tool === 'pen' || tool === 'hl' || tool === 'eraser' || tool === 'tape' || tool === 'shape' || tool === 'text';
    const colorKey = tool === 'hl' ? 'hlColor' : tool === 'text' ? 'textColor' : 'color';
    if (dotted) {
      toolbar.querySelector(`[data-tool="${tool}"]`).after(dot);
      dot.style.setProperty('--dot', tool === 'eraser' ? '#9ca3af' : tool === 'tape' ? tapes.tapePaint() : prefs[colorKey]);
    } else dot.remove();
    pop.hidden = !(dotted && popOpen);
    pop.classList.add('fancy');
    if (pop.hidden) tapes.endDeleting();
    if (!pop.hidden) {
      pop.replaceChildren(...toolPanel(tool, colorKey));
      if (popPicked) {
        const picked = popPicked;
        popPicked = false;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const group = pop.querySelectorAll('.swatches, .choices-row')[picked.group];
          const node = group?.children[picked.index];
          if (node) node.animate([{ transform: 'scale(.84)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .9, .25, 1)' });
        }
      }
      const area = stage.getBoundingClientRect();
      const anchor = dot.getBoundingClientRect();
      pop.style.setProperty('--sh', `${area.height}px`);
      if (dock !== 'top' || compact) {
        if (pop.parentNode !== stage) stage.append(pop);
      } else if (pop.parentNode !== editor) editor.append(pop);
      if (dock !== 'top') {
        const bar = toolBarEl.getBoundingClientRect();
        const centerY = anchor.top + anchor.height / 2 - area.top;
        const top = Math.max(8, Math.min(area.height - pop.offsetHeight - 8, centerY - 48));
        pop.style.top = `${top}px`;
        pop.style.left = `${dock === 'left' ? bar.right - area.left + 12 : bar.left - area.left - pop.offsetWidth - 12}px`;
        pop.style.setProperty('--ay', `${centerY - top}px`);
        pop.dataset.side = dock;
      } else {
        const host = compact ? area : editor.getBoundingClientRect();
        const center = anchor.left + anchor.width / 2 - host.left;
        const left = Math.max(8, Math.min(host.width - pop.offsetWidth - 8, center - pop.offsetWidth / 2));
        pop.style.top = compact ? '' : `${Math.round(anchor.bottom - host.top + 10)}px`;
        pop.style.left = `${left}px`;
        pop.style.setProperty('--ax', `${center - left}px`);
        delete pop.dataset.side;
      }
    }
    const parts = [];
    const choosing = !tool && selection.size;
    if (replaying && playback) parts.push(el('button', { onclick: () => { replaying = false; player.audio.pause(); renderOptions(); } }, 'Pause Recording'));
    options.replaceChildren(...parts.flat());
    options.hidden = !options.childElementCount || Boolean(placing);
    renderSelection();
  }

  function select(list, pageId) {
    prefs.tool = null;
    savePrefs();
    selectionPage = pageId;
    selection = new Set(list.map((i) => i.id));
    renderOptions();
    draw();
  }

  function place(list, offset, pageId, offsetY = offset) {
    const group = uid();
    const copies = list.map((i) => ({
      ...transform(i, (x) => x + offset, (y) => y + offsetY, 1),
      ...identity(newItem({}, pageId)),
      ...(grouped(i) && { group })
    }));
    commit(copies);
    select(copies, pageId);
  }
  const identity = ({ id, doc, page: p, z, t }) => ({ id, doc, page: p, z, t });
  function copySelection() {
    clipboard = structuredClone(selected());
    navigator.clipboard?.writeText(CLIP_MARK).catch(() => {});
    toast('Copied');
    renderOptions();
  }
  const paste = () => clipboard.length && place(clipboard, 24, page.id);
  const duplicateSelection = () => selection.size && place(selected(), 18, selectionPage);
  function deleteSelection() {
    if (!selection.size) return;
    if (selected().some((i) => i.type === 'audio' && player.current && chain(i.rec).includes(player.current.id))) player.stop();
    commit([...selection].map(tombstone));
    selection.clear();
    renderOptions();
  }

  const solo = (i) => FIXED.includes(i.type);
  const grouped = (i) => !solo(i) && i.type !== 'tape';

  function tapSelect(point) {
    if (cropping) {
      finishCrop(false);
      return;
    }
    const slot = slotAt(point);
    const had = selection.size || words;
    words = null;
    selection.clear();
    if (slot) {
      const x = point[0] - slot.x;
      const y = point[1] - slot.y;
      const list = [...items(slot.page.id)].reverse();
      const audio = list.some((i) => i.type === 'audio' && hits(i, x, y, 4 / view.s));
      const top = !audio && list.find((i) => (i.type === 'tape' ? hits(i, x, y, 0) : !solo(i) && hits(i, x, y, 9 / view.s)));
      if (top?.type === 'tape') {
        if (!revealed.delete(top.id)) revealed.add(top.id);
        renderOptions();
        draw();
        return;
      }
      const hit = list.find((i) => i.type === 'audio' && hits(i, x, y, 4 / view.s))
        ?? list.find((i) => grouped(i) && hits(i, x, y, 9 / view.s))
        ?? list.find((i) => i.type === 'image' && hits(i, x, y, 0))
        ?? list.find((i) => i.type === 'mark' && hits(i, x, y, 3 / view.s));
      tapped = hit?.id;
      if (hit) {
        let group = [hit];
        if (grouped(hit) && hit.group) group = list.filter((i) => i.group === hit.group);
        else if (grouped(hit)) {
          const id = uid();
          group = cluster(list.filter((i) => grouped(i) && !i.group), hit, GROUP_GAP);
          store.put(group.map((i) => ({ ...i, group: id })));
        }
        selectionPage = slot.page.id;
        selection = new Set(group.map((i) => i.id));
      }
    }
    if (!had && !selection.size) setFocus(!focused);
    renderOptions();
    draw();
  }

  function startErase(point, e) {
    gesture = { type: 'erase', id: e.pointerId, at: point, radius: (prefs.eraser === 'object' ? 3 : prefs.eraserSize) / view.s };
    preview = new Map();
    erase(point);
  }

  function erase(point) {
    const { radius } = gesture;
    gesture.at = point;
    const slot = slotAt(point);
    const x = slot ? point[0] - slot.x : 0;
    const y = slot ? point[1] - slot.y : 0;
    for (const item of slot ? items(slot.page.id) : []) {
      const parts = preview.get(item.id) ?? [item];
      let changed = false;
      const next = parts.flatMap((part) => {
        if ((solo(part) && part.type !== 'mark') || part.type === 'text' || !hits(part, x, y, radius)) return [part];
        changed = true;
        if (prefs.eraser === 'object' || part.type === 'shape' || part.type === 'tape' || part.type === 'mark') return [];
        const segments = [[]];
        for (const p of densify(part.pts, Math.max(1, radius / 3))) {
          if (dist(p[0], p[1], x, y) <= radius + part.size / 2) segments.push([]);
          else segments.at(-1).push(p.map(round));
        }
        return segments.filter((s) => s.length > 1).map((pts) => ({ ...part, pts }));
      });
      if (changed) preview.set(item.id, next);
    }
    draw();
  }

  function finishErase() {
    const changes = [];
    for (const [id, parts] of preview) {
      if (!store.get(id)) continue;
      changes.push(tombstone(id));
      for (const part of parts) changes.push({ ...part, id: uid() });
    }
    preview = null;
    if (changes.length) commit(changes);
  }

  const freeResize = (list) => list.length > 0 && list.every((i) => i.type === 'stroke' || i.type === 'shape');

  function gripsOf(b) {
    const xs = [b.x, b.x + b.w / 2, b.x + b.w];
    const ys = [b.y, b.y + b.h / 2, b.y + b.h];
    const tiny = Math.min(b.w, b.h) * view.s < 44;
    const out = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 1 && c === 1) continue;
        if (tiny && (r === 1 || c === 1)) continue;
        out.push({ x: xs[c], y: ys[r], ax: xs[2 - c], ay: ys[2 - r], edge: r === 1 ? 'x' : c === 1 ? 'y' : null });
      }
    }
    return out;
  }

  function grabSelection(e) {
    if (cropping) return grabCrop(e);
    const slot = selection.size && slotOf(selectionPage);
    if (!slot || !selected().length || selected().every((i) => i.type === 'mark')) return false;
    const [x, y] = toPage(e, slot);
    const b = bounds(selected());
    const reach = Math.min(18 / view.s, Math.max(4 / view.s, Math.min(b.w, b.h) * 0.3));
    const grip = soundSelected() ? Math.min(18 / view.s, b.w * 0.4) : reach;
    const handle = gripsOf(b).map((g) => ({ g, d: dist(x, y, g.x, g.y) })).filter(({ d }) => d < grip).sort((p, q) => p.d - q.d)[0]?.g;
    const type = handle ? 'scale'
      : x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h ? 'move' : null;
    if (!type) return false;
    gesture = { type, handle, id: e.pointerId, slot, from: [x, y], box: b, items: selected(), time: e.timeStamp, start: local(e), moved: false };
    return true;
  }

  function moveSelection(point) {
    const { box, from } = gesture;
    let apply;
    if (gesture.type === 'move') {
      const dx = point[0] - from[0];
      const dy = point[1] - from[1];
      apply = (i) => transform(i, (x) => round(x + dx), (y) => round(y + dy), 1);
    } else {
      const h = gesture.handle;
      const free = freeResize(gesture.items);
      const along = (v, a, o) => (Math.abs(o - a) < 0.001 ? 1 : Math.max(0.1, (v - a) / (o - a)));
      let sx = along(point[0], h.ax, h.x);
      let sy = along(point[1], h.ay, h.y);
      if (!free) {
        const k = h.edge === 'x' ? sx : h.edge === 'y' ? sy : Math.max(0.1, dist(point[0], point[1], h.ax, h.ay) / Math.max(1, dist(h.x, h.y, h.ax, h.ay)));
        sx = k;
        sy = k;
      } else {
        if (h.edge === 'x') sy = 1;
        if (h.edge === 'y') sx = 1;
      }
      const [only] = gesture.items;
      if (gesture.items.length === 1 && only.type === 'audio') {
        sx = Math.max(AUDIO.min / only.w, Math.min(AUDIO.max / only.w, sx));
        sy = sx;
      }
      const k = Math.sqrt(sx * sy);
      apply = (i) => transform(i, (x) => round(h.ax + (x - h.ax) * sx), (y) => round(h.ay + (y - h.ay) * sy), k);
    }
    preview = new Map(gesture.items.map((i) => [i.id, [apply(i)]]));
    draw();
  }

  function closeBlank() {
    blank = null;
    blankBar.hidden = true;
  }

  function openBlank(e) {
    const point = toWorld(e);
    const slot = slotAt(point);
    if (!slot) return;
    blank = { slot, at: [round(point[0] - slot.x), round(point[1] - slot.y)], screen: local(e), more: false };
    renderBlank();
  }

  function renderBlank() {
    if (!blank) return;
    const { slot, at, more } = blank;
    const stacked = more && !compact;
    const paste = el('button', { onclick: () => { closeBlank(); pasteAt(slot, at); } }, stacked ? icon('copy') : null, 'Paste');
    const note = el('button', { onclick: () => { closeBlank(); addMemoAt(slot, at); } }, stacked ? icon('memo') : null, 'Note');
    const text = el('button', { onclick: () => { closeBlank(); startText(slot, at); } }, stacked ? icon('text') : null, 'Text');
    const image = el('button', { onclick: () => { closeBlank(); addPhotoAt(slot, at); } }, stacked ? icon('photo') : null, 'Image');
    const parts = compact
      ? [paste, text, image]
      : more
        ? [
          paste, note, text, image,
          el('button', { onclick: () => { closeBlank(); addSoundAt(slot, at); } }, icon('record'), 'Sound'),
          el('button', { class: 'more', 'aria-label': 'Show less', onclick: () => { blank.more = false; renderBlank(); } }, '\u2039')]
        : [
          paste, note, text,
          el('button', { class: 'more', 'aria-label': 'Show more', onclick: () => { blank.more = true; renderBlank(); } }, '\u203A')];
    blankBar.classList.toggle('stack', stacked);
    blankBar.replaceChildren(...parts.filter(Boolean));
    blankBar.hidden = false;
    const half = blankBar.offsetWidth / 2;
    const height = blankBar.offsetHeight;
    const above = blank.screen.y - height - 22;
    blankBar.style.left = `${Math.max(8 + half, Math.min(stage.clientWidth - half - 8, blank.screen.x))}px`;
    blankBar.style.top = `${Math.max(8, Math.min(stage.clientHeight - height - 8, above >= 8 ? above : blank.screen.y + 22))}px`;
  }

  const CLIP_MARK = 'G-Note';

  async function pasteAt(slot, at) {
    let found = null;
    try {
      for (const entry of await navigator.clipboard.read()) {
        const kind = entry.types.find((t) => t.startsWith('image/'));
        if (kind) { found = { file: new File([await entry.getType(kind)], 'pasted', { type: kind }) }; break; }
        if (entry.types.includes('text/plain')) {
          const value = (await (await entry.getType('text/plain')).text()).trim();
          if (value && value !== CLIP_MARK) found = { value };
        }
      }
    } catch {}
    if (found?.file) { insertImages([found.file], { slot, at }); return; }
    if (found?.value && !clipboard.length) {
      const size = prefs.textSize;
      const w = fitText(found.value, size, isBoard ? 260 : Math.max(80, Math.min(260, slot.page.w - at[0] - 8)));
      commit([newItem({ type: 'text', x: round(at[0]), y: round(at[1]), w, h: textHeight(found.value, w, size), text: found.value, size, ...textStyle() }, slot.page.id)]);
      draw();
      return;
    }
    if (!clipboard.length) { toast('Nothing to paste'); return; }
    const b = bounds(clipboard);
    place(clipboard, at[0] - b.x, slot.page.id, at[1] - b.y);
  }

  function addMemoAt(slot, at) {
    const fit = (v, max) => round(isBoard ? v - MEMO / 2 : Math.max(0, Math.min(max - MEMO, v - MEMO / 2)));
    const item = newItem({ type: 'memo', w: MEMO, h: MEMO, x: fit(at[0], slot.page.w), y: fit(at[1], slot.page.h), text: '' }, slot.page.id);
    commit([item]);
    renderOptions();
    draw();
    openNote(item);
  }

  async function addPhotoAt(slot, at) {
    const files = await pickFile('image/*', true);
    if (files?.length) insertImages(files, { slot, at });
  }

  async function addSoundAt(slot, at) {
    if (!recorder) await toggleRecording();
    if (!recorder) return;
    placeSound({ id: recorder.id }, { slot, at });
  }

  const textStyle = () => ({
    color: prefs.textColor,
    ...(prefs.textBorder && { border: prefs.textBorder, bw: prefs.textBorderSize, bs: prefs.textBorderStyle }),
    ...(prefs.textBg && { bg: prefs.textBg })
  });

  function startText(slot, point) {
    const [x, y] = point;
    const existing = [...items(slot.page.id)].reverse().find((i) => i.type === 'text' && hits(i, x, y, 4));
    const item = existing ?? newItem({
      type: 'text', x: round(x), y: round(y), w: isBoard ? 260 : Math.max(80, Math.min(260, slot.page.w - x - 8)),
      h: 0, text: '', size: prefs.textSize, ...textStyle()
    }, slot.page.id);
    const area = el('textarea', { class: 'text-input', rows: 1 });
    area.value = item.text;
    const widest = isBoard ? 260 : Math.max(80, Math.min(260, slot.page.w - item.x - 8));
    const fitWidth = () => fitText(area.value, item.size, Math.max(widest, item.w));
    const resize = () => {
      const w = fitWidth();
      area.style.width = `${w * view.s}px`;
      area.style.height = `${Math.max(textHeight(area.value, w, item.size), item.size * 1.35) * view.s}px`;
    };
    Object.assign(area.style, {
      left: `${view.x + (slot.x + item.x) * view.s}px`,
      top: `${view.y + (slot.y + item.y) * view.s}px`,
      font: `${item.size * view.s}px/1.35 ${FONT}`,
      color: item.color
    });
    resize();
    area.addEventListener('input', resize);
    area.addEventListener('blur', finishText);
    area.addEventListener('keydown', (e) => { if (e.key === 'Escape') finishText(); });
    stage.append(area);
    textEditor = { id: item.id, item, area, slot };
    area.focus();
    draw();
  }

  function finishText() {
    if (!textEditor) return;
    const { item, area, slot } = textEditor;
    textEditor = null;
    const text = area.value.trimEnd();
    area.remove();
    const w = fitText(text, item.size, Math.max(item.w, isBoard ? 260 : Math.max(80, Math.min(260, slot.page.w - item.x - 8))));
    if (text && text !== item.text) commit([{ ...item, text, w, h: textHeight(text, w, item.size) }]);
    else if (!text && store.get(item.id)) commit([tombstone(item.id)]);
    draw();
  }

  function startTool(e, tool) {
    const point = toWorld(e);
    if (tool === 'eraser') {
      startErase(point, e);
      return true;
    }
    const slot = slotAt(point);
    if (!slot) return false;
    const [x, y] = [point[0] - slot.x, point[1] - slot.y].map(round);
    if (tool === 'text') gesture = { type: 'tap', id: e.pointerId, slot, point: [x, y] };
    else if (tool === 'lasso') gesture = { type: 'lasso', id: e.pointerId, slot, pts: [[x, y]] };
    else if (tool === 'tape') {
      gesture = { type: 'shape', id: e.pointerId, slot, item: newItem({ type: 'tape', ...tapes.tapeSkin(), size: prefs.tapeSize, x1: x, y1: y, x2: x, y2: y }, slot.page.id) };
    } else if (tool === 'shape') {
      gesture = { type: 'shape', id: e.pointerId, slot, item: newItem({ type: 'shape', shape: prefs.shape, color: prefs.color, size: prefs.size, x1: x, y1: y, x2: x, y2: y }, slot.page.id) };
    } else {
      const hl = tool === 'hl';
      gesture = {
        type: 'draw', id: e.pointerId, slot, seen: [e.timeStamp, e.clientX, e.clientY],
        item: newItem({
          type: 'stroke', tool: hl ? 'hl' : 'pen', color: hl ? prefs.hlColor : prefs.color,
          size: hl ? prefs.hlSize * 6 : prefs.penSize, pts: [sample(e, slot)],
          ...(hl ? { alpha: prefs.hlOpacity } : !prefs.pressure && { flat: true })
        }, slot.page.id)
      };
    }
    draw();
    return true;
  }

  function armHold(e) {
    if (gesture.item.tool !== 'pen' || !snapEnabled()) return;
    const [x, y] = gesture.holdAt ?? [];
    if (x !== undefined && dist(x, y, e.clientX, e.clientY) < 4) return;
    gesture.holdAt = [e.clientX, e.clientY];
    clearTimeout(holdTimer);
    const current = gesture;
    holdTimer = setTimeout(() => {
      if (gesture !== current || gesture.type !== 'draw') return;
      const found = recognize(gesture.item.pts, view.s);
      if (!found) return;
      const original = gesture.item;
      gesture.original = original;
      gesture.anchor = { at: original.pts.at(-1).slice(0, 2), x2: found.x2, y2: found.y2 };
      gesture.type = 'shape';
      gesture.item = { ...newItem({ type: 'shape', color: original.color, size: original.size, ...found }, gesture.slot.page.id), id: original.id, z: original.z, t: original.t };
      paintLive();
    }, HOLD);
  }

  function sample(e, slot) {
    const [x, y] = toPage(e, slot);
    return [round(x), round(y), e.pointerType === 'pen' ? round(e.pressure) : 0.5];
  }

  function isNew({ timeStamp, clientX, clientY }) {
    const [time, x, y] = gesture.seen;
    if (timeStamp < time || (timeStamp === time && clientX === x && clientY === y)) return false;
    gesture.seen = [timeStamp, clientX, clientY];
    return true;
  }

  function addPoint(point) {
    const { pts } = gesture.item;
    const last = pts.at(-1);
    if (dist(last[0], last[1], point[0], point[1]) * view.s < 0.7) return;
    point[2] = last[2] && point[2] ? round(last[2] * 0.65 + point[2] * 0.35) : point[2] || last[2];
    pts.push(point);
  }

  const touchList = () => [...pointers.values()].filter((p) => p.type === 'touch');
  const pinchState = () => {
    const [a, b] = touchList();
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: dist(a.x, a.y, b.x, b.y) || 1 };
  };

  function swapEraser() {
    if (locked || textEditor) return;
    const { tool } = prefs;
    let next;
    if (tool === 'pen' || tool === 'hl') next = 'eraser';
    else if (tool === 'eraser') next = lastInk;
    else return;
    prefs.tool = next;
    savePrefs();
    popOpen = false;
    renderOptions();
    draw();
    for (const old of document.querySelectorAll('.toast')) old.remove();
    toast(next === 'eraser' ? 'Eraser' : next === 'hl' ? 'Highlighter' : 'Pen', 900);
  }

  function stopMomentum() {
    const running = momentum !== 0;
    cancelAnimationFrame(momentum);
    momentum = 0;
    return running;
  }

  function fling(vx, vy) {
    let before = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.max(1, Math.min(40, now - before));
      before = now;
      const x = view.x;
      const y = view.y;
      scrollBy(vx * dt, vy * dt);
      vx *= 0.9966 ** dt;
      vy *= 0.9966 ** dt;
      momentum = Math.hypot(vx, vy) > 0.03 && (view.x !== x || view.y !== y) ? requestAnimationFrame(tick) : 0;
    };
    momentum = requestAnimationFrame(tick);
  }

  function startPan(e, tappable) {
    const at = local(e);
    gesture = { type: 'pan', id: e.pointerId, x: at.x, y: at.y, from: at, time: e.timeStamp, seen: [e.timeStamp, e.clientX, e.clientY], tappable, moved: false, trail: [[e.timeStamp, at.x, at.y]] };
  }

  function cancelGesture() {
    clearTimeout(pressTimer);
    clearTimeout(holdTimer);
    gesture = null;
    preview = null;
    draw();
  }

  for (const type of ['touchstart', 'touchmove', 'touchend']) {
    live.addEventListener(type, (e) => e.preventDefault(), { passive: false, signal });
  }

  live.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sync.hold();
    if (!layout.length) return;
    if (blank) closeBlank();
    if (textEditor) { finishText(); return; }
    if (note) { closeNote(); return; }
    const dismissed = jumping;
    closeJump();
    const touch = e.pointerType === 'touch';
    if (touch && Date.now() < penUntil) return;
    const wasFlinging = stopMomentum();
    if (popOpen) {
      popOpen = false;
      renderOptions();
    }
    if (e.pointerType === 'pen') {
      if (gesture && (gesture.type === 'pinch' || pointers.get(gesture.id)?.type === 'touch')) cancelGesture();
      penUntil = Infinity;
    }
    pointers.set(e.pointerId, local(e));
    live.setPointerCapture(e.pointerId);
    if (touch && touchList().length === 2) {
      cancelGesture();
      const start = pinchState();
      gesture = { type: 'pinch', ...start, t0: performance.now(), d0: start.d, cx0: start.cx, cy0: start.cy, moved: false };
      return;
    }
    if (gesture) return;
    if (locked) {
      startPan(e, false);
      return;
    }
    if (e.button === 1 || spaceDown) {
      startPan(e, false);
      return;
    }
    if (e.button !== 0 && e.button !== 5 && e.pointerType !== 'pen') return;
    if (touch && pencilOnly()) {
      startPan(e, false);
      return;
    }
    const eraserButton = (e.buttons & 32) !== 0 || e.button === 5;
    const tool = eraserButton ? 'eraser' : prefs.tool;
    if (!eraserButton && placing) {
      const point = toWorld(e);
      const slot = slotAt(point);
      if (slot) gesture = { type: 'drop', id: e.pointerId, slot, point: [point[0] - slot.x, point[1] - slot.y].map(round), from: local(e) };
      else startPan(e, false);
      return;
    }
    if (clipMode && !eraserButton) {
      const point = toWorld(e);
      const slot = slotAt(point);
      clipRect = null;
      clipBar.hidden = true;
      if (!slot) { startPan(e, false); return; }
      const [x, y] = [point[0] - slot.x, point[1] - slot.y];
      gesture = { type: 'clip', id: e.pointerId, slot, from: [x, y], to: [x, y] };
      drawLive();
      return;
    }
    const badge = !eraserButton && (!tool || (touch && !prefs.finger)) && badgeAt(e);
    if (badge) {
      const g = { type: 'badge', id: e.pointerId, ...badge, from: local(e), start: toPage(e, badge.slot), time: e.timeStamp, armed: false };
      gesture = g;
      selection.clear();
      words = null;
      renderOptions();
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => { g.armed = true; drawLive(); }, 400);
      draw();
      return;
    }
    if (MARKS.some(([id]) => id === tool)) {
      clearTimeout(pressTimer);
      if (touch && !prefs.finger) {
        startPan(e, false);
        pressTimer = setTimeout(() => holdMark(e), 450);
      } else if (!startMark(e)) startPan(e, false);
      return;
    }
    if (tool) {
      if ((touch && !prefs.finger) || !startTool(e, tool)) {
        startPan(e, false);
        if (touch && !eraserButton) {
          const held = gesture;
          clearTimeout(pressTimer);
          pressTimer = setTimeout(() => { if (gesture === held && !held.moved && !signal.aborted) openBlank(e); }, 450);
        }
      }
    } else if (!grabSelection(e)) {
      startPan(e, !wasFlinging && !dismissed);
      clearTimeout(pressTimer);
      if (!wasFlinging) {
        const held = gesture;
        pressTimer = setTimeout(async () => {
          const picked = await selectWord(e);
          if (!picked && gesture === held && !held.moved && !prefs.tool && !signal.aborted) openBlank(e);
        }, 450);
      }
    }
  }, { signal });

  live.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, local(e));
    if (!gesture) return;
    sync.hold();
    if (gesture.type === 'pinch') {
      if (touchList().length < 2) return;
      const next = pinchState();
      if (!gesture.moved) {
        if (Math.abs(next.d - gesture.d0) <= 14 && dist(next.cx, next.cy, gesture.cx0, gesture.cy0) <= 16) return;
        gesture.moved = true;
        Object.assign(gesture, next);
        return;
      }
      view.x += next.cx - gesture.cx;
      view.y += next.cy - gesture.cy;
      zoomAt(next.cx, next.cy, next.d / gesture.d);
      Object.assign(gesture, next);
      return;
    }
    if (e.pointerId !== gesture.id) return;
    if (gesture.type === 'drop' || (gesture.type === 'badge' && !gesture.armed)) {
      const at = local(e);
      if (dist(at.x, at.y, gesture.from.x, gesture.from.y) <= 8) return;
      clearTimeout(pressTimer);
      startPan(e, false);
    } else if (gesture.type === 'badge') {
      const at = local(e);
      if (!preview && dist(at.x, at.y, gesture.from.x, gesture.from.y) <= 6) return;
      const [x, y] = toPage(e, gesture.slot);
      const dx = x - gesture.start[0];
      const dy = y - gesture.start[1];
      preview = new Map([[gesture.item.id, [transform(gesture.item, (v) => round(v + dx), (v) => round(v + dy), 1)]]]);
      draw();
    } else if (gesture.type === 'mark') {
      const at = local(e);
      gesture.dragged ||= dist(at.x, at.y, gesture.from.x, gesture.from.y) > 6;
      if (gesture.dragged) clearTimeout(pressTimer);
      gesture.b = toPage(e, gesture.slot);
      drawLive();
    } else if (gesture.type === 'pan') {
      if (!isNew(e)) return;
      const at = local(e);
      const dx = at.x - gesture.x;
      const dy = at.y - gesture.y;
      Object.assign(gesture, { x: at.x, y: at.y });
      gesture.moved ||= dist(at.x, at.y, gesture.from.x, gesture.from.y) > 8;
      if (gesture.moved) clearTimeout(pressTimer);
      gesture.trail.push([e.timeStamp, at.x, at.y]);
      if (gesture.trail.length > 8) gesture.trail.shift();
      if (gesture.moved || !gesture.tappable) {
        scrollBy(dx, dy);
      }
    } else if (gesture.type === 'draw') {
      const coalesced = e.getCoalescedEvents?.() ?? [];
      for (const each of coalesced.length ? coalesced : [e]) if (isNew(each)) addPoint(sample(each, gesture.slot));
      armHold(e);
      drawLive();
    } else if (gesture.type === 'crop') {
      moveCrop(toPage(e, gesture.slot));
    } else if (gesture.type === 'clip') {
      gesture.to = toPage(e, gesture.slot);
      drawLive();
    } else if (gesture.type === 'lasso') {
      const [x, y] = toPage(e, gesture.slot);
      const end = gesture.pts.at(-1);
      if (dist(end[0], end[1], x, y) > 2 / view.s) gesture.pts.push([round(x), round(y)]);
      drawLive();
    } else if (gesture.type === 'shape') {
      const [x, y] = toPage(e, gesture.slot);
      const { anchor } = gesture;
      Object.assign(gesture.item, anchor
        ? { x2: round(anchor.x2 + x - anchor.at[0]), y2: round(anchor.y2 + y - anchor.at[1]) }
        : { x2: round(x), y2: round(y) });
      if (gesture.item.type === 'tape') {
        const { x1, y1, x2, y2 } = gesture.item;
        const dx = Math.abs(x2 - x1);
        const dy = Math.abs(y2 - y1);
        if (dx > 12 && dy < dx * 0.07) gesture.item.y2 = y1;
        else if (dy > 12 && dx < dy * 0.07) gesture.item.x2 = x1;
      }
      paintLive();
    } else if (gesture.type === 'erase') erase(toWorld(e));
    else if (gesture.type === 'move' || gesture.type === 'scale') {
      const at = local(e);
      gesture.moved ||= dist(at.x, at.y, gesture.start.x, gesture.start.y) > 8;
      if (gesture.moved) moveSelection(toPage(e, gesture.slot));
    }
  }, { signal });

  function release(e, cancelled) {
    clearTimeout(pressTimer);
    clearTimeout(holdTimer);
    sync.hold();
    if (e.pointerType === 'pen') penUntil = Date.now() + 300;
    if (!pointers.delete(e.pointerId) || !gesture) return;
    if (gesture.type === 'pinch') {
      if (touchList().length < 2) {
        const moved = gesture.moved;
        const tapped = !cancelled && !moved && performance.now() - gesture.t0 < 280;
        gesture = null;
        if (tapped) swapEraser();
        else if (moved) snapToFit();
      }
      return;
    }
    if (e.pointerId !== gesture.id) return;
    if (cancelled) { cancelGesture(); return; }
    if (gesture.type === 'draw') {
      const [x, y] = toPage(e, gesture.slot);
      const end = gesture.item.pts.at(-1);
      if (dist(end[0], end[1], x, y) > 0) gesture.item.pts.push([round(x), round(y), end[2]]);
      const wiped = gesture.item.tool === 'pen' && scribbleEnabled() ? scribbleTargets(gesture.item.pts, items(gesture.slot.page.id)) : [];
      if (wiped.length) commit(wiped.map((i) => tombstone(i.id)));
      else {
        if (gesture.item.tool === 'pen') gesture.item.pts = smoothStroke(gesture.item.pts, view.s);
        commit([gesture.item]);
      }
    } else if (gesture.type === 'clip') {
      const { slot, from, to } = gesture;
      gesture = null;
      const x0 = Math.max(0, Math.min(from[0], to[0]));
      const y0 = Math.max(0, Math.min(from[1], to[1]));
      const x1 = Math.min(slot.page.w, Math.max(from[0], to[0]));
      const y1 = Math.min(slot.page.h, Math.max(from[1], to[1]));
      if (x1 - x0 > 8 && y1 - y0 > 8) {
        clipRect = { page: slot.page.id, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        clipBar.hidden = false;
        placeClip();
      }
      drawLive();
      return;
    } else if (gesture.type === 'lasso') {
      const { slot, pts } = gesture;
      gesture = null;
      const found = lassoTargets(pts, items(slot.page.id));
      if (found.length) select(found, slot.page.id);
      else draw();
      return;
    } else if (gesture.type === 'shape') {
      const { x1, y1, x2, y2 } = gesture.item;
      if (gesture.item.type === 'tape') {
        if (dist(x1, y1, x2, y2) >= 12) commit([gesture.item]);
        else tapes.toggleTape(gesture.slot.page.id, x1, y1);
      } else if (gesture.original) {
        const { original } = gesture;
        if (original.pts.length > 1) original.pts = smoothStroke(original.pts, view.s);
        commit([original]);
        if (dist(x1, y1, x2, y2) > 3) commit([gesture.item]);
      } else if (dist(x1, y1, x2, y2) > 3) commit([gesture.item]);
    } else if (gesture.type === 'erase') finishErase();
    else if (gesture.type === 'move' || gesture.type === 'scale') {
      if (preview) {
        const changes = [...preview.values()].flat().filter((i) => store.get(i.id));
        preview = null;
        commit(changes);
      } else if (!gesture.moved && e.timeStamp - gesture.time < 450 && gesture.items[0].type === 'audio') toggleSound(gesture.items[0]);
    } else if (gesture.type === 'crop') {
      gesture = null;
      renderOptions();
      draw();
      return;
    } else if (gesture.type === 'tap') startText(gesture.slot, gesture.point);
    else if (gesture.type === 'drop') drop(gesture);
    else if (gesture.type === 'mark') finishMark(gesture);
    else if (gesture.type === 'badge') {
      const { slot, item, armed } = gesture;
      if (preview) {
        const changes = [...preview.values()].flat().filter((i) => store.get(i.id));
        preview = null;
        commit(changes);
      } else if (item.type === 'memo') openMemo(slot, item);
      else if (armed) editLink(slot, item.x + item.w / 2, item.y + item.h / 2, item);
      else follow(item);
    }
    else if (gesture.type === 'pan') {
      const { tappable, moved: dragged, time, trail } = gesture;
      if (tappable && !dragged && e.timeStamp - time < 450) tapSelect(toWorld(e));
      else if (dragged && e.pointerType !== 'mouse') {
        const end = trail.at(-1);
        const start = trail.find((p) => end[0] - p[0] < 100 && p !== end) ?? trail.at(-2);
        const dt = start ? end[0] - start[0] : 0;
        if (dt > 0 && e.timeStamp - end[0] < 90) fling(((end[1] - start[1]) / dt) * 1.15, ((end[2] - start[2]) / dt) * 1.15);
      }
    }
    gesture = null;
    draw();
  }
  live.addEventListener('pointerup', (e) => release(e, false), { signal });
  live.addEventListener('pointercancel', (e) => release(e, true), { signal });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    stopMomentum();
    finishText();
    const at = local(e);
    if (e.ctrlKey || e.metaKey) {
      zoomAt(at.x, at.y, Math.exp(-e.deltaY * 0.005));
      snapSoon();
    } else if (flow() === 'horizontal' && !e.deltaX && content.h * view.s <= stage.clientHeight) scrollBy(-e.deltaY, 0);
    else scrollBy(-e.deltaX, -e.deltaY);
  }, { passive: false, signal });

  addEventListener('keydown', (e) => {
    if (locked || e.target.closest('input, textarea, select, dialog')) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.code === 'Space') spaceDown = true;
    if (e.key === 'Escape' && blank) { closeBlank(); return; }
    if (e.key === 'Escape' && cropping) { finishCrop(false); return; }
    if (mod && key === 'z') {
      e.preventDefault();
      (e.shiftKey ? redoButton : undoButton).click();
    } else if (mod && key === 'y') redoButton.click();
    else if (mod && key === 'c' && words) copyWords();
    else if (mod && key === 'c' && selection.size) copySelection();
    else if (key === 'delete' || key === 'backspace') deleteSelection();
    else if (e.key === 'ArrowDown') scrollBy(0, -80);
    else if (e.key === 'ArrowUp') scrollBy(0, 80);
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') step(-1);
  }, { signal });
  addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; }, { signal });

  addEventListener('paste', (e) => {
    if (locked || e.target.closest('input, textarea, dialog')) return;
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (files.length) insertImages(files);
    else paste();
  }, { signal });
  stage.addEventListener('dragover', (e) => e.preventDefault(), { signal });
  stage.addEventListener('drop', (e) => {
    e.preventDefault();
    insertImages([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')));
  }, { signal });

  async function insertImages(files, where, fitTo = 0) {
    const added = [];
    const target = where ? where.slot.page : page;
    const slot = slotOf(target.id);
    for (const file of files) {
      try {
        const { blob, w, h } = await shrink(file);
        const maxW = isBoard ? 360 : target.w * 0.6;
        const maxH = isBoard ? 360 : target.h * 0.6;
        const k = Math.min(1, maxW / w, maxH / h, fitTo ? fitTo / Math.max(w, h) : 1);
        const middle = (stage.clientHeight / 2 - view.y) / view.s - slot.y;
        const cx = where ? where.at[0] : isBoard ? (stage.clientWidth / 2 - view.x) / view.s : target.w / 2;
        const cy = where ? where.at[1] : isBoard ? middle : Math.max((h * k) / 2, Math.min(target.h - (h * k) / 2, middle));
        const shift = added.length * 18;
        added.push(newItem({
          type: 'image', blob: await store.addBlob(blob),
          x: round(cx - (w * k) / 2 + shift), y: round(cy - (h * k) / 2 + shift), w: round(w * k), h: round(h * k)
        }, target.id));
      } catch (error) {
        console.warn(error);
        toast('This image could not be loaded');
      }
    }
    if (!added.length) return;
    commit(added);
    select(added, target.id);
  }

  async function addImage() {
    insertImages(await pickFile('image/*', true));
  }

  function step(delta) {
    const pages = pagesOf(docId);
    const next = pages[pages.findIndex((p) => p.id === page.id) + delta];
    if (next) goTo(next.id);
  }

  function orderAfter(target) {
    const pages = pagesOf(docId);
    const next = pages[pages.findIndex((p) => p.id === target.id) + 1];
    return next ? (target.order + next.order) / 2 : target.order + 1;
  }

  async function addPage() {
    const created = newPage(docId, orderAfter(page), { w: page.w, h: page.h });
    commit([created]);
    goTo(created.id);
  }

  async function deletePage() {
    const target = page;
    const pages = pagesOf(docId);
    const at = pages.findIndex((p) => p.id === target.id);
    if (pages.length === 1) toast('The last page cannot be deleted');
    else if (await confirmDialog(`Delete page ${at + 1}?`)) {
      const next = pages[at + 1] ?? pages[at - 1];
      commit([target, ...itemsOf(target.id)].map((r) => ({ id: r.id, kind: r.kind, del: true })));
      goTo(next.id);
    }
  }

  function movePage(delta) {
    const pages = pagesOf(docId);
    const other = pages[pages.findIndex((p) => p.id === page.id) + delta];
    if (!other) return;
    const id = page.id;
    commit([{ ...page, order: other.order }, { ...other, order: page.order }]);
    goTo(id);
  }

  function copyPage() {
    pageClip = structuredClone({ page, items: itemsOf(page.id) });
    toast('Page copied');
  }

  function pastePage() {
    if (!pageClip) return;
    const id = uid();
    const here = pageClip.page.doc === docId;
    const copies = pageClip.items
      .filter((i) => here || !(i.type === 'audio' || (i.type === 'link' && i.to)))
      .map((i) => ({ ...i, id: uid(), doc: docId, page: id }));
    commit([{ ...pageClip.page, id, doc: docId, order: orderAfter(page), bookmark: false }, ...copies]);
    goTo(id);
  }

  async function addMenu(e) {
    const action = await dropdown(e.currentTarget, [
      { label: 'Blank page', value: 'blank' },
      { label: 'From PDF file', value: 'pdf' },
      { label: 'Paste page', value: 'paste', disabled: !pageClip }
    ]);
    if (signal.aborted) return;
    if (action === 'blank') addPage();
    else if (action === 'paste') pastePage();
    else if (action === 'pdf') insertPdf();
  }

  async function insertPdf() {
    const [file] = await pickFile('application/pdf');
    if (!file) return;
    try {
      const pages = pagesOf(docId);
      const next = pages[pages.findIndex((p) => p.id === page.id) + 1];
      const gap = next ? next.order - page.order : 1000;
      const added = await pdfPages(file, docId, page.order + gap / 10000, gap / 10000);
      commit(added);
      goTo(added[0].id);
    } catch (error) {
      console.warn(error);
      toast('This PDF could not be opened');
    }
  }

  function pageMenu(e) {
    let close;
    const button = (label, action, off, on) => el('button', {
      class: on ? 'on' : '',
      disabled: off,
      onclick: () => { close(); action(); }
    }, label);
    const pages = pagesOf(docId);
    const at = pages.findIndex((p) => p.id === page.id);
    const paper = [['lined', 'Lined'], ['grid', 'Grid'], ['dots', 'Dotted'], ['blank', 'Blank']];
    close = popover(e.currentTarget, 'page-menu',
      el('div', { class: 'menu-row' }, paper.map(([value, label]) =>
        button(label, () => commit([{ ...page, template: value }]), Boolean(page.bg), !page.bg && page.template === value))),
      page.bg ? el('small', {}, 'Paper styles are for blank pages only') : null,
      el('div', { class: 'menu-row' }, button('Copy', copyPage), button('Paste', pastePage, !pageClip)),
      el('div', { class: 'menu-row' }, button('Move earlier', () => movePage(-1), at <= 0), button('Move later', () => movePage(1), at >= pages.length - 1)));
  }

  function openInsert(anchor) {
    const pick = (action) => () => { close(); action(); };
    const place = (kind, label) => {
      const button = placeButton(kind, label);
      button.classList.add('tile');
      button.append(el('span', {}, label));
      button.addEventListener('click', () => close());
      return button;
    };
    const close = popover(anchor, 'insert-tray',
      tile('photo', 'Photo', pick(addImage)),
      tile('sticker', 'Stickers', pick(() => stickers.toggle(insertButton, stage))),
      place('memo', 'Memo'),
      isBoard ? null : place('link', 'Link'));
  }

  function pagesMenu(anchor) {
    const marked = Boolean(page?.bookmark);
    const row = (name, label, action) => el('button', { onclick: () => { close(); action(); } }, icon(name), label);
    const close = popover(anchor, 'settings-menu more-menu',
      row('page-add', 'Add page', () => addMenu({ currentTarget: anchor })),
      row('page-delete', 'Delete page', deletePage),
      row('page-list', 'Page list', () => togglePanel('pages')),
      row(marked ? 'bookmark-on' : 'bookmark', marked ? 'Remove bookmark' : 'Bookmark', () => { if (page) commit([{ ...page, bookmark: !marked }]); }),
      row('recent', 'Bookmarks', () => toggleRight('bookmarks')),
      row('text-size', 'View', () => displayPopup(anchor, applyDisplay)),
      el('hr', {}),
      row('properties', 'Page options', () => pageMenu({ currentTarget: anchor })));
  }

  async function runExport(action) {
    toast('Exporting');
    try {
      if (action === 'pdf') await exportDoc(docId);
      else await exportImage(page, store.get(docId).title);
    } catch (error) {
      console.warn(error);
      toast('Export failed. Try again after sync finishes');
    }
  }

  function moreMenu(anchor) {
    const row = (name, label, action) => el('button', { onclick: () => { close(); action(); } }, icon(name), label);
    const close = popover(anchor, 'settings-menu more-menu',
      row('export-pdf', 'Export as PDF', () => runExport('pdf')),
      row('export-png', 'Export page as PNG', () => runExport('png')),
      row('recordings', 'Recordings', () => togglePanel('recordings')),
      el('hr', {}),
      themeControl(), smoothingControl(), snapSwitch(), scribbleSwitch(), pencilSwitch(),
      el('hr', {}),
      el('button', { onclick: () => { close(); openHelp(anchor); } }, icon('help'), 'Help'));
  }

  const listeners = new Set();
  const onTick = (state) => {
    const was = Boolean(playback);
    playback = state && !state.paused ? state : null;
    if (replaying && was !== Boolean(playback)) renderOptions();
    markPlaying();
    draw();
  };
  const player = compact ? memo.player : createPlayer((state) => {
    onTick(state);
    for (const fn of listeners) fn(state);
  });
  const recDoc = compact ? memo.recDoc : docId;
  if (compact) {
    const off = memo.listen(onTick);
    signal.addEventListener('abort', off);
  }
  const follows = (a, b) => b.start - (a.start + a.dur * 1000) < 3000;
  if (!compact) player.audio.addEventListener('ended', () => {
    const list = recordingsOf(docId);
    const at = list.findIndex((r) => r.id === player.current?.id);
    const next = list[at + 1];
    if (next && follows(list[at], next)) player.play(next);
  }, { signal });

  function chain(recId) {
    const list = recordingsOf(recDoc);
    let at = list.findIndex((r) => r.id === recId);
    const out = [recId];
    while (at >= 0 && list[at + 1] && follows(list[at], list[at + 1])) out.push(list[++at].id);
    return out;
  }
  const isPlaying = (item) => Boolean(playback) && chain(item.rec).includes(playback.rec.id);
  const play = (rec) => player.play(rec).catch(() => toast('This recording cannot be played yet'));

  function recordedMoment() {
    const list = selected();
    const recordings = recordingsOf(recDoc);
    for (const item of [list.find((i) => i.id === tapped), ...list]) {
      if (!item || item.type === 'audio') continue;
      const rec = recordings.find((r) => item.t >= r.start && item.t <= r.start + r.dur * 1000);
      if (rec) return { rec, seconds: Math.max(0, (item.t - rec.start) / 1000 - 2) };
    }
    return null;
  }

  async function playFrom({ rec, seconds }) {
    replaying = true;
    try {
      await player.seek(rec, seconds);
      await player.play(rec);
    } catch {
      toast('This recording cannot be played yet');
    }
  }

  function toggleSound(item) {
    const rec = store.get(item.rec);
    if (!rec) {
      toast('This recording is not available');
      return;
    }
    source = item.id;
    const current = player.current && chain(item.rec).includes(player.current.id) ? player.current : null;
    if (current && !player.audio.paused) player.audio.pause();
    else play(current && !player.audio.ended ? current : rec);
  }

  function placeSound(rec, where) {
    const target = where ? where.slot.page : page;
    if (!target) return;
    const slot = slotOf(target.id);
    const middle = (stage.clientHeight / 2 - view.y) / view.s - slot.y;
    const cx = where ? where.at[0] : isBoard ? (stage.clientWidth / 2 - view.x) / view.s : target.w / 2;
    const cy = where ? where.at[1] : isBoard ? middle : Math.max(AUDIO.size, Math.min(target.h - AUDIO.size, middle));
    const taken = where ? 0 : items(target.id).filter((i) => i.type === 'audio').length % 5;
    const item = newItem({
      type: 'audio', rec: rec.id, w: AUDIO.size, h: AUDIO.size,
      x: round(cx - AUDIO.size / 2 + taken * 14), y: round(cy - AUDIO.size / 2 + taken * 14)
    }, target.id);
    commit([item]);
    selection.clear();
    select([], target.id);
  }

  function markPlaying() {
    for (const button of side.querySelectorAll('[data-rec]')) {
      const on = playback?.rec.id === button.dataset.rec;
      button.replaceChildren(icon(on ? 'pause' : 'play'));
      button.setAttribute('aria-label', on ? 'Pause' : 'Play');
    }
  }

  async function saveRecording(rec) {
    try {
      const blob = await sync.getBlob(rec.blob);
      const ext = /mp4|aac/.test(blob.type) ? 'm4a' : /webm/.test(blob.type) ? 'webm' : 'm4a';
      const when = new Date(rec.start);
      const stamp = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')} ${String(when.getHours()).padStart(2, '0')}${String(when.getMinutes()).padStart(2, '0')}`;
      download(blob, `${store.get(docId).title} ${stamp}.${ext}`);
    } catch (error) {
      console.warn(error);
      toast('This recording is not available yet');
    }
  }

  async function removeRecording(rec) {
    if (!(await confirmDialog('Delete this recording?'))) return;
    if (player.current?.id === rec.id) player.stop();
    await store.remove([rec.id, ...store.all('item', (i) => i.rec === rec.id).map((i) => i.id)]);
    if (!store.all('rec', (r) => r.blob === rec.blob).length) {
      await store.deleteBlob(rec.blob);
      await sync.queuePurge([rec.blob]);
    }
  }

  let bannerTimer = 0;
  function banner(text) {
    stage.querySelector('.rec-banner')?.remove();
    clearTimeout(bannerTimer);
    const node = el('div', { class: 'rec-banner', role: 'status' }, text);
    stage.append(node);
    bannerTimer = setTimeout(() => node.remove(), 1800);
  }

  async function toggleRecording() {
    if (startingRecorder) return;
    if (recorder) {
      const active = recorder;
      recorder = null;
      recordButton.replaceChildren(icon('record'));
      recordButton.setAttribute('aria-label', 'Record');
      banner('Recording stopped');
      await active.stop();
      refreshPanel();
      if (configured() && stale()) {
        try { await Promise.race([renew(), new Promise((_, no) => setTimeout(no, 8000))]); } catch { toast('Recording saved. Tap Reconnect to sync it'); }
      }
      sync.poke();
      return;
    }
    startingRecorder = true;
    try {
      player.stop();
      const created = await createRecorder(docId, (paused) => {
        if (!recorder) return;
        banner(paused ? 'Recording paused' : 'Recording resumed');
        refreshPanel();
      });
      if (signal.aborted) await created.stop();
      else {
        recorder = created;
        banner('Recording');
        recordButton.replaceChildren(icon('record-stop'));
        recordButton.setAttribute('aria-label', 'Stop recording');
        refreshPanel();
      }
    } catch (error) {
      console.warn(error);
      toast('The microphone is not available');
    }
    startingRecorder = false;
  }
  const elapsed = () => `${recorder.paused ? 'Paused' : 'Recording'} ${clock(recorder.elapsed)}`;
  const ticker = setInterval(() => {
    const row = recorder && side.querySelector('.rec-live');
    if (row) row.textContent = elapsed();
  }, 500);
  addEventListener('beforeunload', (e) => { if (recorder) e.preventDefault(); }, { signal });

  function togglePanel(name) {
    const wasOpen = !side.hidden;
    panel = panel === name ? null : name;
    if (panel) {
      side.hidden = false;
      if (!wasOpen) slideIn(side, '-100%, 0');
    } else {
      slideOut(side, '-100%, 0', () => { if (!panel) side.hidden = true; });
    }
    renderPanel();
    const current = panel === 'pages' && side.querySelector('.thumb.on');
    if (current) side.scrollTop += current.getBoundingClientRect().top - side.getBoundingClientRect().top - 40;
  }

  const panelHead = (text) => el('div', { class: 'side-head' },
    el('span', {}, text),
    el('button', { class: 'bare', 'aria-label': 'Close panel', onclick: () => togglePanel(panel) }, '×'));

  const thumbs = new Map();
  function renderPanel() {
    if (!panel) return;
    pending.clear();
    near.clear();
    if (panel === 'recordings') {
      const list = recordingsOf(docId);
      side.replaceChildren(
        panelHead('Recordings'),
        recorder ? el('p', { class: 'rec-live' }, elapsed()) : '',
        list.length || recorder ? '' : el('p', { class: 'muted' }, 'No recordings'),
        ...list.map((rec) => el('div', { class: 'rec-row', 'data-row': rec.id },
          el('span', {}, `${new Date(rec.start).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} (${clock(rec.dur)})`),
          el('button', {
            class: 'iconic', 'data-rec': rec.id,
            onclick: () => {
              if (playback?.rec.id === rec.id) { player.audio.pause(); return; }
              source = null;
              play(rec);
            }
          }),
          el('button', { class: 'iconic', 'aria-label': 'Add to page', title: 'Add to page', onclick: () => placeSound(rec) }, icon('add')),
          el('button', { class: 'iconic', 'aria-label': 'Download recording', title: 'Download recording', onclick: () => saveRecording(rec) }, icon('download')),
          el('button', { class: 'iconic remove', 'aria-label': 'Delete recording', title: 'Delete recording', onclick: () => removeRecording(rec) }, icon('trash')))));
      markPlaying();
      markPicked();
      return;
    }
    side.replaceChildren(panelHead('Pages'), ...pagesOf(docId).map((p, i) => {
      const holder = el('button', { class: `thumb${p.id === page.id ? ' on' : ''}`, 'data-page': p.id, onclick: () => goTo(p.id) },
        el('span', {}, `${i + 1}${p.bookmark ? ' · Bookmarked' : ''}`));
      const key = `${p.id}:${p.u}:${itemsOf(p.id).reduce((m, it) => Math.max(m, it.u), 0)}:${itemsOf(p.id).length}`;
      const cached = thumbs.get(key);
      const width = Math.min(150, (200 * p.w) / p.h);
      const frame = el('div', { class: 'thumb-page', style: `width:${p.infinite ? 150 : width}px;aspect-ratio:${p.w}/${p.h}` });
      if (cached) frame.append(cached);
      else pending.set(holder, { page: p, key, frame });
      holder.prepend(frame);
      return holder;
    }));
    thumbWatcher?.disconnect();
    thumbWatcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) near.add(entry.target);
        else near.delete(entry.target);
      }
      drawThumbs();
    }, { root: side, rootMargin: '300px 0px' });
    for (const holder of pending.keys()) thumbWatcher.observe(holder);
  }

  let thumbWatcher = null;
  let thumbing = false;
  const pending = new Map();
  const near = new Set();

  async function drawThumbs() {
    if (thumbing) return;
    thumbing = true;
    for (;;) {
      const holder = [...near].find((node) => node.isConnected && pending.has(node));
      if (!holder || signal.aborted || panel !== 'pages') break;
      const { page: p, key, frame } = pending.get(holder);
      pending.delete(holder);
      try {
        const canvas = thumbs.get(key) ?? (await pageCanvas(p, 0.25)).canvas;
        thumbs.set(key, canvas);
        frame.replaceChildren(canvas);
        if (p.bg && !backgrounds.has(p.id)) await pdf.release(p.bg.blob, p.bg.n);
      } catch (error) {
        console.warn(error);
      }
    }
    thumbing = false;
  }
  function markThumb() {
    for (const node of side.querySelectorAll('.thumb')) node.classList.toggle('on', node.dataset.page === page.id);
  }
  const refreshPanel = debounce(() => { if (!signal.aborted) renderPanel(); }, 500);

  const unsubscribe = store.onChange((changed) => {
    index = null;
    if (source && !store.get(source)) {
      source = null;
      player.stop();
    }
    if (!store.get(docId) || store.get(docId).trashed) {
      if (compact) memo.onClose();
      else location.hash = '';
      return;
    }
    const before = slotOf(page?.id);
    relayout();
    if (!layout.length) return;
    const first = !page;
    const current = slotOf(page?.id);
    if (current) {
      page = current.page;
      if (before && !isBoard) {
        view.x -= (current.x - before.x) * view.s;
        view.y -= (current.y - before.y) * view.s;
      }
    } else page = pagesOf(docId)[0];
    if (gesture?.slot) {
      const moved = slotOf(gesture.slot.page.id);
      if (moved) gesture.slot = moved;
      else cancelGesture();
    }
    for (const id of selection) if (!store.get(id)) selection.delete(id);
    tabs.render();
    if (right === 'bookmarks' && !rightSide.contains(document.activeElement?.closest('input'))) renderRight();
    if (first) fit();
    else clamp();
    draw();
    renderBackgrounds();
    if (changed.some((r) => r.doc === docId || r.del)) refreshPanel();
  });

  addEventListener('pagehide', saveView, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveView();
    else keepAwake();
  }, { signal });
  if (!compact) initDock();
  const observer = new ResizeObserver(onResize);
  relayout();
  observer.observe(stage);
  updateHistoryButtons();
  renderOptions();
  applyDisplay();
  if (!isBoard && !compact) watchTopTap(topTap, signal);
  if (compact) {
    splitLegacy();
    spareSoon();
    prefs.tool = null;
    renderOptions();
  }
  if (!page) toast('Syncing pages');

  return () => {
    finishText();
    closeNote();
    noteSession?.stop();
    wake?.release().catch(() => {});
    clearTimeout(backTimer);
    clearTimeout(scrollerTimer);
    if (page) {
      session.page = page.id;
      if (!compact) {
        rememberPage(docId, page.id);
        saveView();
      }
    }
    clearTimeout(chipTimer);
    abort.abort();
    unsubscribe();
    observer.disconnect();
    clearInterval(ticker);
    clearTimeout(renderTimer);
    stopMomentum();
    clearTimeout(detailTimer);
    cancelAnimationFrame(frame);
    for (const entry of [...backgrounds.values(), ...details.values()]) entry.canvas.width = 0;
    backgrounds.clear();
    details.clear();
    if (!compact) player.stop();
    recorder?.stop();
    recorder = null;
  };
}
