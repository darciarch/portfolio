import { Python, reporter } from "/js/python.js";
import { RAPTOR } from "/js/pyodide.js";

const $ = (id) => document.getElementById(id);
const report = reporter($("status"), $("log"));

/* The bar: downloads fill it up to here, starting the app does the rest */
const DOWNLOADS = .85;
let done = 0;
function reach(share) {
    done = Math.max(done, share);
    const percent = Math.round(done * 100);
    $("bar").style.setProperty("--done", done);
    $("bar").setAttribute("aria-valuenow", percent);
    $("percent").textContent = `${percent}%`;
}

const python = new Python(RAPTOR, {
    onLoaded: (bytes) => reach(DOWNLOADS * Math.min(1, bytes / RAPTOR.bytes)),
    onProgress: (text, what) => {
        if (text === "Starting") reach(DOWNLOADS);
        report.onProgress(text, what);
    },
    onLog: (line) => report.onLog(line)
});

/** The service worker that sends the app's requests to this page */
async function connect() {
    const registration = await navigator.serviceWorker.register("/live/raptor/app/sw.js");
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (worker.state !== "activated") {
        await new Promise((resolve) => worker.addEventListener("statechange", () => {
            if (worker.state === "activated") resolve();
        }));
    }
    navigator.serviceWorker.startMessages();
}

navigator.serviceWorker?.addEventListener("message", async ({ data, ports: [port] }) => {
    if (data.who) return port.postMessage(true); // the service worker is looking for this page
    try {
        port.postMessage(await python.call("handle", data.method, data.path, data.type, data.body, data.base));
    } catch (error) {
        port.postMessage({ error: error.message });
    }
});

async function launch() {
    $("retry").hidden = true;
    $("bar").toggleAttribute("data-busy", true);
    done = 0;
    reach(0);
    try {
        report.say("Starting …", true);
        await Promise.all([connect(), python.start()]);
        reach(1);
        $("app").src = "/live/raptor/app/";
        $("app").hidden = false;
        $("before").hidden = true;
    } catch (error) {
        report.say(error.message);
        $("bar").toggleAttribute("data-busy", false);
        $("retry").hidden = false;
    }
}

$("retry").addEventListener("click", launch);
if ("serviceWorker" in navigator) launch();
else report.say("This browser blocks service workers here, for example in a private window. Raptor needs one.");
