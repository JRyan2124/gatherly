(() => {
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-direct-vote-form]');
    if (!form) return;
    const btn = form.querySelector('[data-vote-btn]');
    if (!btn || btn.dataset.submitting === '1') {
      e.preventDefault();
      return;
    }
    btn.dataset.submitting = '1';
    btn.textContent = 'Submitting…';
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
  });
})();
