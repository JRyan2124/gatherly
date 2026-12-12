window.addEventListener('DOMContentLoaded', () => {
  // Tab switching (Overview / My Attendance / Participants / Analytics / Settings)
  const tabs = [...document.querySelectorAll('[data-att-tab]')];
  const panels = [...document.querySelectorAll('[data-att-panel]')];
  const activateTab = target => {
    for (const t of tabs) t.classList.toggle('is-active', t.dataset.attTab === target);
    if (target === 'overview') {
      for (const p of panels) p.hidden = !['overview', 'participants'].includes(p.dataset.attPanel);
    } else if (target === 'mine') {
      for (const p of panels) p.hidden = p.dataset.attPanel !== 'overview';
      document.getElementById('my-attendance')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      for (const p of panels) p.hidden = p.dataset.attPanel !== target;
    }
  };
  for (const t of tabs) t.addEventListener('click', () => activateTab(t.dataset.attTab));

  // Update Response button toggles choice cards back open
  document.querySelector('[data-att-show-choices]')?.addEventListener('click', () => {
    const grid = document.querySelector('[data-att-choices]');
    if (grid) grid.hidden = false;
  });

  // Open Going / Pass / Undecided modals
  const modals = new Map(
    [...document.querySelectorAll('[data-att-modal]')].map(m => [m.dataset.attModal, m]),
  );

  for (const trigger of document.querySelectorAll('[data-open-att-modal]')) {
    trigger.addEventListener('click', () => {
      const m = modals.get(trigger.dataset.openAttModal);
      if (m && typeof m.showModal === 'function') m.showModal();
    });
  }

  for (const m of modals.values()) {
    for (const closeBtn of m.querySelectorAll('[data-att-modal-close]')) {
      closeBtn.addEventListener('click', () => m.close());
    }
    m.addEventListener('click', e => {
      if (e.target === m) m.close();
    });
  }

  // Required-reason modal validation (Pass & Undecided)
  for (const form of document.querySelectorAll('[data-att-form="Pass"], [data-att-form="Undecided"]')) {
    const catInput = form.querySelector('[data-reason-cat]');
    const chips = [...form.querySelectorAll('[data-chip]')];
    const textarea = form.querySelector('[data-reason-text]');
    const counter = form.querySelector('[data-char-count]');
    const hint = form.querySelector('[data-reason-hint]');
    const confirmBtn = form.querySelector('[data-confirm-btn]');

    const validate = () => {
      const cat = (catInput?.value || '').trim();
      const text = (textarea?.value || '').trim();
      if (counter) counter.textContent = `${(textarea?.value || '').length} / 500`;
      const isOther = cat === 'Other';
      const valid = isOther ? text.length > 0 && text.length <= 500 : (Boolean(cat) || text.length > 0) && text.length <= 500;
      if (confirmBtn) confirmBtn.disabled = !valid;
      if (hint) {
        hint.textContent = isOther && !text
          ? 'Please enter a short custom explanation for Other.'
          : valid
            ? 'Ready to confirm your response.'
            : 'Select a reason above or enter your own explanation.';
      }
    };

    for (const chip of chips) {
      chip.addEventListener('click', () => {
        const val = chip.dataset.chip;
        const already = catInput.value === val;
        catInput.value = already ? '' : val;
        for (const c of chips) c.classList.toggle('is-selected', c.dataset.chip === catInput.value);
        if (val === 'Other' && !already) textarea?.focus();
        validate();
      });
    }

    textarea?.addEventListener('input', validate);
    form.addEventListener('submit', e => {
      validate();
      if (confirmBtn?.disabled) {
        e.preventDefault();
        return;
      }
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Saving…';
      }
    });
    validate();
  }

  // Participant roster search & status filter + clicking stat cards filters roster
  const searchEl = document.querySelector('[data-roster-search]');
  const statusEl = document.querySelector('[data-roster-status]');
  const rows = [...document.querySelectorAll('[data-roster-list] [data-p-name]')];

  const filterRoster = () => {
    const q = (searchEl?.value || '').trim().toLowerCase();
    const st = (statusEl?.value || '').trim().toLowerCase();
    for (const row of rows) {
      const nameOk = !q || (row.dataset.pName || '').includes(q);
      const stOk = !st || (row.dataset.pStatus || '') === st;
      row.hidden = !(nameOk && stOk);
    }
  };
  searchEl?.addEventListener('input', filterRoster);
  statusEl?.addEventListener('change', filterRoster);

  for (const statBtn of document.querySelectorAll('[data-filter-status]')) {
    statBtn.addEventListener('click', () => {
      if (statusEl) {
        statusEl.value = statBtn.dataset.filterStatus;
        filterRoster();
      }
      document.getElementById('participants-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Copy Invite Link button
  for (const copyBtn of document.querySelectorAll('[data-copy-invite]')) {
    copyBtn.addEventListener('click', async () => {
      const url = copyBtn.dataset.copyInvite;
      try {
        await navigator.clipboard.writeText(url);
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Invite link copied!';
        setTimeout(() => { copyBtn.textContent = orig; }, 2200);
      } catch {
        prompt('Copy registration link:', url);
      }
    });
  }
});
