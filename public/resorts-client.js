window.addEventListener('DOMContentLoaded', () => {
  const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  const toolbar = document.querySelector('[data-budget-toolbar]');
  const cards = [...document.querySelectorAll('[data-resort-card]')];
  const modal = document.querySelector('[data-resort-modal]');
  const lightbox = document.querySelector('[data-resort-lightbox]');
  if (!cards.length) return;

  const resorts = new Map();
  for (const card of cards) {
    try {
      const data = JSON.parse(card.dataset.resort || '{}');
      if (data.id) resorts.set(data.id, { data, card });
    } catch {
      // ignore malformed dataset
    }
  }

  const calc = ({ entrance, cottagePrice, cottages, participants, totalBudget }) => {
    const p = Math.max(0, Math.round(Number(participants) || 0));
    const e = Math.max(0, Number(entrance) || 0);
    const cp = Math.max(0, Number(cottagePrice) || 0);
    const cq = Math.max(0, Math.round(Number(cottages) || 0));
    const b = Math.max(0, Number(totalBudget) || 0);
    const entranceTotal = p * e;
    const cottageTotal = cp * cq;
    const totalExpenses = entranceTotal + cottageTotal;
    const perPerson = p > 0 ? totalExpenses / p : 0;
    const remaining = b - totalExpenses;
    return { p, e, cp, cq, b, entranceTotal, cottageTotal, totalExpenses, perPerson, remaining };
  };

  const pInput = toolbar?.querySelector('[data-calc-participants]');
  const bInput = toolbar?.querySelector('[data-calc-budget]');
  const cInput = toolbar?.querySelector('[data-calc-cottages]');
  const kpiParticipants = document.querySelector('[data-kpi-participants]');
  const kpiBudget = document.querySelector('[data-kpi-budget]');
  const kpiLowest = document.querySelector('[data-kpi-lowest]');
  const sidebarLowest = document.querySelector('[data-sidebar-lowest]');
  const sidebarRem = document.querySelector('[data-sidebar-rem]');
  const sidebarRemWrap = document.querySelector('[data-sidebar-rem-wrap]');

  const updateAllCards = () => {
    const participants = pInput ? Number(pInput.value) : 32;
    const totalBudget = bInput ? Number(bInput.value) : 11000;
    const cottages = cInput ? Number(cInput.value) : 2;
    let minTotal = Infinity;

    for (const { data, card } of resorts.values()) {
      const cottagePrice = data.cottages?.[0]?.price ?? 0;
      const res = calc({ entrance: data.entrance, cottagePrice, cottages, participants, totalBudget });
      if (res.totalExpenses < minTotal) minTotal = res.totalExpenses;
      card.dataset.cost = String(res.totalExpenses);
      const totalEl = card.querySelector('[data-est-total]');
      const remEl = card.querySelector('[data-est-rem]');
      if (totalEl) totalEl.textContent = money.format(res.totalExpenses);
      if (remEl) {
        remEl.textContent = money.format(res.remaining);
        remEl.classList.toggle('over-budget', res.remaining < 0);
        remEl.classList.toggle('within-budget', res.remaining >= 0);
      }
    }

    if (kpiParticipants) kpiParticipants.textContent = String(Math.max(0, Math.round(participants || 0)));
    if (kpiBudget) kpiBudget.textContent = money.format(Math.max(0, totalBudget || 0));
    if (Number.isFinite(minTotal)) {
      const rem = (totalBudget || 0) - minTotal;
      if (kpiLowest) kpiLowest.textContent = money.format(minTotal);
      if (sidebarLowest) sidebarLowest.textContent = money.format(minTotal);
      if (sidebarRem) sidebarRem.textContent = money.format(rem);
      if (sidebarRemWrap) {
        sidebarRemWrap.classList.toggle('is-over', rem < 0);
        sidebarRemWrap.classList.toggle('is-remaining', rem >= 0);
      }
    }
  };

  for (const el of [pInput, bInput, cInput]) {
    el?.addEventListener('input', updateAllCards);
  }
  updateAllCards();

  // Interactive Search, Amenity Filter, Sort & View Tabs
  const grid = document.querySelector('[data-resort-grid]');
  const searchEl = document.querySelector('[data-resort-search]');
  const amenityEl = document.querySelector('[data-resort-amenity]');
  const sortEl = document.querySelector('[data-resort-sort]');
  const viewTabs = [...document.querySelectorAll('[data-view-tab]')];
  const votingPanel = document.querySelector('[data-voting-panel]');
  const mainCol = document.querySelector('[data-resort-main]');

  const applyFilters = () => {
    if (!grid) return;
    const q = (searchEl?.value || '').trim().toLowerCase();
    const am = (amenityEl?.value || '').trim().toLowerCase();
    const sortBy = sortEl?.value || 'default';

    const list = [...cards];
    if (sortBy === 'cost') list.sort((a, b) => Number(a.dataset.cost) - Number(b.dataset.cost));
    else if (sortBy === 'votes') list.sort((a, b) => Number(b.dataset.votes) - Number(a.dataset.votes));
    else if (sortBy === 'name') list.sort((a, b) => (a.dataset.title || '').localeCompare(b.dataset.title || ''));

    for (const card of list) {
      const titleMatch = !q || (card.dataset.title || '').includes(q);
      const amMatch = !am || (card.dataset.amenities || '').includes(am);
      card.hidden = !(titleMatch && amMatch);
      grid.appendChild(card);
    }
  };

  searchEl?.addEventListener('input', applyFilters);
  amenityEl?.addEventListener('change', applyFilters);
  sortEl?.addEventListener('change', applyFilters);

  for (const tab of viewTabs) {
    tab.addEventListener('click', () => {
      for (const t of viewTabs) t.classList.toggle('is-active', t === tab);
      const mode = tab.dataset.viewTab;
      if (mode === 'results' && votingPanel) {
        votingPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (mode === 'budget' && toolbar) {
        toolbar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        pInput?.focus();
      } else if (mainCol) {
        mainCol.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  if (!modal) return;

  const titleEl = modal.querySelector('[data-modal-title]');
  const locEl = modal.querySelector('[data-modal-location]');
  const detailsEl = modal.querySelector('[data-modal-details]');
  const contactEl = modal.querySelector('[data-modal-contact]');
  const linksEl = modal.querySelector('[data-modal-links]');
  const amenitiesEl = modal.querySelector('[data-modal-amenities]');
  const carouselEl = modal.querySelector('[data-carousel]');
  const carouselImg = modal.querySelector('[data-carousel-img]');
  const carouselCap = modal.querySelector('[data-carousel-caption]');
  const carouselDots = modal.querySelector('[data-carousel-dots]');
  const prevBtn = modal.querySelector('[data-carousel-prev]');
  const nextBtn = modal.querySelector('[data-carousel-next]');
  const cottageSelect = modal.querySelector('[data-modal-cottage-select]');
  const mCottages = modal.querySelector('[data-modal-cottages]');
  const mParticipants = modal.querySelector('[data-modal-participants]');
  const mBudget = modal.querySelector('[data-modal-budget]');
  const breakdownEl = modal.querySelector('[data-modal-breakdown]');
  const voteWrap = modal.querySelector('[data-modal-vote-wrap]');
  const voteIdInput = modal.querySelector('[data-modal-vote-id]');
  const voteBtn = modal.querySelector('[data-modal-vote-btn]');

  let activeResort = null;
  let slideIdx = 0;

  const renderSlide = () => {
    if (!activeResort?.gallery?.length) return;
    const len = activeResort.gallery.length;
    slideIdx = ((slideIdx % len) + len) % len;
    const slide = activeResort.gallery[slideIdx];
    carouselImg.src = slide.src;
    carouselImg.alt = slide.caption || activeResort.title;
    carouselCap.textContent = `${slide.caption || activeResort.title} (${slideIdx + 1}/${len})`;
    const multi = len > 1;
    prevBtn.hidden = !multi;
    nextBtn.hidden = !multi;
    carouselDots.innerHTML = '';
    if (multi) {
      activeResort.gallery.forEach((_, idx) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = idx === slideIdx ? 'is-active' : '';
        dot.setAttribute('aria-label', `Photo ${idx + 1}`);
        dot.addEventListener('click', () => {
          slideIdx = idx;
          renderSlide();
        });
        carouselDots.appendChild(dot);
      });
    }
  };

  const renderModalBreakdown = () => {
    if (!activeResort) return;
    const cottagePrice = Number(cottageSelect.value) || 0;
    const res = calc({
      entrance: activeResort.entrance,
      cottagePrice,
      cottages: mCottages.value,
      participants: mParticipants.value,
      totalBudget: mBudget.value,
    });
    const rows = [
      ['Entrance expenses', `${res.p} × ${money.format(res.e)} = ${money.format(res.entranceTotal)}`],
      ['Cottage expenses', `${res.cq} × ${money.format(res.cp)} = ${money.format(res.cottageTotal)}`],
      ['Total estimated resort expenses', money.format(res.totalExpenses)],
      ['Estimated cost per participant', money.format(res.perPerson)],
      ['Remaining event budget', money.format(res.remaining)],
    ];
    breakdownEl.innerHTML = rows
      .map(([dt, dd], idx) => {
        const cls = idx === 4 ? (res.remaining < 0 ? ' class="over-budget"' : ' class="within-budget"') : '';
        return `<div><dt>${dt}</dt><dd${cls}>${dd}</dd></div>`;
      })
      .join('');
  };

  const openModal = id => {
    const entry = resorts.get(id);
    if (!entry) return;
    activeResort = entry.data;
    slideIdx = 0;

    titleEl.textContent = activeResort.title;
    locEl.textContent = activeResort.location;
    detailsEl.textContent = activeResort.details || 'No additional description yet.';
    contactEl.textContent = activeResort.contact_info ? `Contact & hours: ${activeResort.contact_info}` : '';
    contactEl.hidden = !activeResort.contact_info;

    linksEl.innerHTML = '';
    if (activeResort.maps_url) {
      const a = document.createElement('a');
      a.href = activeResort.maps_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Open in Google Maps';
      linksEl.appendChild(a);
    }
    if (activeResort.source_url) {
      const a = document.createElement('a');
      a.href = activeResort.source_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Official Facebook / Source';
      linksEl.appendChild(a);
    }

    amenitiesEl.innerHTML = '';
    for (const item of activeResort.amenities || []) {
      const li = document.createElement('li');
      li.textContent = item;
      amenitiesEl.appendChild(li);
    }

    cottageSelect.innerHTML = '';
    for (const c of activeResort.cottages || [{ label: 'Standard Cottage', price: 0 }]) {
      const opt = document.createElement('option');
      opt.value = String(c.price);
      opt.textContent = `${c.label} — ${money.format(c.price)}${c.capacity ? ` (up to ${c.capacity} pax)` : ''}`;
      cottageSelect.appendChild(opt);
    }

    if (pInput) mParticipants.value = pInput.value;
    if (bInput) mBudget.value = bInput.value;
    if (cInput) mCottages.value = cInput.value;

    renderSlide();
    renderModalBreakdown();

    voteWrap.hidden = !activeResort.canVote;
    if (activeResort.canVote) {
      voteIdInput.value = activeResort.id;
      voteBtn.textContent = activeResort.isOwnChoice ? 'Keep current vote' : 'Vote for this resort';
    }

    modal.showModal();
  };

  for (const trigger of document.querySelectorAll('[data-open-modal]')) {
    trigger.addEventListener('click', () => openModal(trigger.dataset.openModal));
  }

  modal.querySelector('[data-modal-close]')?.addEventListener('click', () => modal.close());
  modal.addEventListener('click', event => {
    if (event.target === modal) modal.close();
  });

  prevBtn?.addEventListener('click', () => {
    slideIdx -= 1;
    renderSlide();
  });
  nextBtn?.addEventListener('click', () => {
    slideIdx += 1;
    renderSlide();
  });

  // Mobile touch swipe on carousel
  let touchStartX = 0;
  carouselEl?.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0]?.clientX ?? 0;
  }, { passive: true });
  carouselEl?.addEventListener('touchend', e => {
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX;
    if (Math.abs(dx) > 40) {
      slideIdx += dx < 0 ? 1 : -1;
      renderSlide();
    }
  }, { passive: true });

  // Click-to-enlarge Lightbox
  if (lightbox) {
    const lbImg = lightbox.querySelector('[data-lightbox-img]');
    const lbCap = lightbox.querySelector('[data-lightbox-caption]');
    carouselImg?.addEventListener('click', () => {
      if (!carouselImg.src) return;
      lbImg.src = carouselImg.src;
      lbImg.alt = carouselImg.alt;
      lbCap.textContent = carouselCap.textContent;
      lightbox.showModal();
    });
    lightbox.querySelector('[data-lightbox-close]')?.addEventListener('click', () => lightbox.close());
    lightbox.addEventListener('click', event => {
      if (event.target === lightbox) lightbox.close();
    });
  }

  for (const el of [cottageSelect, mCottages, mParticipants, mBudget]) {
    el?.addEventListener('input', renderModalBreakdown);
    el?.addEventListener('change', renderModalBreakdown);
  }
});
