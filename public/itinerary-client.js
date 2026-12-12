window.addEventListener('DOMContentLoaded', () => {
  // Schedule / Polls / Suggestions tabs
  const tabs = [...document.querySelectorAll('[data-it-tab]')];
  const panels = [...document.querySelectorAll('[data-it-panel]')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      for (const t of tabs) t.classList.toggle('is-active', t === tab);
      for (const p of panels) p.hidden = p.dataset.itPanel !== tab.dataset.itTab;
    });
  }

  // Timeline vs List view mode (persisted in localStorage)
  const timeline = document.querySelector('[data-it-timeline]');
  const modeBtns = [...document.querySelectorAll('[data-view-mode]')];
  const applyMode = mode => {
    timeline?.classList.toggle('is-list-mode', mode === 'list');
    for (const b of modeBtns) b.classList.toggle('is-active', b.dataset.viewMode === mode);
    localStorage.setItem('gatherly-itinerary-view', mode);
  };
  const savedMode = localStorage.getItem('gatherly-itinerary-view');
  if (savedMode === 'list') applyMode('list');
  for (const b of modeBtns) b.addEventListener('click', () => applyMode(b.dataset.viewMode));

  // Category filter buttons
  const items = [...document.querySelectorAll('[data-tl-item]')];
  const catBtns = [...document.querySelectorAll('[data-cat-filter]')];
  const selectedCats = new Set();
  const filterItems = () => {
    for (const el of items) {
      el.hidden = selectedCats.size > 0 && !selectedCats.has(el.dataset.cat);
    }
  };
  for (const btn of catBtns) {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.catFilter;
      if (selectedCats.has(cat)) selectedCats.delete(cat);
      else selectedCats.add(cat);
      btn.classList.toggle('is-active', selectedCats.has(cat));
      filterItems();
    });
  }
  document.querySelector('[data-cat-reset]')?.addEventListener('click', () => {
    selectedCats.clear();
    for (const b of catBtns) b.classList.remove('is-active');
    filterItems();
  });

  // Activity Details, Add/Edit, and Suggest modals
  const itemMap = new Map();
  for (const el of items) {
    try {
      const obj = JSON.parse(el.dataset.item || '{}');
      if (obj.id) itemMap.set(obj.id, obj);
    } catch { /* ignore */ }
  }

  const detailModal = document.querySelector('[data-item-detail-modal]');
  const editModal = document.querySelector('[data-item-edit-modal]');
  const suggestModal = document.querySelector('[data-suggest-modal]');

  for (const m of [detailModal, editModal, suggestModal]) {
    if (!m) continue;
    for (const c of m.querySelectorAll('[data-it-modal-close]')) c.addEventListener('click', () => m.close());
    m.addEventListener('click', e => { if (e.target === m) m.close(); });
  }

  for (const btn of document.querySelectorAll('[data-open-item-modal]')) {
    btn.addEventListener('click', () => {
      const it = itemMap.get(btn.dataset.openItemModal);
      if (!it || !detailModal) return;
      detailModal.querySelector('[data-d-title]').textContent = it.title;
      detailModal.querySelector('[data-d-meta]').textContent = `${it.category} · ${it.start_label}${it.end_label && it.end_label !== 'Time TBD' ? ' – ' + it.end_label : ''} · ${it.duration_mins} mins`;
      detailModal.querySelector('[data-d-desc]').textContent = it.description || 'No description yet.';
      const specs = [
        ['Status', it.status],
        ['Location', it.location || 'Location to be announced'],
        ['Assigned group', it.assigned_group || 'Unassigned'],
        ...(it.materials ? [['Materials', it.materials]] : []),
        ...(it.notes ? [['Notes', it.notes]] : []),
      ];
      detailModal.querySelector('[data-d-specs]').innerHTML = specs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
      detailModal.showModal();
    });
  }

  const openEditModal = it => {
    if (!editModal) return;
    const f = editModal.querySelector('[data-item-form]');
    editModal.querySelector('[data-edit-heading]').textContent = it ? 'Edit Itinerary Activity' : 'Add Itinerary Activity';
    f.querySelector('[data-f-id]').value = it?.id || '';
    f.querySelector('[data-f-title]').value = it?.title || '';
    f.querySelector('[data-f-cat]').value = it?.category || 'Preparation';
    f.querySelector('[data-f-status]').value = it?.status || 'Draft';
    f.querySelector('[data-f-start]').value = it?.start_time ? String(it.start_time).slice(0, 5) : '';
    f.querySelector('[data-f-end]').value = it?.end_time ? String(it.end_time).slice(0, 5) : '';
    f.querySelector('[data-f-dur]').value = it?.duration_mins ?? 30;
    f.querySelector('[data-f-loc]').value = it?.location || '';
    f.querySelector('[data-f-group]').value = it?.assigned_group || '';
    f.querySelector('[data-f-desc]').value = it?.description || '';
    f.querySelector('[data-f-mat]').value = it?.materials || '';
    f.querySelector('[data-f-notes]').value = it?.notes || '';
    f.querySelector('[data-f-par]').checked = Boolean(it?.parallel_ok);
    f.querySelector('[data-f-vis]').checked = it ? it.visible !== false : true;
    editModal.showModal();
  };

  document.querySelector('[data-open-add-item]')?.addEventListener('click', () => openEditModal(null));
  for (const btn of document.querySelectorAll('[data-edit-item]')) {
    btn.addEventListener('click', () => openEditModal(itemMap.get(btn.dataset.editItem)));
  }
  for (const btn of document.querySelectorAll('[data-open-suggest]')) {
    btn.addEventListener('click', () => suggestModal?.showModal());
  }
});
