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

  // Password visibility eye toggle
  const eyeOpenSvg =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOffSvg =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  for (const toggle of document.querySelectorAll('[data-password-toggle]')) {
    const wrap = toggle.closest('.password-wrap');
    const input = wrap?.querySelector('[data-password-input]');
    if (!input) continue;
    toggle.addEventListener('click', () => {
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      toggle.setAttribute('aria-pressed', String(!showing));
      toggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      toggle.innerHTML = showing ? eyeOpenSvg : eyeOffSvg;
    });
  }

  // Interactive animated Participant / Admin portal switcher on /login
  const switcher = document.querySelector('[data-role-switcher]');
  if (switcher) {
    const tabs = [...switcher.querySelectorAll('[data-role-choice]')];
    const card = switcher.closest('.auth-card');
    const roleInput = document.querySelector('[data-role-input]');
    const subtitle = document.querySelector('[data-auth-subtitle]');
    const submitBtn = document.querySelector('[data-auth-submit]');
    const authSwitch = document.querySelector('[data-auth-switch]');

    const copy = {
      user: {
        sub: 'Sign in to check your outing, vote on resorts, and track your wallet.',
        cta: 'Sign in as Member',
      },
      admin: {
        sub: 'Organizer portal — manage attendance roster, resorts, polls, and collections.',
        cta: 'Sign in as Admin',
      },
    };

    const selectRole = role => {
      const isAdmin = role === 'admin';
      switcher.classList.toggle('is-admin', isAdmin);
      card?.classList.toggle('is-admin-mode', isAdmin);
      if (roleInput) roleInput.value = isAdmin ? 'admin' : 'user';
      if (authSwitch) authSwitch.hidden = isAdmin;
      for (const tab of tabs) {
        const active = tab.dataset.roleChoice === role;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      if (subtitle) {
        subtitle.classList.remove('is-swapping');
        void subtitle.offsetWidth;
        subtitle.textContent = copy[role].sub;
        subtitle.classList.add('is-swapping');
      }
      if (submitBtn) submitBtn.textContent = copy[role].cta;
    };

    for (const tab of tabs) {
      tab.addEventListener('click', () => selectRole(tab.dataset.roleChoice));
    }
  }

  // Auto-open Liquid Glass OTP verification modal after registration
  const otpModal = document.querySelector('[data-otp-modal]');
  if (otpModal && typeof otpModal.showModal === 'function') {
    if (otpModal.dataset.otpModal === 'open') {
      otpModal.showModal();
      otpModal.querySelector('[data-otp-input]')?.focus();
    }
    otpModal.querySelector('[data-otp-close]')?.addEventListener('click', () => otpModal.close());
    otpModal.addEventListener('click', event => {
      if (event.target === otpModal) otpModal.close();
    });
  }
});
