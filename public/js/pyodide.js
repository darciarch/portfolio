// Where Python for the browser comes from, and what Raptor needs on top of it.
export const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";

export const RAPTOR = {
    repo: "Raptor-DCA-Engine",
    packages: ["numpy", "pandas", "jinja2", "markupsafe", "click"],
    wheels: ["flask", "plotly"],
    harness: "/live/raptor/harness.py",
    bytes: 31e6 // roughly what the worker fetches, unpacked; the progress bar counts up to it
};

/* Everything Python downloads stays in this browser's own storage and is read from there on every later visit. The
   ordinary cache is no place to rely on: the browser empties it as it likes, and asks PyPI again after minutes.
   The versions of the libraries therefore stay as they were on the first visit, until PYODIDE moves on: a new
   version there opens a new shelf and clears away the old one. */
const SHELF = `python ${PYODIDE}`;
const KEEPS = [PYODIDE, "https://pypi.org/", "https://files.pythonhosted.org/"];
const download = fetch.bind(globalThis); // py-worker.js puts fetchKept in the place of fetch
const storing = [];
let shelf;
// Without storage, in some private windows for example, everything is simply downloaded
const openShelf = () => shelf ??= (async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith("python ") && name !== SHELF);
    await Promise.all(old.map((name) => caches.delete(name)));
    return caches.open(SHELF);
})().catch(() => null);

/** fetch, except that Python's files come from the shelf once they have been downloaded. */
export async function fetchKept(input, options) {
    const url = new URL(input.url ?? input, location.href).href;
    const method = options?.method ?? input.method ?? "GET";
    // Modules are loaded with import(), which never looks on the shelf
    const keeps = method === "GET" && !url.endsWith(".mjs") && KEEPS.some((start) => url.startsWith(start));
    const files = keeps ? await openShelf() : null;
    const kept = await files?.match(url, { ignoreVary: true });
    if (kept) return kept;
    const response = await download(input, options);
    if (files && response.ok) {
        const stored = files.put(url, response.clone());
        stored.catch(() => {}); // no room left: it is downloaded again next time
        storing.push(stored);
    }
    return response;
}

/** Whether everything a project needs was put on the shelf by an earlier visit. */
export const isKept = async (repo) => Boolean(await (await openShelf())?.match(`/kept/${repo}`));

/** Notes that a project has started, once all of its files are on the shelf. */
export async function markKept(repo) {
    try {
        await Promise.all(storing);
        await (await openShelf())?.put(`/kept/${repo}`, new Response(""));
    } catch { /* not everything could be stored, so the next visit still has something to download */ }
}

/** Empties the shelf, in case something on it is broken. */
export const forgetKept = () => caches.delete(SHELF).catch(() => {});

/** Downloads Raptor's files ahead of time, so that its page has less to wait for. */
export async function warmRaptor() {
    if (await isKept(RAPTOR.repo)) return;
    const get = async (url, from = fetchKept) => {
        const response = await from(url, { priority: "low" });
        if (!response.ok) throw new Error(`${response.status} for ${url}`);
        return response;
    };
    // Only a file that was read to the end is stored
    const keep = async (url) => { await (await get(url)).arrayBuffer(); };

    const packages = async () => {
        const lock = await (await get(`${PYODIDE}pyodide-lock.json`)).json();
        const names = new Set();
        const add = (name) => {
            if (names.has(name)) return;
            names.add(name);
            lock.packages[name].depends.forEach(add);
        };
        [...RAPTOR.packages, "micropip"].forEach(add);
        await Promise.allSettled([...names].map((name) => keep(PYODIDE + lock.packages[name].file_name)));
    };
    const wheel = async (name) => {
        const { urls } = await (await get(`https://pypi.org/pypi/${name}/json`, download)).json();
        await keep(urls.find((file) => file.packagetype === "bdist_wheel").url);
    };

    // A head start only: whatever fails here is fetched again by the page itself
    await Promise.allSettled([
        ...["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip"].map((name) => keep(PYODIDE + name)),
        packages(),
        ...RAPTOR.wheels.map(wheel),
        keep(`/api/source/${RAPTOR.repo}.zip`)
    ]);
}
