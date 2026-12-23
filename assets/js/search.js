// Shared by search, the graph and backlinks. Failed loads may be retried.
let indexPromise;
function loadNotes(revision = document.body.dataset.revision) {
  if (!indexPromise || revision !== document.body.dataset.revision) {
    const url = new URL(document.body.dataset.index, location.href);
    url.searchParams.set('v', revision);
    indexPromise = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error(response.status);
        return response.json();
      })
      .catch(error => {
        indexPromise = null;
        throw error;
      });
  }
  return indexPromise;
}

(() => {
  const root = document.documentElement;
  const menu = document.querySelector('#menu');
  const nav = document.querySelector('#main-nav');
  const dialog = document.querySelector('#search-dialog');
  const input = document.querySelector('#search-input');
  const results = document.querySelector('#results');
  const theme = document.querySelector('#theme');

  function setMenu(open) {
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', open);
  }
  menu.onclick = () => setMenu(!nav.classList.contains('open'));
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) setMenu(false);
  });
  theme.onclick = () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  };

  let applyFilter;
  window.addEventListener('popstate', () => applyFilter?.());
  function initLibrary() {
    const list = document.querySelector('.notes');
    applyFilter = null;
    if (!list) return;
    const filters = document.querySelector('.filters');
    if (filters) {
      const all = filters.querySelector('a');
      applyFilter = () => {
        const category = new URL(location.href).searchParams.get('category');
        const active = [...filters.children].find(a => a.pathname === category) || all;
        for (const link of filters.children) {
          if (link === active) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        }
        for (const row of list.children) {
          row.hidden = active !== all && ![...row.querySelectorAll('.category')].some(a => a.pathname === active.pathname);
        }
      };
      filters.onclick = event => {
        const link = event.target.closest('a');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const url = new URL(location.href);
        if (link === all) url.searchParams.delete('category');
        else url.searchParams.set('category', link.pathname);
        history.pushState(null, '', url);
        applyFilter();
      };
      applyFilter();
    }
    const views = document.querySelectorAll('button[data-view]');
    function setView(view) {
      list.dataset.view = view;
      for (const button of views) button.setAttribute('aria-pressed', button.dataset.view === view);
    }
    try { if (localStorage.getItem('view') === 'grid') setView('grid'); } catch {}
    for (const button of views) {
      button.onclick = () => {
        setView(button.dataset.view);
        try { localStorage.setItem('view', list.dataset.view); } catch {}
      };
    }
    const sort = document.querySelector('.sort select');
    sort.onchange = () => {
      const key = ['oldest','published'].includes(sort.value) ? 'published' : 'updated';
      const rows = [...list.querySelectorAll('.note-row')];
      rows.sort((a, b) => {
        if (sort.value === 'views') {
          const diff = (b.dataset.views ?? -1) - (a.dataset.views ?? -1);
          if (diff) return diff;
        }
        if (sort.value === 'title') return a.querySelector('.note-name').textContent
          .localeCompare(b.querySelector('.note-name').textContent, 'zh-CN', { numeric: true });
        return (b.dataset[key] - a.dataset[key]) * (sort.value === 'oldest' ? -1 : 1);
      });
      for (const row of rows) {
        const time = row.querySelector('time');
        time.dateTime = time.dataset[key];
        time.textContent = time.dateTime === '0001-01-01' ? '' : time.dateTime;
        list.append(row);
      }
    };
  }

  initLibrary();

  let notes, fuse;
  function setIndex(data) {
    notes = data;
    fuse = new Fuse(notes, {
      keys: ['title', 'original', 'categories.name', 'tags.name', { name: 'text', weight: .4 }],
      ignoreLocation: true, threshold: .22
    });
  }
  document.addEventListener('notes-updated', event => {
    if (notes || dialog.open) {
      setIndex(event.detail);
      if (dialog.open) search();
    }
    if (document.querySelector('#preview')) initLibrary();
  });
  function message(text) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = text;
    results.replaceChildren(p);
  }
  function search() {
    if (!notes) return;
    const query = input.value.trim().toLowerCase().replace(/^#/, '');
    const matches = query ? fuse.search(query, {limit: 12}).map(result => result.item) : notes.slice(0, 6);
    if (!matches.length) return message('没有找到笔记');
    results.replaceChildren();
    for (const note of matches) {
      const link = document.createElement('a');
      link.href = note.url;
      link.textContent = note.title;
      const detail = document.createElement('small');
      const pos = note.text.toLowerCase().indexOf(query);
      detail.textContent = query && pos >= 0
        ? (pos > 20 ? '…' : '') + note.text.slice(Math.max(0, pos - 20), pos + 50) + '…'
        : [...note.categories.map(c => c.name), ...note.tags.map(t => '#' + t.name)].join('  ');
      link.append(detail);
      results.append(link);
    }
  }
  async function openSearch() {
    setMenu(false);
    if (!dialog.open) { input.value = ""; dialog.showModal(); }
    input.focus();
    if (!notes) {
      message('正在加载笔记…');
      try {
        setIndex(await loadNotes());
      } catch {
        return message('笔记索引加载失败，请稍后重试。');
      }
    }
    search();
  }
  document.querySelector('.search-open').onclick = openSearch;
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  input.oninput = search;
  dialog.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    const links = [...results.querySelectorAll('a')];
    if (event.key === 'Enter' && event.target === input) links[0]?.click();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const i = links.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
      (links[i] || input).focus();
    }
  };

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') setMenu(false);
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('#image-viewer[open]')) {
      event.preventDefault();
      openSearch();
    }
  });

  const toc = document.querySelector('#TableOfContents');
  if (!toc) return;
  const side = document.querySelector('.toc');
  const mobile = document.querySelector('.mobile-toc');
  const narrow = matchMedia('(max-width: 900px)');
  function moveTOC() {
    (narrow.matches ? mobile.querySelector('[data-toc]') : side).append(toc);
    mobile.hidden = !narrow.matches;
    side.hidden = narrow.matches;
  }
  moveTOC();
  narrow.addEventListener('change', moveTOC);
  toc.onclick = event => { if (event.target.closest('a')) mobile.open = false; };
  const headings = [...toc.querySelectorAll('a')].map(link => ({
    link, section: document.getElementById(decodeURIComponent(link.hash.slice(1)))
  })).filter(h => h.section);
  let active;
  function track() {
    let current = headings[0];
    for (const heading of headings) {
      if (heading.section.getBoundingClientRect().top > 80) break;
      current = heading;
    }
    if (!current || current === active) return;
    active?.link.classList.remove('current');
    current.link.classList.add('current');
    active = current;
    if (!narrow.matches) {
      const pos = active.link.offsetTop - side.scrollTop;
      if (pos < 0 || pos > side.clientHeight - 40) side.scrollTop = active.link.offsetTop - 60;
    }
  }
  window.addEventListener('scroll', track, {passive: true});
  track();
})();
