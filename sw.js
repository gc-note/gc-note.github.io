const CACHE = 'gachon-note-v111';
const SHELL = [
  './', 'index.html', 'styles.css', 'config.js', 'manifest.webmanifest',
  ...['app', 'auth', 'audio', 'account', 'help', 'display', 'drive', 'editor', 'editor-config', 'editor-util', 'editor-tape', 'cropper', 'export', 'geometry', 'library', 'model', 'pdf', 'pdftext', 'popups', 'render', 'search', 'shapesnap', 'smooth', 'theme', 'theme-boot', 'status', 'store', 'sync', 'tabs', 'scribble', 'perfhud', 'lasso', 'textdoc', 'topscroll', 'util'].map((n) => `js/${n}.js`),
  ...['pen', 'hl', 'eraser', 'shape', 'text', 'undo', 'redo', 'photo', 'record', 'recordings', 'share', 'archive', 'favorite', 'new', 'add', 'expand', 'collapse', 'back', 'import', 'trash', 'folder', 'folder-docs', 'sort', 'recent', 'more', 'play-box', 'pause-box', 'rename', 'play', 'pause', 'record-stop', 'page-add', 'page-delete', 'settings', 'memo', 'bookmark', 'bookmark-on', 'text-size', 'search', 'link', 'mark-hl', 'mark-ul', 'mark-st', 'view-vertical', 'view-horizontal', 'view-two', 'sticker', 'clip', 'fit-expand', 'fit-shrink', 'bright-low', 'bright-high', 'fit-width', 'fit-page', 'scroll-handle', 'copy', 'translate', 'menu-hl', 'menu-ul', 'menu-st', 'pages', 'download', 'pen-fill', 'hl-fill', 'mark-hl-fill', 'tape', 'tape-fill', 'help', 'signout', 'chat', 'clear-cache', 'export-pdf', 'export-png', 'smoothing', 'theme', 'straighten', 'pencil-only', 'lasso', 'crop', 'flip', 'properties'].map((n) => `icons/ui/${n}.png`),
  ...['adjustments-horizontal', 'arrow-back-up', 'arrow-forward-up', 'bandage', 'bookmark', 'bookmark-filled', 'bookmarks', 'chevron-left', 'dots', 'eraser', 'file-minus', 'file-plus', 'files', 'highlight', 'lasso', 'link', 'microphone', 'mood-plus', 'note', 'notebook', 'pencil', 'photo', 'player-stop', 'plus', 'search', 'shape', 'square-dashed', 'text-size', 'typography'].map((n) => `icons/tabler/${n}.svg`),
  'icons/logo.png', 'icons/logo-accent.png', 'icons/logo-ink.png', 'icons/google-g.svg', 'icons/icon-192.png', 'icons/apple-touch.png',
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/pdf-lib.esm.min.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((url) => fetch(url, { cache: 'reload' }).then((res) => { if (!res.ok) throw new Error(url); return c.put(url, res); })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const path = new URL(e.request.url).pathname;
  if (/\/(vendor|icons)\//.test(path)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    if (!cached) return net;
    return Promise.race([net.catch(() => cached), new Promise((resolve) => setTimeout(() => resolve(cached), 2500))]);
  })());
});
