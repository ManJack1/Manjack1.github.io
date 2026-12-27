(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const books = JSON.parse($('book-data').textContent);
  const dialog = $('book-reader'), paper = $('paper'), pages = $('pages');
  const outline = $('outline'), input = $('page-number'), message = $('book-msg');
  const shelf = document.querySelector('.bookshelf'), originalTitle = document.title;
  const asset = name => new URL(name, location.origin + location.pathname).href;
  const narrow = matchMedia('(max-width:860px)');
  const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
  const marker = (book,version) => 'book:' + book.id + ':' + version.code;
  function stored(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function store(key,value) { try { localStorage.setItem(key,value); } catch {} }
  let topic = '全部', active = null;
  const topics = [...$('book-topics').children];
  function filter() {
    let count = 0;
    const query = $('book-query').value.trim().toLowerCase().split(/\s+/);
    for (const item of document.querySelectorAll('.book-item')) {
      const haystack = (item.textContent + item.dataset.topic).toLowerCase();
      item.hidden = !(topic === '全部' || topic === item.dataset.topic) || !query.every(q => haystack.includes(q));
      if (!item.hidden) count++;
    }
    $('book-empty').hidden = !!count;
    topics.forEach(btn => btn.setAttribute('aria-pressed', String(btn.textContent === topic)));
  }
  topics.forEach(btn => btn.onclick = () => { topic = btn.textContent; filter(); });
  $('book-query').oninput = filter;
  $('book-empty').querySelector('button').onclick = () => { $('book-query').value = ''; topics[0].click(); };

  function link(book,version,page) {
    return '?book=' + book.id + '&edition=' + version.code + '#page=' + page;
  }
  function recent() {
    const [id,code] = (stored('book:last') || '').split(':');
    const book = books.find(b => b.id === id), version = book?.versions.find(v => v.code === code);
    if (!version) return;
    const n = +stored(marker(book,version));
    if (!Number.isInteger(n) || n < 1 || n > version.pages) return;
    const a = $('recent-book');
    a.hidden = false;
    a.href = link(book,version,n);
    a.textContent = '继续阅读　《' + book.title + '》' + version.label + '　·　第 ' + n + ' 页　→';
  }
  function notify(text = '') { message.textContent = text; message.hidden = !text; }
  function chapter(v,n) {
    let i = v.toc.length-1;
    while (i > 0 && v.toc[i][1] > n) i--;
    return i;
  }
  function record(n) {
    const s = active;
    if (!s) return;
    s.n = clamp(Math.round(n) || 1,1,s.v.pages);
    if (document.activeElement !== input) input.value = s.n;
    $('previous-page').disabled = s.n === 1;
    $('next-page').disabled = s.n === s.v.pages;
    const idx = chapter(s.v,s.n);
    if (s.chapter !== idx) {
      s.chapter = idx;
      outline.querySelector('[aria-current]')?.removeAttribute('aria-current');
      outline.children[idx].setAttribute('aria-current','location');
      $('reading-chapter').textContent = s.v.toc[idx][0];
    }
    $('native-pdf').href = asset(s.v.file) + '#page=' + s.n;
    if (s.doc) {
      store(marker(s.book,s.v),s.n);
      store('book:last',s.book.id + ':' + s.v.code);
      if (location.hash !== '#page=' + s.n) history.replaceState(history.state,'',link(s.book,s.v,s.n));
    }
  }
  function go(n) {
    if (!active) return;
    input.blur();
    record(n);
    const node = pages.children[active.n-1];
    if (node) paper.scrollTop = node.offsetTop - pages.firstElementChild.offsetTop;
  }
  function toggleOutline(open) {
    outline.hidden = !open;
    $('chapters').setAttribute('aria-expanded',String(open));
    if (open) {
      const btn = outline.querySelector('[aria-current]');
      if (btn) outline.scrollTop = btn.offsetTop - outline.clientHeight/3;
    }
  }
  function discard(el) {
    const task = el._task;
    el._task = null;
    task?.render?.cancel();
    task?.layer?.cancel();
    el.replaceChildren();
  }
  async function paint(s, el) {
    if (el._task || active !== s) return;
    const task = el._task = {};
    const valid = () => active === s && el._task === task;
    const n = Number(el.dataset.page);
    try {
      const page = await s.doc.getPage(n);
      if (!valid()) return;
      const width = el.clientWidth;
      const viewport = page.getViewport({scale:width / page.getViewport({scale:1}).width});
      const dpr = Math.min(Math.max(1.6,window.devicePixelRatio),2.5,Math.sqrt(6200000/(width*viewport.height)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width*dpr);
      canvas.height = Math.round(viewport.height*dpr);
      task.render = page.render({canvas,viewport,transform:[dpr,0,0,dpr,0,0]});
      await task.render.promise;
      task.render = null;
      if (!valid()) return;
      el.append(canvas);
      if (n === s.n) notify();
      const layer = document.createElement('div');
      layer.className = 'textLayer';
      layer.style.setProperty('--total-scale-factor',viewport.scale);
      layer.style.setProperty('--scale-round-x','1px');
      layer.style.setProperty('--scale-round-y','1px');
      el.append(layer);
      task.layer = new s.lib.TextLayer({container:layer,viewport,textContentSource:page.streamTextContent()});
      task.layer.render().catch(() => {});
      if (n >= 2 && n < s.v.toc[2][1]) {
        for (const a of await page.getAnnotations()) {
          if (!valid() || !Array.isArray(a.dest)) continue;
          const ref = a.dest[0];
          const dest = (typeof ref === 'number' ? ref : await s.doc.getPageIndex(ref))+1;
          if (!valid()) return;
          const [x,y] = viewport.convertToViewportPoint(a.rect[0],a.rect[1]);
          const [r,b] = viewport.convertToViewportPoint(a.rect[2],a.rect[3]);
          const anchor = document.createElement('a');
          anchor.style.cssText = 'left:'+Math.min(x,r)+'px;top:'+Math.min(y,b)+'px;width:'+Math.abs(r-x)+'px;height:'+Math.abs(b-y)+'px';
          anchor.href = link(s.book,s.v,dest);
          anchor.ariaLabel = '转到第 ' + dest + ' 页';
          anchor.onclick = e => { e.preventDefault(); go(dest); };
          el.append(anchor);
        }
      }
    } catch (error) {
      if (!valid()) return; if (el.querySelector("canvas")) { console.warn(error); return; }
      console.error(error);
      const retry = document.createElement('button');
      retry.className = 'retry-page';
      retry.textContent = '第 ' + n + ' 页载入失败，点击重试';
      retry.onclick = () => { discard(el); paint(s,el); };
      el.append(retry);
      notify('也可以用右上角的 PDF 链接阅读。');
    }
  }
  function layout(s) {
    if (!s?.doc || s !== active || !paper.clientWidth) return;
    const base = Math.min(s.v.code === 'zh' ? 780 : 1270,paper.clientWidth-(paper.clientWidth < 600 ? 8 : 38));
    const width = Math.round(base*s.zoom);
    pages.style.paddingBottom = Math.max(12,paper.clientHeight-Math.round(width*s.aspect))+'px';
    if (width === s.width) return;
    s.width = width;
    s.observer?.disconnect();
    for (const el of pages.children) if (el._task) discard(el);
    pages.style.width = width+'px';
    pages.style.gridAutoRows = Math.round(width*s.aspect)+'px';
    paper.scrollLeft = 0;
    const current = s.n;
    paper.scrollTop = pages.children[current-1].offsetTop - pages.firstElementChild.offsetTop;
    s.observer = new IntersectionObserver(events => {
      if (s !== active) return;
      for (const entry of events) {
        if (entry.isIntersecting) paint(s,entry.target);
        else if (entry.target._task) discard(entry.target);
      }
    }, {root:paper,rootMargin:'400px 0px'});
    for (const el of pages.children) s.observer.observe(el);
    $('zoom-fit').textContent = s.zoom === 1 ? '页宽' : Math.round(s.zoom*100)+'%';
    $('zoom-out').disabled = s.zoom <= .75;
    $('zoom-in').disabled = s.zoom >= 3;
  }
  function release() {
    const s = active;
    active = null;
    if (!s) return;
    s.observer?.disconnect();
    for (const el of pages.children) if (el._task) discard(el);
    pages.replaceChildren();
    s.loading?.destroy().catch(() => {});
  }
  async function openBook(book,v,n) {
    release();
    const s = active = {book,v,n,zoom:1};
    $('reading-title').textContent = book.title;
    document.title = book.title+' · '+v.label+' · ManJack';
    $('edition-toggle').lastElementChild.textContent = book.versions[1].label;
    for (const btn of $('edition-toggle').children) btn.setAttribute('aria-pressed',String(btn.dataset.edition === v.code));
    $('page-count').textContent = v.pages;
    outline.replaceChildren();
    for (const [title,num] of v.toc) {
      const btn = document.createElement('button'), label = document.createElement('span');
      label.textContent = num;
      btn.append(title,label);
      btn.onclick = () => { if (narrow.matches) toggleOutline(false); go(num); paper.focus(); };
      outline.append(btn);
    }
    if (!dialog.open) {
      toggleOutline(!narrow.matches);
      dialog.showModal();
    }
    record(n);
    notify('正在打开《'+book.title+'》…');
    try {
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      if (active !== s) return;
      s.lib = lib;
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      s.loading = lib.getDocument({url:asset(v.file), standardFontDataUrl:location.origin+'/vendor/pdfjs/standard_fonts/',
        wasmUrl:location.origin+'/vendor/pdfjs/wasm/',useWorkerFetch:true,
        disableAutoFetch:true,disableStream:true,rangeChunkSize:262144,isEvalSupported:false});
      const doc = await s.loading.promise;
      if (active !== s) return;
      const first = await doc.getPage(s.n);
      if (active !== s) return;
      const size = first.getViewport({scale:1});
      s.aspect = size.height/size.width;
      if (doc.numPages !== v.pages) throw Error('PDF page count mismatch');
      const list = document.createDocumentFragment();
      for (let i=1;i<=v.pages;i++) {
        const el = document.createElement('section');
        el.className='sheet';
        el.dataset.page=i;
        el.setAttribute('aria-label','第 '+i+' 页');
        list.append(el);
      }
      pages.append(list);
      s.doc = doc;
      layout(s);
      record(s.n);
      paper.focus();
    } catch(error) {
      if (active !== s) return;
      console.error(error);
      notify('阅读器未能载入，请点右上角的 PDF 在线阅读。');
    }
  }
  function route() {
    const params = new URLSearchParams(location.search);
    const book = books.find(b => b.id === params.get('book'));
    if (!book) {
      release();
      if (dialog.open) dialog.close();
      recent();
      document.title=originalTitle;
      return;
    }
    const version = book.versions.find(v => v.code === params.get('edition')) || book.versions[0];
    const n = Number(new URLSearchParams(location.hash.slice(1)).get('page')) || +stored(marker(book,version)) || 1;
    if (active?.v === version) go(n);
    else openBook(book,version,n);
  }
  function back() {
    if (history.state?.fromShelf) history.back();
    else { history.replaceState(null,'',location.pathname); route(); }
  }
  shelf.addEventListener('click',e => {
    const a = e.target.closest('a');
    if (!window.ResizeObserver || !window.IntersectionObserver || !a || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !dialog.showModal) return;
    let dest = a.href;
    if (a.dataset.read) {
      const book = books.find(b => b.id === a.closest('article').dataset.key);
      const v = book.versions.find(v => v.code === a.dataset.read);
      dest = link(book,v,+stored(marker(book,v)) || 1);
    } else if (a.id !== 'recent-book') return;
    e.preventDefault();
    history.pushState({fromShelf:true},'',dest);
    route();
  });
  $('edition-toggle').onclick = e => {
    const code = e.target.dataset.edition;
    if (!code || active.v.code === code) return;
    const {book,v,n} = active;
    const other = book.versions.find(o => o.code === code);
    const p = v.parallel[n-1];
    history.replaceState(history.state,'',link(book,other,p));
    route();
  };
  $('back-shelf').onclick = back;
  dialog.oncancel = e => { e.preventDefault(); if (narrow.matches && !outline.hidden) toggleOutline(false); else back(); };
  $('chapters').onclick = () => toggleOutline(outline.hidden);
  $('previous-page').onclick = () => go(active.n-1);
  $('next-page').onclick = () => go(active.n+1);
  input.onfocus = () => input.select();
  $('page-jump').onsubmit = e => { e.preventDefault(); go(parseInt(input.value,10) || active.n); };
  $('zoom-fit').onclick = () => { active.zoom=1; layout(active); };
  for (const [id,delta] of [['zoom-in',.25],['zoom-out',-.25]]) {
    $(id).onclick = () => { active.zoom=clamp(active.zoom+delta,.75,3); layout(active); };
  }
  paper.addEventListener('click',() => { if (narrow.matches) toggleOutline(false); });
  paper.addEventListener('scroll',() => {
    if (!active?.doc || !pages.children.length) return;
    const step = pages.firstElementChild.offsetHeight+14;
    const n = clamp(Math.floor((paper.scrollTop + Math.min(step*.5,paper.clientHeight*.36))/step)+1,1,active.v.pages);
    if (n !== active.n) record(n);
  }, {passive:true});
  dialog.addEventListener('keydown',e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='k') { e.preventDefault(); e.stopPropagation(); }
    if (e.target === input || e.ctrlKey || e.metaKey || e.altKey || !active) return;
    if (['ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); go(active.n+(e.key==='ArrowLeft'?-1:1)); }
  });
  if (!window.ResizeObserver || !window.IntersectionObserver || !dialog.showModal) return;
  new ResizeObserver(() => layout(active)).observe(paper);
  window.addEventListener('popstate',route);
  route();
})();
