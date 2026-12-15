import { TAPE_SOLIDS } from './render.js';

export const TOOLS = [['pen', 'Pen'], ['hl', 'Highlighter'], ['eraser', 'Eraser'], ['lasso', 'Lasso'], ['shape', 'Shapes'], ['text', 'Text Box'], ['tape', 'Masking Tape']];
export const PEN_COLORS = ['#111827', '#dc2626', '#2563eb', '#9333ea', '#16a34a'];
export const HL_COLORS = ['#facc15', '#f472b6', '#a3e635', '#38bdf8', '#fb923c'];
export const TINTED = { pen: 'color', hl: 'hlColor', 'mark-hl': 'markColor', tape: 'tape' };
export const PAGE_GAP = 18;
export const MARGIN = 12;
export const FIT_GAP = 6;
export const GROUP_GAP = 12;
export const ERASERS = [[6, 'Small', 12], [12, 'Medium', 20], [24, 'Large', 30]];
export const AUDIO = { size: 36, min: 24, max: 72 };
export const MARKS = [['mark-hl', 'Highlight text'], ['mark-ul', 'Underline text'], ['mark-st', 'Strikethrough text']];
export const MEMO = 23;
export const MARKER_COLORS = HL_COLORS;
export const LINK_HEIGHT = 22;
export const FIXED = ['image', 'audio', 'mark', 'memo', 'link'];
const stored = JSON.parse(localStorage.getItem('gn.prefs') || '{}');
export const prefs = {
  tool: 'pen',
  color: '#111827',
  hlColor: '#facc15',
  size: 2,
  penSize: 2,
  pressure: true,
  hlSize: 2,
  hlOpacity: 0.25,
  eraserSize: 12,
  shape: 'line',
  eraser: 'partial',
  finger: false,
  markColor: MARKER_COLORS[0],
  recent: {},
  tape: TAPE_SOLIDS[0],
  tapeSize: 18,
  dock: 'top',
  textColor: '#111827',
  textSize: 16,
  textBorder: '',
  textBorderSize: 1,
  textBorderStyle: 'solid',
  textBg: '',
  ...stored,
  ...(stored.version !== 2 && { eraser: 'partial', version: 2 })
};
if (prefs.markColor === '#e5ff00') prefs.markColor = MARKER_COLORS[0];
export const recentOf = (key, colors) => {
  const color = prefs.recent?.[key] ?? prefs[key];
  return colors.includes(color) ? null : color;
};
if (![...TOOLS, ...MARKS].some(([id]) => id === prefs.tool)) prefs.tool = null;
if (!ERASERS.some(([size]) => size === prefs.eraserSize)) prefs.eraserSize = 12;
export const savePrefs = () => localStorage.setItem('gn.prefs', JSON.stringify(prefs));
addEventListener('gn:leave-tab', () => {
  prefs.tool = null;
  savePrefs();
});
