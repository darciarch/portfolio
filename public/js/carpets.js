// Runs before the first paint: the carpet that a visitor chose last colours every page, and the language stays as well.
try {
    const root = document.documentElement;
    const carpet = localStorage.getItem("carpet");
    if (carpet) root.dataset.carpet = carpet;
    if (localStorage.getItem("language") === "de") {
        root.lang = "de";
        // The page comes in English, and lang.js puts it into German. It stays out of sight until then, so that nobody sees
        // the text change, but not for longer than this, should the script never arrive.
        root.classList.add("translating");
        setTimeout(() => root.classList.remove("translating"), 2000);
    }
} catch { /* storage is blocked: the default carpet and English stay */ }
