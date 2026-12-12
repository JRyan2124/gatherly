window.addEventListener('DOMContentLoaded', () => {
  // Dynamic time-based greeting using local browser clock
  const greetEl = document.querySelector('[data-live-greeting]');
  if (greetEl) {
    const hour = new Date().getHours();
    const first = greetEl.dataset.firstName || 'there';
    const prefix = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    greetEl.textContent = `${prefix}, ${first}`;
  }

  // Live event countdown (only active when admin has configured an actual event date)
  const cd = document.querySelector('[data-countdown-target]');
  if (cd) {
    const targetMs = Date.parse(cd.dataset.countdownTarget);
    if (Number.isFinite(targetMs)) {
      const dEl = cd.querySelector('[data-cd-days]');
      const hEl = cd.querySelector('[data-cd-hours]');
      const mEl = cd.querySelector('[data-cd-mins]');
      const sEl = cd.querySelector('[data-cd-secs]');
      const pad = n => String(Math.max(0, Math.floor(n))).padStart(2, '0');
      const tick = () => {
        const diff = Math.max(0, targetMs - Date.now());
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        if (dEl) dEl.textContent = pad(days);
        if (hEl) hEl.textContent = pad(hours);
        if (mEl) mEl.textContent = pad(mins);
        if (sEl) sEl.textContent = pad(secs);
      };
      tick();
      setInterval(tick, 1000);
    }
  }
});
