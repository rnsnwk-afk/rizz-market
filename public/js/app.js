'use strict';
(function () {
  // Confirmation for dangerous forms: <form data-confirm="Вы уверены?">
  document.addEventListener('submit', function (e) {
    var el = e.submitter && e.submitter.hasAttribute('data-confirm') ? e.submitter : e.target;
    if (!el.hasAttribute('data-confirm')) return;
    if (!window.confirm(el.getAttribute('data-confirm') || 'Вы уверены?')) { e.preventDefault(); e.stopImmediatePropagation(); }
  });

  // Close dropdowns on outside click
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });

  const adminToggle = document.querySelector('.admin-toggle');
  if (adminToggle) {
    adminToggle.hidden = false;
    adminToggle.addEventListener('click', () => {
      adminToggle.setAttribute('aria-expanded', String(adminToggle.getAttribute('aria-expanded') !== 'true'));
    });
    adminToggle.closest('.admin-nav').addEventListener('keydown', event => {
      if (event.key === 'Escape' && adminToggle.getAttribute('aria-expanded') === 'true') {
        adminToggle.setAttribute('aria-expanded', 'false');
        adminToggle.focus();
      }
    });
  }

  // BBCode toolbar: <div class="bbbar" data-for="textarea-id">
  document.querySelectorAll('.editor-bar').forEach(function (bar) {
    var ta = document.getElementById(bar.getAttribute('data-for'));
    if (!ta) return;
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-tag]');
      if (!btn) return;
      var tag = btn.getAttribute('data-tag');
      e.preventDefault();
      var s = ta.selectionStart, en = ta.selectionEnd, sel = ta.value.slice(s, en);
      var open = '[' + tag + ']', close = '[/' + tag + ']';
      if (tag === 'url') {
        var u = window.prompt('Ссылка (https://...)', 'https://');
        if (!u) return;
        open = '[url=' + u + ']'; if (!sel) sel = u;
      }
      ta.value = ta.value.slice(0, s) + open + sel + close + ta.value.slice(en);
      ta.focus();
      ta.selectionStart = s + open.length;
      ta.selectionEnd = s + open.length + sel.length;
    });
  });

  // Quote button: inserts [quote=user]text[/quote] into the reply box
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-quote]');
    if (!b) return;
    e.preventDefault();
    var ta = document.getElementById('reply-body');
    if (!ta) return;
    var src = document.getElementById('raw-' + b.getAttribute('data-quote'));
    ta.value += (ta.value ? '\n' : '') + '[quote=' + b.getAttribute('data-user') + ']' + (src ? src.value : '') + '[/quote]\n';
    ta.focus({ preventScroll: true });
    ta.scrollIntoView({ behavior: motion.matches ? 'instant' : 'smooth', block: 'center' });
  });

  // Keep the native form transport as a fallback when JavaScript is unavailable.
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const drawer = document.getElementById('drawer');
  const trigger = document.querySelector('[data-drawer-open]');
  const outside = document.querySelectorAll('.header, main, .footer, .skip');
  const backdrop = document.querySelector('.drawer-backdrop');
  const search = document.getElementById('global-search');
  const searchTrigger = document.querySelector('.phone-search');
  const searchClose = document.querySelector('.search-close');
  const narrow = window.matchMedia('(max-width: 940px)');
  const searchOutside = document.querySelectorAll('.header .container > :not(.search), main, .footer, .skip');
  function toggleSearch(open) {
    if (open === root.classList.contains('search-open')) return;
    root.classList.toggle('search-open', open);
    searchTrigger.setAttribute('aria-expanded', String(open));
    searchOutside.forEach(el => { el.inert = open; });
    if (open || !narrow.matches) search.focus({ preventScroll: true });
    else searchTrigger.focus({ preventScroll: true });
  }
  searchTrigger.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    toggleSearch(true);
  });
  searchClose.addEventListener('click', () => toggleSearch(false));
  document.querySelector('.search-backdrop').addEventListener('click', () => toggleSearch(false));
  narrow.addEventListener('change', () => toggleSearch(false));
  const closeMenu = () => {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    outside.forEach(el => { el.inert = false; });
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus({ preventScroll: true });
    drawer.inert = true;
    drawer.setAttribute('aria-hidden', 'true');
    cancelSwipe();
  };
  trigger.addEventListener('click', () => {
    drawer.classList.remove('dismissing');
    drawer.inert = false;
    drawer.removeAttribute('aria-hidden');
    drawer.scrollTop = 0;
    trigger.setAttribute('aria-expanded', 'true');
    root.classList.add('menu-open');
    drawer.querySelector('.drawer-x').focus({ preventScroll: true });
    outside.forEach(el => { el.inert = true; });
  });
  document.querySelectorAll('[data-drawer-close]').forEach(el => el.addEventListener('click', closeMenu));
  window.addEventListener('pageshow', () => {
    closeMenu();
    toggleSearch(false);
    document.querySelectorAll('.is-loading').forEach(el => el.classList.remove('is-loading'));
  });

  // A horizontal swipe follows the finger. Vertical scrolling stays native.
  let swipe;
  drawer.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return cancelSwipe();
    const touch = e.touches[0];
    swipe = { x: touch.clientX, y: touch.clientY, time: performance.now(), dx: 0, width: drawer.offsetWidth };
  }, { passive: true });
  drawer.addEventListener('touchmove', e => {
    if (!swipe) return;
    const dx = e.touches[0].clientX - swipe.x;
    const dy = e.touches[0].clientY - swipe.y;
    if (!swipe.started) {
      if (Math.abs(dx) + Math.abs(dy) < 9) return;
      if (dx <= Math.abs(dy)) return cancelSwipe();
      swipe.started = true;
    }
    swipe.dx = Math.max(0, dx);
    if (motion.matches) return;
    drawer.classList.add('swiping');
    backdrop.classList.add('swiping');
    const progress = Math.min(1, swipe.dx / swipe.width);
    drawer.style.transform = 'translate3d(' + swipe.dx + 'px,0,0)';
    backdrop.style.opacity = 1 - progress;
  }, { passive: true });
  function cancelSwipe() {
    swipe = null;
    drawer.classList.remove('swiping');
    backdrop.classList.remove('swiping');
    backdrop.style.opacity = '';
    drawer.style.transform = '';
  }
  drawer.addEventListener('touchcancel', cancelSwipe);
  drawer.addEventListener('touchend', () => {
    if (!swipe) return;
    const velocity = swipe.dx / Math.max(1, performance.now() - swipe.time);
    if (swipe.dx > swipe.width * .32 || (swipe.dx > 38 && velocity > .45)) {
      drawer.classList.add('dismissing');
      closeMenu();
    } else cancelSwipe();
  });

  document.addEventListener('keydown', e => {
    if (root.classList.contains('search-open')) {
      if (e.key === 'Escape') { e.preventDefault(); toggleSearch(false); }
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === search ? searchClose : search).focus();
      }
      return;
    }
    if (root.classList.contains('menu-open')) {
      if (e.key === 'Escape') closeMenu();
      if (e.key !== 'Tab') return;
      const list = drawer.querySelectorAll('a[href],button:not(:disabled)');
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'Escape') {
      document.querySelectorAll('details.menu[open]').forEach(d => {
        d.open = false;
        d.querySelector('summary').focus();
      });
    }
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.target.isContentEditable ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    e.preventDefault();
    if (narrow.matches) toggleSearch(true);
    else search.focus();
  });

  // Remember viewing preferences on this device only.
  function readPref(key) {
    try { return localStorage.getItem('rizz.' + key) === '1'; } catch { return false; }
  }
  function savePref(key, value) {
    try { localStorage.setItem('rizz.' + key, value ? '1' : '0'); } catch { /* Private browsing */ }
  }
  const density = document.querySelector('[data-density]');
  const feed = document.querySelector('.feed-list');
  function setDensity(compact) {
    feed.classList.toggle('compact', compact);
    if (!density) return;
    density.setAttribute('aria-pressed', String(compact));
    density.title = compact ? 'Показать текст тем' : 'Компактный вид';
  }
  if (feed) setDensity(readPref('compact'));
  if (density && feed) {
    density.hidden = false;
    density.addEventListener('click', e => {
      const moving = !motion.matches && e.detail && typeof feed.animate === 'function';
      const rows = moving ? [...feed.querySelectorAll('.topic-row')].slice(0, 14) : [];
      const from = rows.map(row => row.getBoundingClientRect().top);
      rows.forEach(row => row.getAnimations().forEach(anim => anim.cancel()));
      const compact = !feed.classList.contains('compact');
      setDensity(compact);
      savePref('compact', compact);
      const to = rows.map(row => row.getBoundingClientRect().top);
      rows.forEach((row, i) => {
        if (Math.min(from[i], to[i]) > innerHeight) return;
        row.animate([{ transform: 'translateY(' + (from[i] - to[i]) + 'px)' }, { transform: 'translateY(0)' }],
          { duration: 210, easing: 'cubic-bezier(.22,1,.36,1)' });
      });
    });
  }
  const pins = document.querySelector('.pins');
  if (pins) {
    pins.open = !readPref('pinsCollapsed');
    pins.addEventListener('toggle', () => savePref('pinsCollapsed', !pins.open));
  }
  // Search the server-rendered sections. The full index stays usable without JS.
  const searches = [...document.querySelectorAll('.board-search')];
  if (searches.length) {
    // Desktop rail and narrow full index are two views of the same sections.
    const groups = [...document.querySelectorAll('.board-category, .forum-group')];
    const normalize = value => value.toLowerCase().replaceAll('ё', 'е').trim();
    const index = groups.map(group => ({
      group,
      category: normalize(group.querySelector('h2, h3').textContent),
      rows: [...group.querySelectorAll('a')].map(row => ({
        row, name: normalize(row.title || row.querySelector('h3').textContent)
      }))
    }));
    function update(value) {
      const query = normalize(value);
      let count = 0;
      for (const { group, category, rows } of index) {
        let found = 0;
        for (const { row, name } of rows) {
          row.hidden = !category.includes(query) && !name.includes(query);
          if (!row.hidden) found++;
        }
        group.hidden = found === 0;
        count += found;
      }
      for (const box of searches) {
        const field = box.querySelector('input');
        if (field.value !== value) field.value = value;
        box.querySelector('[role=status]').hidden = count > 0;
      }
    }
    for (const box of searches) {
      if (!index.some(item => item.rows.length)) break;
      box.hidden = false;
      const field = box.querySelector('input');
      field.addEventListener('input', () => update(field.value));
      field.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || !field.value.trim()) return;
        const match = index.flatMap(item => item.rows).find(item => !item.row.hidden);
        if (match) match.row.click();
      });
    }
    update(searches[0].querySelector('input').value);
  }

  // Keep active tabs visible on horizontally scrollable menus, without moving the document.
  function revealSelection() {
    document.querySelectorAll('.tabs, .chips, .segmented').forEach(nav => {
      const active = nav.querySelector('.active');
      if (!active || nav.scrollWidth <= nav.clientWidth) return;
      const rect = active.getBoundingClientRect();
      const box = nav.getBoundingClientRect();
      if (rect.left < box.left || rect.right > box.right) {
        nav.scrollLeft += rect.left - box.left - (box.width - rect.width) / 2;
      }
    });
  }
  revealSelection();
  document.fonts?.ready.then(revealSelection);

  // Transient feedback, with a pause for reading or keyboard interaction.
  function toast(alert) {
    let box = document.querySelector('.toasts');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toasts';
      document.body.appendChild(box);
    }
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Закрыть уведомление');
    dismiss.textContent = '×';
    alert.appendChild(dismiss);
    box.appendChild(alert);
    let remaining = alert.classList.contains('alert-error') ? 8000 : 4200;
    let timer, started;
    function hide() {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      alert.classList.add('out');
      setTimeout(() => alert.remove(), motion.matches ? 0 : 200);
    }
    function schedule() {
      if (timer) {
        remaining -= performance.now() - started;
        clearTimeout(timer);
        timer = undefined;
      }
      if (document.hidden || alert.matches(':hover,:focus-within,.out')) return;
      started = performance.now();
      timer = setTimeout(hide, Math.max(400,remaining));
    }
    ['mouseenter','mouseleave','focusin','focusout'].forEach(event => alert.addEventListener(event, schedule));
    document.addEventListener('visibilitychange', schedule);
    dismiss.addEventListener('click', hide);
    schedule();
  }
  document.querySelectorAll('main > .alert[role=status]').forEach(toast);
  function warn(message) {
    const alert = document.createElement('div');
    alert.className = 'alert alert-error';
    alert.setAttribute('role','alert');
    alert.textContent = message;
    toast(alert);
  }
  // Update only after the server confirms the toggle. Never retry a POST automatically.
  document.addEventListener('submit', async e => {
    const form = e.target;
    const button = form.matches('.like-form') ? form.querySelector('button') : form.querySelector('button[data-toggle]');
    if (e.defaultPrevented || !button || !window.fetch) return;
    e.preventDefault();
    if (form.hasAttribute('aria-busy')) return;
    form.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(form.action, {
        method: 'POST', body: new URLSearchParams(new FormData(form)), headers: { Accept: 'application/json' },
        credentials: 'same-origin'
      });
      if (!response.ok || response.redirected) throw new Error();
      const result = await response.json();
      const like = form.matches('.like-form');
      const active = like ? result.liked : result.on;
      if (typeof active !== 'boolean') throw new Error();
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
      const label = button.querySelector('span');
      label.textContent = like ? result.likes : (active ? button.dataset.on : button.dataset.off);
      if (!motion.matches && label.animate) {
        label.getAnimations().forEach(a => a.cancel());
        label.animate([
          { transform: 'translateY(' + (active ? 4 : -4) + 'px)', opacity: 0 },
          { transform: 'translateY(0)', opacity: 1 }
        ], { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    } catch {
      warn('Не удалось обновить состояние. Обновите страницу и проверьте результат.');
    } finally { form.removeAttribute('aria-busy'); }
  });

  document.addEventListener('click', async e => {
    const button = e.target.closest('[data-copy]');
    if (!button || button.classList.contains('copied')) return;
    const source = document.querySelector(button.dataset.copy);
    if (!source) return;
    try {
      await navigator.clipboard.writeText(source.textContent);
      const label = button.querySelector('span');
      const initial = label.textContent;
      label.textContent = 'Скопировано';
      button.classList.add('copied');
      setTimeout(() => { label.textContent = initial; button.classList.remove('copied'); }, 1500);
    } catch { warn('Копирование недоступно. Выделите текст и скопируйте его вручную.'); }
  });

  // Scroll chats to bottom
  document.querySelectorAll('.chat').forEach(function (c) { c.scrollTop = c.scrollHeight; });
})();

// Quick amount buttons: <button data-fill="500"> fills the form's amount field
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-fill]');
  if (!b || !b.form) return;
  b.form.amount.value = b.getAttribute('data-fill');
});

/* loading state on submit (after confirm dialogs had their say) */
document.addEventListener('submit', function (e) {
  if (e.defaultPrevented || e.target.classList.contains('like-form')) return;
  var b = e.submitter || e.target.querySelector('button[type=submit], button:not([type])');
  if (b && b.classList.contains('btn')) setTimeout(function () { b.classList.add('is-loading'); }, 0);
});

/* password strength meter on registration / password change */
document.querySelectorAll('input[name=password][autocomplete=new-password]').forEach(function (inp) {
  var meter = document.createElement('div'); meter.className = 'pw-meter'; meter.innerHTML = '<i></i>';
  inp.insertAdjacentElement('afterend', meter);
  var bar = meter.firstChild;
  inp.addEventListener('input', function () {
    var v = inp.value, s = 0;
    if (v.length >= 8) s++; if (v.length >= 12) s++; if (/[A-ZА-Я]/.test(v) && /[a-zа-я]/.test(v)) s++; if (/\d/.test(v)) s++; if (/[^\wА-Яа-яЁё]/.test(v)) s++;
    var colors = ['var(--danger)', 'var(--danger)', 'var(--warning-text)', 'var(--warning-text)', 'var(--success)', 'var(--success)'];
    bar.style.transform = 'scaleX(' + (v ? Math.max(.12, s / 5) : 0) + ')';
    bar.style.background = colors[s];
  });
});

/* live countdowns: <span data-countdown="unix_ts" [data-long="1"]> */
(function () {
  var els = document.querySelectorAll('[data-countdown]');
  if (!els.length) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const last = new WeakMap();
  function show(el, value) {
    const before = last.get(el);
    if (value === before) return;
    last.set(el, value);
    if (reduced.matches || document.hidden || !before || before.length !== value.length ||
        before.replace(/\d/g, '#') !== value.replace(/\d/g, '#')) {
      el.textContent = value;
      return;
    }
    // Only roll the changing digits. Units and unchanged digits keep their place.
    const text = document.createDocumentFragment();
    for (let i = 0; i < value.length; i++) {
      if (value[i] === before[i]) { text.append(value[i]); continue; }
      const slot = document.createElement('span');
      slot.className = 'clock-digit';
      const next = document.createElement('span');
      const old = document.createElement('span');
      next.textContent = value[i];
      old.textContent = before[i];
      old.setAttribute('aria-hidden', 'true');
      slot.append(next, old);
      text.append(slot);
    }
    el.replaceChildren(text);
    setTimeout(() => { if (last.get(el) === value) el.textContent = value; }, 355);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var nowS = Date.now() / 1000;
    els.forEach(function (el) {
      var d = Math.floor(+el.getAttribute('data-countdown') - nowS);
      if (d <= 0) { show(el, 'подводим итоги…'); return; }
      var days = Math.floor(d / 86400), h = Math.floor(d % 86400 / 3600), m = Math.floor(d % 3600 / 60), s = d % 60;
      if (el.getAttribute('data-long')) show(el, (days ? days + ' д ' : '') + pad(h) + ':' + pad(m) + ':' + pad(s));
      else show(el, days ? days + ' д ' + h + ' ч' : h ? h + ' ч ' + pad(m) + ' мин' : m + ' мин ' + pad(s) + ' с');
    });
  }
  tick(); setInterval(tick, 1000);
})();
