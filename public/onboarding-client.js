window.addEventListener('DOMContentLoaded', async () => {
  const picker = document.querySelector('[data-location-picker]');
  if (!picker) return;

  const searchInput = picker.querySelector('[data-loc-search]');
  const resultsList = picker.querySelector('[data-loc-results]');
  const munSelect = picker.querySelector('[data-loc-mun]');
  const brgySelect = picker.querySelector('[data-loc-brgy]');
  const brgyWrap = picker.querySelector('[data-loc-brgy-wrap]');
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
    // ignore fetch error
  }

  const syncFinal = () => {
    let val = '';
    if (munSelect.value && brgySelect.value) {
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

  munSelect.innerHTML = '<option value="">Select municipality</option>';
  for (const m of municipalities) {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = m.name;
    munSelect.appendChild(opt);
  }

  munSelect.addEventListener('change', () => {
    if (brgyWrap) brgyWrap.hidden = !munSelect.value;
    brgySelect.required = Boolean(munSelect.value);
    populateBarangays(munSelect.value);
    syncFinal();
  });

  brgySelect.addEventListener('change', syncFinal);

  const hideResults = () => {
    resultsList.innerHTML = '';
    resultsList.hidden = true;
  };

  searchInput?.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    if (!q) return hideResults();
    const matches = flat.filter(item => item.key.includes(q)).slice(0, 8);
    if (!matches.length) {
      resultsList.innerHTML = '<li class="location-empty">No matching Marinduque barangay found.</li>';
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
        brgySelect.required = true;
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

  const form = picker.closest('form');
  form?.addEventListener('submit', event => {
    syncFinal();
    if (!finalInput.value) {
      event.preventDefault();
      munSelect.focus();
    }
  });
});
