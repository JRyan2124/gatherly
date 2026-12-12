const savedTheme = localStorage.getItem('gatherly-theme');
if (savedTheme === 'dark' || savedTheme === 'light') {
  document.documentElement.dataset.theme = savedTheme;
}

window.addEventListener('DOMContentLoaded', () => {
  const preferred = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () =>
    document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : preferred.matches;

  const themeButtons = document.querySelectorAll('[data-theme-toggle]');
  const sunIcon =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const moonIcon =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  const syncThemeButtons = () => {
    const dark = isDark();
    for (const btn of themeButtons) {
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
      const label = btn.dataset.compact === 'true' ? '' : `<span>${dark ? 'Light' : 'Dark'}</span>`;
      btn.innerHTML = `${dark ? sunIcon : moonIcon}${label}`;
    }
  };

  syncThemeButtons();
  preferred.addEventListener('change', syncThemeButtons);
  for (const btn of themeButtons) {
    btn.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('gatherly-theme', next);
      syncThemeButtons();
    });
  }

  // Highlight active navigation link based on current pathname
  const currentPath = window.location.pathname;
  const navLinks = document.querySelectorAll('.site-header a[href], .mobile-dock a[href], .nav-drawer a[href]');
  for (const link of navLinks) {
    const href = link.getAttribute('href');
    if (!href || href === '/') continue;
    if (currentPath === href || (href !== '/app' && href !== '/admin' && currentPath.startsWith(href + '/'))) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }
  }

  // Scroll-aware floating header elevation
  const header = document.querySelector('.site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Desktop dropdown auto-close on outside click or Escape
  const dropdowns = document.querySelectorAll('details.nav-group');
  document.addEventListener('click', event => {
    for (const group of dropdowns) {
      if (group.open && !group.contains(event.target)) {
        group.open = false;
      }
    }
  });

  // Mobile slide-over navigation drawer
  const drawer = document.querySelector('[data-nav-drawer]');
  const backdrop = document.querySelector('[data-nav-backdrop]');
  const openers = document.querySelectorAll('[data-drawer-open]');
  const closers = document.querySelectorAll('[data-drawer-close]');

  const setDrawer = open => {
    if (!drawer || !backdrop) return;
    drawer.classList.toggle('is-open', open);
    backdrop.classList.toggle('is-open', open);
    document.body.classList.toggle('drawer-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    for (const btn of openers) {
      btn.setAttribute('aria-expanded', String(open));
    }
  };

  for (const btn of openers) btn.addEventListener('click', () => setDrawer(true));
  for (const btn of closers) btn.addEventListener('click', () => setDrawer(false));
  if (backdrop) backdrop.addEventListener('click', () => setDrawer(false));

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      setDrawer(false);
      for (const group of dropdowns) group.open = false;
    }
  });
});
