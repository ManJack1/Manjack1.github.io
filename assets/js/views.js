(() => {
  const api = document.currentScript.dataset.api;
  const page = new URL(document.querySelector('link[rel="canonical"]').href);
  if (location.protocol !== 'https:' || location.origin !== page.origin) return;

  const format = new Intl.NumberFormat('zh-CN');
  const isCount = n => Number.isSafeInteger(n) && n >= 0;
  async function stats(path, method = 'GET') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(api, {
        method, headers: { 'x-bsz-referer': page.origin + new URL(path, page).pathname },
        credentials: 'omit', referrerPolicy: 'origin', cache: 'no-store',
        signal: controller.signal
      });
      if (!response.ok) return;
      const result = await response.json();
      if (result.success) return result.data;
    } catch {
      // Do not retry a timed-out POST. It may already have been counted.
    } finally {
      clearTimeout(timer);
    }
  }

  function showViews(badge, count) {
    if (!badge || !isCount(count)) return;
    badge.querySelector('span').textContent = format.format(count);
    badge.hidden = false;
  }

  async function showPage(method) {
    const data = await stats(page.pathname, method);
    if (!data) return;
    showViews(document.querySelector('.article-meta [data-page-views]'), data.page_pv);
    if (!isCount(data.site_pv) || !isCount(data.site_uv)) return;
    document.getElementById('site-views').textContent = format.format(data.site_pv);
    document.getElementById('site-visitors').textContent = format.format(data.site_uv);
    document.querySelector('.site-stats').hidden = false;
  }

  // A note may appear under several tags. Read it once, when a row nears the viewport.
  let stopWatching;
  function watchRows() {
    stopWatching?.();
    const rows = document.querySelectorAll('li [data-page-views]');
    if (!rows.length) return;
    const sort = document.querySelector('.sort select');
    const option = sort?.querySelector('[value="views"]');
    let observer;
    const byPath = new Map();
    for (const badge of rows) {
      const path = badge.dataset.pageViews;
      if (!byPath.has(path)) byPath.set(path, []);
      byPath.get(path).push(badge);
    }

    const queue = [];
    let active = 0;
    async function readNext() {
      if (active >= 3 || !queue.length) return;
      active++;
      const [path, badges] = queue.shift();
      const data = await stats(path);
      if (isCount(data?.page_pv)) {
        for (const badge of badges) {
          badge.closest('li').dataset.views = data.page_pv;
          showViews(badge, data.page_pv);
        }
        if (option) option.hidden = false;
      }
      active--;
      if (queue.length) readNext();
      else if (!active && sort?.value === 'views') sort.dispatchEvent(new Event('change'));
    }

    function enqueue(path) {
      const badges = byPath.get(path);
      if (!badges) return;
      byPath.delete(path);
      for (const badge of badges) observer?.unobserve(badge.closest('li'));
      queue.push([path, badges]);
      readNext();
    }
    function loadAll() {
      for (const path of byPath.keys()) enqueue(path);
    }
    function onSort() {
      if (sort.value === 'views') loadAll();
    }
    sort?.addEventListener('change', onSort);
    stopWatching = () => {
      observer?.disconnect();
      sort?.removeEventListener('change', onSort);
      queue.length = 0;
      byPath.clear();
    };
    if (!('IntersectionObserver' in window) || sort?.value === 'views') return loadAll();
    observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) enqueue(target.querySelector('[data-page-views]').dataset.pageViews);
      }
    }, {rootMargin: '200px'});
    for (const badge of rows) observer.observe(badge.closest('li'));
  }

  function start() {
    showPage('POST');
    watchRows();
    document.addEventListener('notes-updated', watchRows);
    window.addEventListener('pageshow', event => {
      if (event.persisted) {
        showPage('GET');
        watchRows();
      }
    });
  }
  if (document.prerendering) document.addEventListener('prerenderingchange', start, {once: true});
  else start();
})();
