window.addEventListener('DOMContentLoaded', async () => {
  const picker = document.querySelector('[data-location-picker]');
  if (!picker) return;

  const searchInput = picker.querySelector('[data-loc-search]');
  const resultsList = picker.querySelector('[data-loc-results]');
  const munSelect = picker.querySelector('[data-loc-mun]');
  const brgySelect = picker.querySelector('[data-loc-brgy]');
  const brgyWrap = picker.querySelector('[data-loc-brgy-wrap]');
  const customWrap = picker.querySelector('[data-loc-custom-wrap]');
  const customInput = picker.querySelector('[data-loc-custom]');
  const finalInput = picker.querySelector('[data-loc-final]');
  const preview = picker.querySelector('[data-loc-preview]');

  let municipalities = [];
  let flat = [];

  try {
    const res = await fetch('/data/marinduque-locations.json');
    if (res.ok) {
      const data = await res.json();
      municipalities = Array.isArray(data.municipalities) ? data.municipalities : [];
      for (const m of municipalities) {
        for (const b of m.barangays || []) {
          flat.push({
            barangay: b,
            municipality: m.name,
            label: `${b}, ${m.name}, Marinduque`,
            key: `${b} ${m.name} marinduque`.toLowerCase(),
          });
        }
      }
    }
  } catch {
    // Fallback to custom input if fetch fails
  }

  const syncFinal = () => {
    let val = '';
    if (munSelect.value === '__other__') {
      val = (customInput.value || '').trim();
    } else if (munSelect.value && brgySelect.value) {
      val = `${brgySelect.value}, ${munSelect.value}, Marinduque`;
    } else if (munSelect.value) {
      val = `${munSelect.value}, Marinduque`;
    }
    finalInput.value = val;
    if (preview) {
      preview.textContent = val ? `Selected: ${val}` : 'Select or search your Marinduque location above.';
    }
  };

  const populateBarangays = munName => {
    brgySelect.innerHTML = '<option value="">Select barangay</option>';
    const found = municipalities.find(m => m.name === munName);
    if (!found) return;
    for (const b of found.barangays || []) {
      const opt = document.createElement('option');
      opt.value = b;
      opt.textContent = b;
      brgySelect.appendChild(opt);
    }
  };

  // Populate municipalities
  munSelect.innerHTML = '<option value="">Select municipality</option>';
  for (const m of municipalities) {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = m.name;
    munSelect.appendChild(opt);
  }
  const otherOpt = document.createElement('option');
  otherOpt.value = '__other__';
  otherOpt.textContent = 'Outside Marinduque / Other';
  munSelect.appendChild(otherOpt);

  munSelect.addEventListener('change', () => {
    const isOther = munSelect.value === '__other__';
    if (brgyWrap) brgyWrap.hidden = isOther || !munSelect.value;
    if (customWrap) customWrap.hidden = !isOther;
    brgySelect.required = !isOther && Boolean(munSelect.value);
    customInput.required = isOther;
    if (!isOther) populateBarangays(munSelect.value);
    syncFinal();
  });

  brgySelect.addEventListener('change', syncFinal);
  customInput.addEventListener('input', syncFinal);

  // Live search across all 218 Marinduque barangays
  const hideResults = () => {
    resultsList.innerHTML = '';
    resultsList.hidden = true;
  };

  searchInput?.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    if (!q) return hideResults();
    const matches = flat.filter(item => item.key.includes(q)).slice(0, 8);
    if (!matches.length) {
      resultsList.innerHTML = '<li class="location-empty">No Marinduque barangay matched. Choose "Outside Marinduque / Other" below.</li>';
      resultsList.hidden = false;
      return;
    }
    resultsList.innerHTML = '';
    for (const item of matches) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'location-option';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        munSelect.value = item.municipality;
        if (brgyWrap) brgyWrap.hidden = false;
        if (customWrap) customWrap.hidden = true;
        brgySelect.required = true;
        customInput.required = false;
        populateBarangays(item.municipality);
        brgySelect.value = item.barangay;
        searchInput.value = item.label;
        syncFinal();
        hideResults();
      });
      li.appendChild(btn);
      resultsList.appendChild(li);
    }
    resultsList.hidden = false;
  });

  document.addEventListener('click', event => {
    if (!picker.contains(event.target)) hideResults();
  });

  // Ensure form cannot submit without a chosen location
  const form = picker.closest('form');
  form?.addEventListener('submit', event => {
    syncFinal();
    if (!finalInput.value) {
      event.preventDefault();
      munSelect.focus();
    }
  });
});
