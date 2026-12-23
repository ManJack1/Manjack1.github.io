(() => {
  const get = id => document.getElementById(id);
  const preview = get('preview');
  const stage = preview || get('graph');
  const backlinks = get('backlinks');
  if (!stage && !backlinks) return;
  const refreshButton = get('refresh-graph');
  const status = get('graph-status');
  let notes, focus, refreshing;

  // Poll the small build fingerprint, not the full text of every note.
  // A new URL per minute also avoids a stale Pages/CDN response.
  async function refresh(manual = false) {
    if (refreshing || document.hidden) return;
    refreshing = true;
    if (refreshButton) refreshButton.disabled = true;
    if (manual) status.textContent = '正在检查更新…';
    try {
      const {version, revision} = document.body.dataset;
      const stamp = manual ? Date.now() : Math.floor(Date.now() / 60000);
      const response = await fetch(version + '?t=' + stamp, {cache: 'no-store'});
      if (!response.ok) throw new Error(response.status);
      const next = (await response.text()).trim();
      if (!/^[a-f0-9]{64}$/.test(next)) throw new Error('Invalid revision');
      if (next !== revision) {
        // Keep the library list and graph on the same publication.
        const library = preview ? await fetchLibrary(next) : null;
        const data = await loadNotes(next);
        const sort = document.querySelector('.sort select')?.value;
        if (library) {
          const placeholder = library.querySelector('#preview');
          preview.hidden = placeholder.hidden;
          placeholder.replaceWith(preview);
          get('main').replaceChildren(...library.childNodes);
        }
        document.body.dataset.revision = next;
        document.dispatchEvent(new CustomEvent('notes-updated', {detail: data}));
        const select = document.querySelector('.sort select');
        if (sort && select) {
          select.value = sort;
          select.dispatchEvent(new Event('change'));
        }
        update(data);
      } else if (!notes) {
        update(await loadNotes());
      }
      if (manual) {
        highlight();
        status.textContent += next === revision ? ' · 已是最新' : ' · 已更新';
      }
    } catch {
      // Keep the current drawing during a temporary network failure.
      if (!notes) {
        try { update(await loadNotes()); }
        catch {
          if (status) status.textContent = '图谱暂时无法加载，请重试。';
          if (preview) preview.textContent = '图谱暂时无法加载。';
        }
      }
      if (manual) status.textContent = '更新失败，请稍后重试。';
    } finally {
      refreshing = false;
      if (refreshButton) refreshButton.disabled = false;
    }
  }

  async function fetchLibrary(revision) {
    const response = await fetch(home + '?v=' + revision, {cache: 'no-store'});
    if (!response.ok) throw new Error(response.status);
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (page.body.dataset.revision !== revision || !page.querySelector('main #preview')) {
      throw new Error('The new library is not available yet');
    }
    return page.querySelector('main');
  }

  function watch() {
    refresh();
    window.setInterval(() => refresh(), 60000);
    document.addEventListener('visibilitychange', () => refresh());
    window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
    window.addEventListener('online', () => refresh());
    if (refreshButton) refreshButton.onclick = () => refresh(true);
  }

  // Only links to a published note on this site count as references.
  const home = document.querySelector('.brand').pathname;
  const normalize = path => path.replace(/\/(index\.html)?$/, '');
  const canonical = new URL(document.querySelector('link[rel=canonical]').href);
  function reference(link, note, byPath) {
    try {
      const url = new URL(link, location.origin + note.url);
      if (url.origin !== location.origin && url.origin !== canonical.origin) return;
      return byPath.get(normalize(url.pathname));
    } catch { return; }
  }
  function update(data) {
    notes = data;
    const byPath = new Map(notes.map(n => [normalize(n.url), n]));
    for (const note of notes) {
      note.refs = new Set(note.links.map(link => reference(link, note, byPath)).filter(n => n && n !== note));
    }
    if (backlinks) {
      const list = backlinks.querySelector('ul');
      list.replaceChildren();
      const current = byPath.get(normalize(backlinks.dataset.note));
      for (const note of notes.filter(n => n.refs.has(current))) {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = note.url;
        link.textContent = note.title;
        li.append(link);
        list.append(li);
      }
      backlinks.hidden = !list.childElementCount;
      return;
    }
    focus = !preview && byPath.get(normalize(new URLSearchParams(location.search).get('note') || ''));
    if (!preview) {
      document.querySelector('.graph-head h1').textContent = focus ? '局部图谱' : '关系图谱';
      get('global').hidden = !focus;
      get('graph-empty').hidden = !!notes.length;
    }
    if (!stage.contains(canvas)) stage.replaceChildren(canvas);
    build();
  }
  if (backlinks) {
    watch();
    return;
  }

  const svg = (tag, attrs = {}) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const canvas = svg('svg');
  const layer = svg('g');
  const arrow = svg('marker', {id: 'arrow', orient: 'auto', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4});
  arrow.append(svg('path', {d: 'M0 1 7 4 0 7z', fill: 'var(--accent)'}));
  canvas.append(arrow, layer);
  let nodes = [], edges = [], zoom = 1, offsetX = 0, offsetY = 0;
  const filter = get('filter');

  function build() {
    if (!notes) return;
    const index = new Map();
    edges = [];
    function node(url, name, kind) {
      if (!index.has(url)) {
        const radius = {root: 11, category: 9, note: 6, tag: 4.5}[kind];
        index.set(url, {url, name, kind, radius, neighbors: new Set()});
      }
      return index.get(url);
    }
    function connect(a, b, direct = false) {
      if (!direct && a.neighbors.has(b)) return;
      a.neighbors.add(b);
      b.neighbors.add(a);
      edges.push({a,b,direct});
    }
    const cats = preview || get('categories').checked;
    const tags = preview || get('tags').checked;
    const related = n => n === focus || n.refs.has(focus) || focus.refs.has(n)
      || (cats && focus.categories.some(c => n.categories.some(t => c.url === t.url)))
      || (tags && focus.tags.some(c => n.tags.some(t => c.url === t.url)));
    const visible = focus ? notes.filter(related) : notes;
    const asNode = n => node(n.url, n.title, 'note');
    for (const n of visible) asNode(n);
    for (const n of visible) {
      const source = asNode(n);
      for (const ref of n.refs) if (index.has(ref.url)) connect(source, asNode(ref), true);
      if (cats) for (const c of n.categories) {
        const category = node(c.url, c.name, 'category');
        connect(source, category);
        if (!focus) connect(node(home, '笔记库', 'root'), category);
      }
      if (tags) for (const t of n.tags) connect(source, node(t.url, '#' + t.name, 'tag'));
    }
    nodes = [...index.values()];
    const center = focus ? asNode(focus) : index.get(home);
    if (center) center.radius = 12;
    layout(center);
    for (const n of nodes) {
      n.initialX = n.x;
      n.initialY = n.y;
      if (preview) n.radius *= .68;
    }
    render();
    fit();
    highlight();
  }

  // Start each category in its own sector, then settle springs once. The
  // viewport stays still while reading and after dragging a node.
  function layout(center) {
    const groups = nodes.filter(n => n.kind === 'category').sort((a,b) => b.neighbors.size - a.neighbors.size);
    const tall = !preview && stage.clientWidth < stage.clientHeight;
    const angle = (i, total) => (i / total + .57) * Math.PI * 2;
    nodes.forEach((n, i) => {
      const group = groups.find(c => c === n || n.neighbors.has(c) ||
        (n.kind === 'tag' && [...n.neighbors].some(p => p.neighbors.has(c))));
      const a = group ? angle(groups.indexOf(group), groups.length) : angle(i, nodes.length);
      const distance = group === n ? 120 : 245;
      n.x = n === center ? 0 : Math.cos(a) * distance + Math.sin(i * 5) * 60;
      n.y = n === center ? 0 : Math.sin(a) * distance + Math.cos(i * 5) * 60;
      n.vx = n.vy = 0;
    });
    const rounds = Math.min(180, Math.max(12, Math.floor(16000 / nodes.length)));
    for (let step = 0; step < rounds; step++) {
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < Math.min(nodes.length, i + 300); j++) {
          const b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d = Math.max(1, Math.hypot(dx,dy));
          const repel = 19500 / Math.max(1000, d*d) / d;
          a.vx += dx * repel; a.vy += dy * repel;
          b.vx -= dx * repel; b.vy -= dy * repel;
        }
      }
      for (const {a,b} of edges) {
        const dx = a.x - b.x, dy = a.y - b.y;
        const tension = .055 * (1 - 115 / Math.max(1, Math.hypot(dx,dy)));
        a.vx -= dx * tension; a.vy -= dy * tension;
        b.vx += dx * tension; b.vy += dy * tension;
      }
      for (const n of nodes) {
        if (n === center) continue;
        n.vx = (n.vx - n.x * (tall ? .017 : .004)) * .72;
        n.vy = (n.vy - n.y * (tall ? .004 : .017)) * .72;
        n.x += n.vx; n.y += n.vy;
      }
    }
  }

  function render() {
    layer.replaceChildren();
    for (const edge of edges) {
      edge.line = svg('line', edge.direct ? {class:'reference','marker-end':'url(#arrow)'} : {});
      layer.append(edge.line);
    }
    for (const n of nodes) {
      const el = svg(preview ? 'g' : 'a', {class: n.kind + '-node'});
      n.el = el;
      if (!preview) {
        el.setAttribute('href', n.url);
        el.setAttribute('aria-label', n.name);
        const title = svg('title');
        title.textContent = n.name;
        el.append(title);
        el.onpointerenter = () => highlight(n);
        el.onpointerleave = () => highlight();
        el.onfocus = () => highlight(n);
        el.onblur = () => highlight();
      }
      el.append(svg('circle', {r: n.radius}));
      if (!preview || n.kind === 'category' || (n.kind === 'note' && notes.length <= 4)) {
        n.label = svg('text');
        el.append(n.label);
      }
      layer.append(el);
    }
  }
  function moveNodes() {
    for (const n of nodes) n.el.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')');
    for (const {a,b,line,direct} of edges) {
      const cut = direct ? (b.radius + 3) / Math.max(1, Math.hypot(a.x-b.x, a.y-b.y)) : 0;
      line.setAttribute('x1', a.x);
      line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x + (a.x-b.x)*cut);
      line.setAttribute('y2', b.y + (a.y-b.y)*cut);
    }
  }
  function highlight(hovered) {
    if (preview) return;
    const query = filter.value.trim().toLowerCase();
    const found = new Set(nodes.filter(n => hovered ? n === hovered : query && n.name.toLowerCase().includes(query)));
    const selecting = hovered || query;
    for (const n of nodes) {
      n.el.classList.toggle('highlight', found.has(n) || (!selecting && n.url === focus?.url));
      n.el.classList.toggle('dim', !!selecting && !found.has(n) && ![...n.neighbors].some(p => found.has(p)));
    }
    for (const {a,b,line} of edges) line.classList.toggle('dim', !!selecting && !found.has(a) && !found.has(b));
    status.textContent = hovered ? hovered.name : query ? '匹配 ' + found.size + ' 个节点'
      : nodes.filter(n => n.kind === 'note').length + ' 篇笔记 · '
        + edges.filter(e => !e.direct && e.a.kind === 'note').length + ' 条关联 · '
        + edges.filter(e => e.direct).length + ' 条引用';
  }

  function transform() {
    layer.setAttribute('transform', 'translate(' + offsetX + ',' + offsetY + ') scale(' + zoom + ')');
    // Scale the drawing while keeping text at reading size.
    layer.style.fontSize = (preview ? 11 : stage.clientWidth < 600 ? 12 : 13) / zoom + 'px';
    for (const n of nodes) {
      if (n.label) n.label.setAttribute('y', n.above ? -n.radius - 7 / zoom : n.radius + 16 / zoom);
    }
  }
  function fit() {
    if (!nodes.length) return;
    const width = stage.clientWidth, height = stage.clientHeight;
    const compact = width < 600;
    const xs = nodes.map(n => n.initialX), ys = nodes.map(n => n.initialY);
    const left = Math.min(...xs), top = Math.min(...ys);
    const dx = Math.max(...xs) - left, dy = Math.max(...ys) - top;
    const margin = preview ? (notes.length <= 4 ? 94 : 48) : compact ? 116 : 246;
    const sx = Math.min(preview ? .6 : 1.6, (width-margin)/(dx || 1));
    const sy = Math.min(preview ? .85 : 1.6, (height-(preview ? 63 : 186))/(dy || 1));
    zoom = 1;
    offsetX = width / 2;
    offsetY = height / 2 - 7;
    for (const n of nodes) {
      n.x = (n.initialX - left - dx/2) * sx;
      n.y = (n.initialY - top - dy/2) * sy;
      if (!n.label) continue;
      const name = compact && n.kind === 'note' ? n.name.split(' · ')[0] : n.name;
      const limit = compact ? (/^[\x20-\x7e]+$/.test(name) ? 16 : 10) : 24;
      n.label.textContent = name.length > limit ? name.slice(0,limit) + '…' : name;
      n.above = n.y < -60;
    }
    moveNodes();
    transform();
    // Alternate label positions where adjacent nodes share a baseline.
    const occupied = nodes.map(n => ({x:n.x, y:n.y, w:n.radius+2, h:n.radius+2}));
    for (const n of nodes) {
      if (!n.label) continue;
      const w = n.label.getComputedTextLength()/2 + 3;
      for (const above of [n.above, !n.above]) {
        const y = n.y + (above ? -1 : 1) * (n.radius + 12);
        if (!occupied.some(b => Math.abs(n.x-b.x) < w+b.w && Math.abs(y-b.y) < 8+b.h)) {
          n.above = above;
          occupied.push({x:n.x,y,w,h:8});
          break;
        }
      }
    }
    transform();
  }
  watch();
  new ResizeObserver(() => fit()).observe(stage);
  if (preview) return;

  get('tags').onchange = get('categories').onchange = build;
  filter.oninput = () => highlight();
  filter.onkeydown = event => {
    if (event.key === 'Enter') layer.querySelector('a.highlight')?.focus();
  };
  function scale(factor, x = stage.clientWidth/2, y = stage.clientHeight/2) {
    const next = Math.min(5, Math.max(.06, zoom * factor));
    offsetX = x - (x - offsetX) * next / zoom;
    offsetY = y - (y - offsetY) * next / zoom;
    zoom = next;
    transform();
  }
  get('plus').onclick = () => scale(1.25);
  get('minus').onclick = () => scale(.8);
  get('fit').onclick = fit;
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const box = canvas.getBoundingClientRect();
    scale(Math.exp(-event.deltaY * .002), event.clientX-box.left, event.clientY-box.top);
  }, {passive:false});

  const fingers = new Map();
  let drag, moved;
  function pinch() {
    const [a,b] = fingers.values();
    if (!b) return;
    const box = canvas.getBoundingClientRect();
    return {x:(a.x+b.x)/2-box.left, y:(a.y+b.y)/2-box.top, d:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  canvas.ondragstart = event => event.preventDefault();
  canvas.onpointerdown = event => {
    if (event.button !== 0) return;
    fingers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    moved = fingers.size > 1;
    drag = moved ? null : nodes.find(n => n.el.contains(event.target));
    event.target.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    const last = fingers.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX-last.x, dy = event.clientY-last.y;
    if (!moved && Math.hypot(dx,dy) < 4) return;
    moved = true;
    const before = pinch();
    fingers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    if (before) {
      const after = pinch();
      offsetX += after.x-before.x;
      offsetY += after.y-before.y;
      scale(after.d / (before.d || 1), after.x, after.y);
    } else if (drag) {
      drag.x += dx / zoom;
      drag.y += dy / zoom;
      moveNodes();
    } else {
      offsetX += dx;
      offsetY += dy;
      transform();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = event => {
    fingers.delete(event.pointerId);
    if (!fingers.size) drag = null;
  };
  canvas.onclick = event => { if (moved && event.detail) event.preventDefault(); };
})();
