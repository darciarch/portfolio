// Runs a project's own Python code in the visitor's browser. Started by python.js.
import { PYODIDE, fetchKept, isKept, markKept, forgetKept } from "./pyodide.js";

let python;
// The page translates the text, and fills in its {what} afterwards
const progress = (text, what) => postMessage({ progress: { text, what } });
self.fetch = fetchKept;

/** Tells the page how many bytes have arrived so far, from the network or from the shelf. */
function countDownloads() {
    const download = self.fetch;
    let loaded = 0, told = 0;
    const count = async (copy) => {
        try {
            const reader = copy.body.getReader();
            for (let part = await reader.read(); !part.done; part = await reader.read()) {
                loaded += part.value.length;
                if (performance.now() - told < 80) continue;
                told = performance.now();
                postMessage({ loaded });
            }
        } catch { /* whoever asked for the file gets the same error */ }
    };
    self.fetch = async (...args) => {
        const response = await download(...args);
        if (response.ok && response.body) count(response.clone());
        return response;
    };
}

async function start({ repo, packages, wheels = [], harness, bytes }) {
    if (bytes) countDownloads();
    const kept = await isKept(repo);
    const load = kept ? "Opening {what}" : "Downloading {what}";
    progress(load, "Python");
    const { loadPyodide } = await import(`${PYODIDE}pyodide.mjs`).catch(() => {
        throw new Error("Python could not be downloaded. Check your connection and try again.");
    });
    const log = (line) => postMessage({ log: line });
    try {
        python = await loadPyodide({
            indexURL: PYODIDE,
            stdout: log,
            stderr: log
        });

        progress(load, packages.join(", "));
        await python.loadPackage(wheels.length ? [...packages, "micropip"] : packages);
        if (wheels.length) {
            progress(kept ? load : "Installing {what}", wheels.join(", "));
            await python.pyimport("micropip").install(python.toPy(wheels));
        }
    } catch (error) {
        if (kept) await forgetKept(); // whatever is wrong with the stored files, the next try downloads them afresh
        throw error;
    }

    progress("Fetching {what} from GitHub", repo);
    const [source, setup] = await Promise.all([fetch(`/api/source/${repo}.zip`), fetch(harness)]);
    if (!source.ok) throw new Error("The source could not be fetched from GitHub. Try again in a minute.");
    if (!setup.ok) throw new Error("A file of this page is missing.");
    python.FS.mkdirTree("/repo");
    python.unpackArchive(await source.arrayBuffer(), "zip", { extractDir: "/repo" });
    const folder = python.FS.readdir("/repo").find((name) => !name.startsWith("."));
    python.globals.set("REPO", `/repo/${folder}`);
    python.globals.set("ORIGIN", location.origin);

    progress("Starting");
    await python.runPythonAsync(await setup.text());
    markKept(repo);
}

let ready;
onmessage = async ({ data }) => {
    const { id, start: options, call, args = [] } = data;
    try {
        if (options) {
            ready = start(options);
            await ready;
            return postMessage({ id });
        }
        await ready;
        const result = python.globals.get(call)(...args.map((value) => python.toPy(value ?? undefined)));
        const value = result?.toJs ? result.toJs({ dict_converter: Object.fromEntries, create_pyproxies: false }) : result;
        result?.destroy?.();
        postMessage({ id, value });
    } catch (error) {
        // A Python traceback ends with the line that says what went wrong
        const lines = String(error.message || error).trim().split("\n");
        postMessage({ log: lines.join("\n") });
        postMessage({ id, error: lines.at(-1).replace(/^[\w.]*(?:Error|Exit|Exception): /, "") });
    }
};
