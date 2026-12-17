// Runs before the first paint: the last carpet a visitor chose colours every page.
try {
    const saved = localStorage.getItem("carpet");
    if (saved) document.documentElement.dataset.carpet = saved;
} catch { /* storage is blocked: the default carpet stays */ }
