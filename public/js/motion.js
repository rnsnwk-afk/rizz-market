'use strict';

(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Connect a list item to its detail header on native same-origin transitions.
  // No routing interception: unsupported browsers keep regular page loads.
  const selected = 'selected-card';
  function connect(transition, otherUrl) {
    if (!transition || !otherUrl || reduced.matches) return;
    const other = new URL(otherUrl);
    if (other.origin !== location.origin || other.pathname === location.pathname) return;
    const detail = /^\/(threads|market)\/\d+$/;
    let element;
    if (detail.test(location.pathname)) {
      element = document.querySelector('.th-head, .product-hero');
    } else if (detail.test(other.pathname)) {
      const links = document.querySelectorAll('.topic-row h3 a, .tag-card, .pin-row, .gw-promo, .trending a');
      const link = [...links].find(a => {
        if (a.pathname !== other.pathname) return false;
        const bounds = a.getBoundingClientRect();
        return bounds.width && bounds.bottom > 60 && bounds.top < innerHeight;
      });
      element = link?.closest('.topic-row') || link;
    }
    if (!element) return;
    element.style.viewTransitionName = selected;
    const clear = () => {
      if (element.style.viewTransitionName === selected) element.style.removeProperty('view-transition-name');
    };
    transition.finished.then(clear, clear);
  }
  window.addEventListener('pageswap', event => connect(event.viewTransition, event.activation?.entry?.url));
  window.addEventListener('pagereveal', event => connect(event.viewTransition, window.navigation?.activation?.from?.url));

  // The selected tab owns the underline. Animate from the previous tab on a
  // same-page navigation without changing selection as the cursor passes by.
  document.querySelectorAll('.tabs, .segmented').forEach(nav => {
    const links = [...nav.querySelectorAll(':scope > a')];
    const active = links.find(link => link.classList.contains('active'));
    if (!active || !active.animate) return;
    const indicator = document.createElement('span');
    indicator.className = 'tab-glider';
    indicator.setAttribute('aria-hidden', 'true');
    nav.append(indicator);
    nav.classList.add('tracked');

    const marker = link => 'translateX(' + link.offsetLeft + 'px) scaleX(' + link.offsetWidth + ')';
    function align() {
      const destination = marker(active);
      if (indicator.style.transform === destination) return;
      indicator.getAnimations().forEach(animation => animation.cancel());
      indicator.style.transform = destination;
    }
    align();
    if (document.referrer && !reduced.matches) {
      const previousUrl = new URL(document.referrer);
      const previous = links.find(link => link.pathname === previousUrl.pathname && link.search === previousUrl.search);
      if (previous && previous !== active && previousUrl.origin === location.origin) {
        indicator.animate([{ transform: marker(previous) }, { transform: marker(active) }],
          { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    }
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(align);
      observer.observe(nav);
      links.forEach(link => observer.observe(link));
    } else {
      window.addEventListener('resize', align);
      document.fonts?.ready.then(align);
    }
    reduced.addEventListener('change', () => indicator.getAnimations().forEach(animation => animation.cancel()));
    window.addEventListener('pageshow', event => { if (event.persisted) align(); });
  });
})();
