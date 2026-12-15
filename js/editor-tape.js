import * as store from './store.js';
import { hits } from './geometry.js';
import { TAPE_SOLIDS, TAPE_PATTERNS, tapeSwatch } from './render.js';
import { cropSquare } from './cropper.js';
import { el, uid, confirmDialog, pickFile, icon } from './util.js';
import { prefs, savePrefs } from './editor-config.js';

export function createTapes(deps) {
  let tapeDeleting = false;
  const tapeSkins = () => store.all('tapeskin').sort((a, b) => a.t - b.t);
  function tapeSkin() {
    const photo = prefs.tape.startsWith('photo:') ? store.get(prefs.tape.slice(6)) : null;
    if (photo) return { blob: photo.blob };
    return { skin: prefs.tape.startsWith('photo:') ? TAPE_SOLIDS[0] : prefs.tape };
  }
  function tapePaint() {
    const { skin } = tapeSkin();
    if (!skin) return '#ffffff';
    return skin.startsWith('#') ? skin : `url(${tapeSwatch(skin, undefined, 48).toDataURL()}) center / cover`;
  }

  async function addTapePhoto() {
    const [file] = await pickFile('image/*');
    if (!file) return;
    const blob = await cropSquare(file);
    if (!blob) return;
    const id = uid();
    const blobId = await store.addBlob(blob);
    await store.put([{ id, kind: 'tapeskin', blob: blobId, t: Date.now() }]);
    prefs.tape = `photo:${id}`;
    savePrefs();
    deps.rerender();
  }

  async function removeTapePhoto(skin) {
    if (!await confirmDialog('Delete this tape? Tapes already on pages stay')) return;
    await store.remove([skin.id]);
    if (prefs.tape === `photo:${skin.id}`) prefs.tape = TAPE_SOLIDS[0];
    if (!tapeSkins().length) tapeDeleting = false;
    savePrefs();
    deps.rerender();
  }

  function tapeOptions({ section, range }) {
    const choose = (id) => { prefs.tape = id; savePrefs(); deps.closePop(); deps.rerender(); };
    const face = (skin, blob) => {
      const url = tapeSwatch(skin, blob, 56, () => deps.rerender()).toDataURL();
      return `background:url(${url}) center / cover`;
    };
    const cell = (id, skin, blob, extra) => el('div', { class: 'tape-cell' },
      el('button', { class: `tape-swatch${prefs.tape === id ? ' on' : ''}`, style: face(skin, blob), 'aria-label': 'Tape', onclick: () => choose(id) }),
      extra ?? null);
    const photos = tapeSkins();
    return [
      el('div', { class: 'pop-head' },
        el('div', { class: 'pop-title' }, 'Masking Tape'),
        photos.length ? el('button', {
          class: `bare tape-del${tapeDeleting ? ' on' : ''}`, 'aria-label': tapeDeleting ? 'Done' : 'Delete photo tapes', title: tapeDeleting ? 'Done' : 'Delete photo tapes',
          onclick: () => { tapeDeleting = !tapeDeleting; deps.rerender(); }
        }, tapeDeleting ? 'Done' : icon('trash')) : null),
      section('Color', el('div', { class: 'tape-grid' }, TAPE_SOLIDS.map((color) => cell(color, color)))),
      section('Pattern', el('div', { class: 'tape-grid' },
        TAPE_PATTERNS.map((name) => cell(name, name)),
        photos.map((skin) => cell(`photo:${skin.id}`, undefined, skin.blob, tapeDeleting
          ? el('button', { class: 'tape-x', 'aria-label': 'Delete this tape', onclick: () => removeTapePhoto(skin) }, '×') : null)),
        el('button', { class: 'tape-add', 'aria-label': 'Add photo tape', title: 'Add photo tape', onclick: addTapePhoto }, icon('add')))),
      section('Width', range('tapeSize', 8, 48, 2))
    ];
  }

  function toggleTape(page, x, y) {
    const hit = [...deps.items(page)].reverse().find((i) => i.type === 'tape' && hits(i, x, y, 0));
    if (!hit) return false;
    if (!deps.revealed.delete(hit.id)) deps.revealed.add(hit.id);
    deps.draw();
    return true;
  }

  return { tapeSkin, tapePaint, tapeOptions, toggleTape, endDeleting: () => { tapeDeleting = false; } };
}
