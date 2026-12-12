(() => {
  // Tab switching
  const tabBar = document.querySelector('[data-fin-tabs]');
  const panels = [...document.querySelectorAll('[data-fin-panel]')];
  const activateTab = name => {
    if (!tabBar) return;
    tabBar.querySelectorAll('[data-fin-tab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.finTab === name);
    });
    panels.forEach(p => { p.hidden = p.dataset.finPanel !== name; });
  };
  if (tabBar) {
    tabBar.addEventListener('click', e => {
      const btn = e.target.closest('[data-fin-tab]');
      if (btn) activateTab(btn.dataset.finTab);
    });
  }
  document.querySelectorAll('[data-fin-jump]').forEach(btn => {
    btn.addEventListener('click', () => activateTab(btn.dataset.finJump));
  });

  // Modal helpers
  const closeAll = () => {
    document.querySelectorAll('[data-fin-modal]').forEach(d => { if (d.open) d.close(); });
  };
  document.querySelectorAll('[data-fin-open]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.querySelector(`[data-fin-modal="${btn.dataset.finOpen}"]`);
      closeAll();
      if (target) target.showModal();
    });
  });
  document.querySelectorAll('[data-fin-modal-close]').forEach(btn => {
    btn.addEventListener('click', closeAll);
  });
  document.querySelectorAll('[data-fin-modal]').forEach(dialog => {
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  });

  // Edit category allocation modal
  const allocModal = document.querySelector('[data-fin-modal="alloc"]');
  document.querySelectorAll('[data-edit-alloc]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!allocModal) return;
      allocModal.querySelector('[data-alloc-title]').textContent = `Allocate: ${btn.dataset.allocName || ''}`;
      allocModal.querySelector('[data-alloc-id]').value = btn.dataset.editAlloc || '';
      allocModal.querySelector('[data-alloc-input]').value = btn.dataset.allocVal || '';
      allocModal.querySelector('[data-alloc-notes-input]').value = btn.dataset.allocNotes || '';
      allocModal.showModal();
    });
  });

  // Printable report
  document.querySelector('[data-fin-print]')?.addEventListener('click', () => window.print());
})();
