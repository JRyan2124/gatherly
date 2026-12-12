(() => {
  let pendingForm = null;
  let dialog = null;

  function ensureModal() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'att-modal';
    dialog.setAttribute('data-change-vote-modal', '');
    dialog.setAttribute('aria-label', 'Change your vote?');
    dialog.innerHTML = `
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Change your vote?</h2>
          <button type="button" class="icon-btn" data-cv-cancel aria-label="Close">✕</button>
        </div>
        <div class="resort-modal-body">
          <p class="panel-sub">You have already voted for another option. Would you like to change your vote to this option?</p>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-cv-cancel>Cancel</button>
            <button type="button" data-cv-confirm>Change Vote</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(dialog);

    dialog.querySelectorAll('[data-cv-cancel]').forEach(b => b.addEventListener('click', () => {
      pendingForm = null;
      dialog.close();
    }));
    dialog.addEventListener('click', e => {
      if (e.target === dialog) { pendingForm = null; dialog.close(); }
    });
    dialog.querySelector('[data-cv-confirm]').addEventListener('click', () => {
      if (!pendingForm) return;
      const targetForm = pendingForm;
      pendingForm = null;
      dialog.close();
      targetForm.dataset.confirmed = '1';
      const btn = targetForm.querySelector('[data-vote-btn]');
      if (btn) {
        btn.dataset.submitting = '1';
        btn.textContent = 'Submitting…';
        btn.classList.add('is-loading');
        btn.setAttribute('aria-busy', 'true');
      }
      targetForm.submit();
    });
    return dialog;
  }

  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-direct-vote-form]');
    if (!form) return;
    const btn = form.querySelector('[data-vote-btn]');
    if (!btn || btn.dataset.submitting === '1') {
      e.preventDefault();
      return;
    }
    if (form.dataset.hasVoted === '1' && form.dataset.confirmed !== '1') {
      e.preventDefault();
      pendingForm = form;
      ensureModal().showModal();
      return;
    }
    btn.dataset.submitting = '1';
    btn.textContent = 'Submitting…';
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
  });
})();
