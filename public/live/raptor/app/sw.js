// Everything under /live/raptor/app/ is answered by the Flask app that runs in the page
// /live/raptor/. This service worker carries the requests there and the answers back.

const BASE = "/live/raptor/app";
const HOST = "/live/raptor/";

// The app uses addresses from the root of its own server; move them below BASE
const ROUTES = /(["'`])\/(run|run_history|report|fullscreen|lockdown|static|api|config|strategy_params|shutdown)(?=["'`/?$])/g;
const ROOT = /(location\.href\s*=\s*)(["'])\/\2/g;

addEventListener("install", () => skipWaiting());
addEventListener("activate", (event) => event.waitUntil(clients.claim()));
addEventListener("fetch", (event) => {
    const url = new URL(event.request.url);
    if (url.origin === location.origin && url.pathname.startsWith(`${BASE}/`) && url.pathname !== `${BASE}/sw.js`) {
        event.respondWith(answer(event.request, url));
    }
});

/** The page that runs Raptor. Addresses do not tell which one it is, because pages.js changes the address of the tab
    without leaving the page in it. So every window is asked, the visible ones first, and only Raptor answers. */
async function findHost() {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const ask = (client) => new Promise((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => resolve(client);
        client.postMessage({ who: true }, [port2]);
    });
    const first = (some) => Promise.race([...some.map(ask), new Promise((resolve) => setTimeout(resolve, 1000))]);
    return await first(windows.filter((client) => client.visibilityState === "visible")) ?? first(windows);
}

async function answer(request, url) {
    const host = await findHost();
    if (!host) {
        return page(`Raptor is not running. <a href="${HOST}" target="_top">Start it</a>`, 503);
    }

    const body = ["GET", "HEAD"].includes(request.method) ? null : new Uint8Array(await request.arrayBuffer());
    const { port1, port2 } = new MessageChannel();
    const reply = new Promise((resolve) => { port1.onmessage = ({ data }) => resolve(data); });
    host.postMessage({
        method: request.method,
        path: (url.pathname.slice(BASE.length) || "/") + url.search,
        type: request.headers.get("Content-Type"),
        body,
        base: `${url.origin}${BASE}/`
    }, [port2]);
    const result = await reply;
    if (result.error) return page(`Raptor stopped with an error: ${escape(result.error)}`, 500);
    if (result.location) return Response.redirect(new URL(result.location, url), 302);

    let content = result.body;
    if (/html|javascript/.test(result.type)) {
        content = new TextDecoder().decode(content).replace(ROUTES, `$1${BASE}/$2`).replace(ROOT, `$1$2${BASE}/$2`);
    }
    return new Response(content, { status: result.status, headers: { "Content-Type": result.type } });
}

const escape = (text) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt()};`);
const page = (message, status) => new Response(
    `<!DOCTYPE html><meta charset="utf-8"><title>Raptor</title><body style="font:17px/1.5 system-ui;padding:32px;background:#111;color:#eee"><p>${message}</p><style>a{color:inherit}</style>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } }
);
