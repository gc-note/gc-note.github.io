import { el, icon } from './util.js';

const KEY = 'gn.theme';
export const THEMES = {
  sky: { label: 'Sky', accent: '#1668d9', bg: '#dcecfd', bar: '#f3f9ff' },
  lavender: { label: 'Lavender', accent: '#7a5ad0', bg: '#e9e0fa', bar: '#f8f4fe' },
  pink: { label: 'Pink', accent: '#e0568f', bg: '#fde2ed', bar: '#fff6fa' },
  white: { label: 'White', accent: '#3a3a42', bg: '#ebebee', bar: '#fafafa' },
  dark: { label: 'Dark', accent: '#4a86e8', bg: '#1c2230', bar: '#171c26' }
};

export const themeName = () => (localStorage.getItem(KEY) in THEMES ? localStorage.getItem(KEY) : 'sky');

export function applyTheme(name = themeName()) {
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[name].bar);
}

export function themeControl() {
  const buttons = Object.entries(THEMES).map(([name, theme]) => el('button', {
    class: `swatch-theme${themeName() === name ? ' on' : ''}`,
    'aria-label': theme.label,
    title: theme.label,
    style: `--b:${theme.bg};--c:${theme.accent}`,
    onclick: () => {
      localStorage.setItem(KEY, name);
      applyTheme(name);
      buttons.forEach((button, i) => button.classList.toggle('on', Object.keys(THEMES)[i] === name));
    }
  }));
  return el('div', { class: 'theme-pick' }, el('span', { class: 'with-icon' }, icon('theme'), 'Theme'), el('div', { class: 'levels' }, buttons));
}

export const wordmark = (cls) => el('span', { class: `wordmark ${cls}`, role: 'img', 'aria-label': 'G-Note' });
