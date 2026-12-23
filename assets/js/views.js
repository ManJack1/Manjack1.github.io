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

  const badge = document.querySelector('.article-meta .page-views');
  async function showPage(method) {
    const data = await stats(page.pathname, method);
    if (!data || !badge) return;
    if (isCount(data.page_pv)) {
      badge.querySelector('span').textContent = format.format(data.page_pv);
      badge.hidden = false;
    }
    if (!isCount(data.site_pv) || !isCount(data.site_uv)) return;
    document.getElementById('site-views').textContent = format.format(data.site_pv);
    document.getElementById('site-visitors').textContent = format.format(data.site_uv);
    document.querySelector('.site-stats').hidden = false;
  }

  // Lists never display counts. Only fetch them when a reader requests this order.
  function enableViewSort() {
    const sort = document.querySelector('.sort select');
    const option = sort?.querySelector('[value="views"]');
    if (!option) return;
    option.hidden = false;
    let loading = false;
    sort.addEventListener('change', async () => {
      if (sort.value !== 'views' || loading) return;
      const rows = [...document.querySelectorAll('.note-row:not([data-views])')];
      if (!rows.length) return;
      loading = true;
      option.textContent = '排序中…';
      async function loadRows() {
        while (rows.length && sort.isConnected && sort.value === 'views') {
          const row = rows.shift();
          const data = await stats(row.querySelector('.note-name').pathname);
          if (isCount(data?.page_pv)) row.dataset.views = data.page_pv;
        }
      }
      await Promise.all(Array.from({length: 3}, loadRows));
      loading = false;
      option.textContent = '阅读最多';
      if (sort.isConnected && sort.value === 'views') sort.onchange();
    });
  }

  function start() {
    showPage('POST');
    enableViewSort();
    document.addEventListener('notes-updated', enableViewSort);
    window.addEventListener('pageshow', event => {
      if (event.persisted && badge) showPage('GET');
    });
  }
  if (document.prerendering) document.addEventListener('prerenderingchange', start, {once: true});
  else start();
})();
