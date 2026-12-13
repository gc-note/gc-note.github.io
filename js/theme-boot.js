(() => {
  const bars = { sky: '#f3f9ff', lavender: '#f8f4fe', pink: '#fff6fa', white: '#fafafa', dark: '#171c26' };
  const saved = localStorage.getItem('gn.theme');
  const name = saved in bars ? saved : 'sky';
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bars[name]);
})();
