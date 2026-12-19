'use strict';
(() => {
  const library = document.querySelector('.icon-library');
  if (!library?.showModal) return;
  const field = library.querySelector('input');
  const choices = Array.from(library.querySelectorAll('[data-glyph]'));
  const icons = new Map(choices.map(btn => [btn.dataset.glyph, btn]));
  let selected;
  function filter() {
    const q = field.value.trim().toLowerCase();
    let any = false;
    for (const btn of choices) {
      btn.hidden = !btn.dataset.glyph.includes(q);
      if (!btn.hidden) any = true;
    }
    library.querySelector('[role=status]').hidden = any;
    library.querySelector('.library-grid').scrollTop = 0;
  }
  for (const input of document.querySelectorAll('input[name=icon]')) {
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'icon-btn icon-preview';
    preview.setAttribute('aria-label', 'Выбрать иконку');
    preview.setAttribute('aria-haspopup', 'dialog');
    const tile = input.previousElementSibling;
    if (tile?.classList.contains('tile-icon')) {
      preview.style.color = tile.style.getPropertyValue('--c') || 'var(--brand-text)';
      tile.replaceWith(preview);
    } else input.before(preview);
    function refresh() {
      const choice = icons.get(input.value.trim().toLowerCase()) || icons.get('plus');
      preview.replaceChildren(choice.firstElementChild.cloneNode(true));
    }
    refresh();
    input.addEventListener('input', refresh);
    preview.addEventListener('click', () => {
      selected = input;
      field.value = '';
      filter();
      choices.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.glyph === input.value)));
      library.showModal();
      icons.get(input.value)?.scrollIntoView({ block: 'nearest' });
    });
  }
  library.querySelector('.library-head button').addEventListener('click', () => library.close());
  library.addEventListener('click', event => {
    const choice = event.target.closest('[data-glyph]');
    if (choice) {
      selected.value = choice.dataset.glyph;
      selected.dispatchEvent(new Event('input', { bubbles: true }));
      library.close();
    } else if (event.target === library) {
      const b = library.getBoundingClientRect();
      if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) library.close();
    }
  });
  field.addEventListener('input', filter);
  field.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    // Closing the dialog restores focus to the opener. Consume Enter here
    // so the same key cannot activate that button a second time.
    e.preventDefault();
    library.querySelector('[data-glyph]:not([hidden])')?.click();
  });
})();
