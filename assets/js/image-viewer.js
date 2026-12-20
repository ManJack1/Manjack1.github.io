(() => {
  const images = [...document.querySelectorAll('.prose img')].filter(img => !img.closest('a,button'));
  if (!images.length) return;
  const get = name => document.getElementById('image-' + name);
  const dialog = get('viewer'), stage = get('stage');
  const photo = stage.querySelector('img');
  let index, scale, dx, dy, moved;
  const pointers = new Map();

  function paint() {
    const limit = (x, max) => Math.max(-max, Math.min(max, x));
    dx = limit(dx, Math.max(0, (photo.clientWidth * scale - stage.clientWidth) / 2));
    dy = limit(dy, Math.max(0, (photo.clientHeight * scale - stage.clientHeight) / 2));
    photo.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')';
    photo.classList.toggle('enlarged', scale > 1);
    get('minus').disabled = scale <= 1;
    get('plus').disabled = scale >= 12;
  }
  function reset() {
    scale = 1;
    dx = dy = 0;
    paint();
  }
  function zoom(factor, point) {
    const next = Math.max(1, Math.min(12, scale * factor));
    const rect = stage.getBoundingClientRect();
    const x = point ? point.clientX - rect.left - rect.width / 2 : 0;
    const y = point ? point.clientY - rect.top - rect.height / 2 : 0;
    dx = x - (x - dx) * next / scale;
    dy = y - (y - dy) * next / scale;
    scale = next;
    paint();
  }
  function show(i) {
    if (i < 0 || i >= images.length) return;
    index = i;
    const img = images[i];
    pointers.clear();
    moved = false;
    photo.alt = img.alt || '插图 ' + (i + 1);
    photo.src = img.currentSrc || img.src;
    get('number').textContent = (i + 1) + ' / ' + images.length;
    get('prev').disabled = i === 0;
    get('next').disabled = i === images.length - 1;
    if (!dialog.open) dialog.showModal();
    reset();
  }
  images.forEach((img, i) => {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-haspopup', 'dialog');
    img.setAttribute('aria-label', '放大查看' + (img.alt || '插图 ' + (i + 1)));
    img.onclick = () => show(i);
    img.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        show(i);
      }
    };
  });

  get('close').onclick = () => dialog.close();
  get('prev').onclick = () => show(index - 1);
  get('next').onclick = () => show(index + 1);
  get('minus').onclick = () => zoom(1/1.5);
  get('plus').onclick = () => zoom(1.5);
  get('fit').onclick = reset;
  dialog.onclose = () => {
    pointers.clear();
    photo.removeAttribute('src');
  };
  dialog.onkeydown = event => {
    const shortcuts = {ArrowLeft:'prev', ArrowRight:'next', '+':'plus', '=':'plus', '-':'minus', '0':'fit'};
    if (Object.hasOwn(shortcuts, event.key) && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      get(shortcuts[event.key]).click();
    }
  };
  stage.onclick = event => {
    if (moved) return;
    if (event.target !== photo) dialog.close();
    else if (scale > 1) reset();
    else zoom(2.5, event);
  };
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * .002), event);
  }, {passive: false});
  function gesture() {
    const [a,b] = pointers.values();
    if (!b) return a;
    return {
      clientX: (a.clientX + b.clientX)/2,
      clientY: (a.clientY + b.clientY)/2,
      distance: Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY)
    };
  }
  stage.onpointerdown = event => {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, event);
    moved = pointers.size > 1;
    event.target.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = event => {
    const last = pointers.get(event.pointerId);
    if (!last || (!moved && Math.hypot(event.clientX-last.clientX, event.clientY-last.clientY) < 4)) return;
    moved = true;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    dx += after.clientX - before.clientX;
    dy += after.clientY - before.clientY;
    if (before.distance) zoom(after.distance / before.distance, after);
    else paint();
  };
  stage.onpointerup = stage.onpointercancel = event => pointers.delete(event.pointerId);
  new ResizeObserver(() => { if (dialog.open) paint(); }).observe(stage);
})();
