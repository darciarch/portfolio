// Moving between the pages of the site without closing the ones that run Python or Linux. The page the visit began with stays
// where it is, and every other page opens in a frame on top of it, as a whole document of its own. A page marked with
// keep in projects.js only goes out of sight when the visitor leaves it, so coming back to it takes no time; any other
// frame is taken away. In a browser without the Navigation API every link simply loads its page, as links do.
import { projects } from "./projects.js";
import { title } from "./lang.js";

const address = ({ slug }) => `/live/${slug}/`;
const PAGES = new Set(["/home", ...projects.map(address)]);
const KEPT = new Set(projects.filter((project) => project.keep).map(address));
// Each Python, and each Linux, takes a lot of memory, so a phone keeps only the one used last
const tight = (navigator.deviceMemory ?? (matchMedia("(pointer: coarse)").matches ? 4 : 8)) <= 4;

const frame = window.frameElement?.matches(".page-frame") ? window.frameElement : null;
const isPage = (url) => url.origin === location.origin && PAGES.has(url.pathname);

/** Hands every navigation to another page over to go(), whether a link or a script asks for it. */
function catchNavigation(go) {
    navigation.addEventListener("navigate", (event) => {
        const { navigationType: type, destination, hashChange } = event;
        if (!event.cancelable || event.downloadRequest || event.formData || !["push", "replace"].includes(type)) return;
        const url = new URL(destination.url);
        // Inside a frame a jump to another part of the page belongs in the address bar as well
        if (destination.sameDocument && !(frame && hashChange && type === "push")) return;
        if (!frame && !isPage(url)) return;
        event.preventDefault();
        setTimeout(go, 0, url); // once the browser is done with the navigation it was just refused
    });
}

/* In a frame: the page underneath does the work */
function inFrame() {
    catchNavigation((url) => {
        if (isPage(url)) frame.dispatchEvent(new CustomEvent("go", { detail: url.href }));
        else top.location.href = url.href; // other sites do not open inside a frame
    });
    // By then every script of the page has run, so it has its full height
    document.addEventListener("DOMContentLoaded", () => frame.dispatchEvent(new Event("ready")));
    document.addEventListener("language", () => frame.dispatchEvent(new Event("retitled")));
}

/* The page the visit began with */
function underneath() {
    const own = location.pathname;
    const frames = new Map(); // path -> frame
    const scrolled = new Map(); // history entry -> how far down its page was
    let shown = null; // the frame on screen, or null for this page itself
    let entry = history.state?.at; // the entry of the history that is on screen
    // A page that could not be loaded has no document to look into
    const within = (some) => some ? some.contentDocument?.defaultView : window;
    const remember = () => { if (shown) scrolled.set(entry, within(shown)?.scrollY); };
    // The tab has the title of the page on screen, which is another one in another language
    const entitle = () => { document.title = (shown && within(shown)?.document.title) || title(); };
    document.addEventListener("language", entitle);

    /* While it is covered, this page rests like one in a background tab: it draws nothing, and says it is hidden */
    let covered = false;
    const { get: tabHidden } = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
    Object.defineProperty(document, "hidden", { configurable: true, get: () => covered || tabHidden.call(document) });
    const nextFrame = window.requestAnimationFrame.bind(window), dropFrame = window.cancelAnimationFrame.bind(window);
    const parked = new Map(), resumed = new Map();
    let parkedId = 0;
    window.requestAnimationFrame = (step) => {
        if (!covered) return nextFrame(step);
        parked.set(--parkedId, step);
        return parkedId;
    };
    window.cancelAnimationFrame = (id) => { if (!parked.delete(id)) dropFrame(resumed.get(id) ?? id); };
    let playing = [];
    const cover = (on) => {
        if (on === covered) return;
        covered = on;
        document.documentElement.classList.toggle("covered", on);
        document.body.inert = on;
        if (on) {
            playing = [...document.querySelectorAll("video")].filter((video) => !video.paused);
            playing.forEach((video) => video.pause());
        } else {
            resumed.clear();
            for (const [id, step] of parked) resumed.set(id, nextFrame(step));
            parked.clear();
            playing.forEach((video) => video.play().catch(() => {}));
        }
        document.dispatchEvent(new Event("visibilitychange"));
    };

    /** Puts a page on screen: a frame, or null for this page. y is where an entry of the history had been left. */
    function show(next, url, y) {
        const before = shown;
        shown = next;
        if (next !== before) {
            next?.classList.add("shown");
            cover(Boolean(next));
            before?.classList.remove("shown");
        }
        for (const [path, other] of frames) {
            if (other === next || (KEPT.has(path) && !tight && !other.dataset.broken)) continue;
            other.remove();
            frames.delete(path);
        }
        if (next !== before) (next?.contentWindow ?? window).focus();
        const page = within(next);
        entitle();
        if (!page) return;

        const part = url.hash && page.document.getElementById(decodeURIComponent(url.hash.slice(1)));
        if (y !== undefined && !KEPT.has(url.pathname)) {
            const back = () => page.scrollTo({ top: y, behavior: "instant" });
            back();
            // Pictures may still have to make the page long enough
            if (Math.abs(page.scrollY - y) > 1) next?.addEventListener("load", back, { once: true });
        } else if (part) part.scrollIntoView({ behavior: next === before ? "auto" : "instant" });
        else if (!KEPT.has(url.pathname)) page.scrollTo({ top: 0, behavior: next === before ? "auto" : "instant" });
    }

    function open(url, y) {
        const path = url.pathname;
        if (path === own) return show(null, url, y);
        const there = frames.get(path);
        if (there) {
            if (there.dataset.ready) show(there, url, y);
            return; // otherwise it is still on its way, and shows itself
        }
        // This page cannot be closed to make room for another one that is kept, so the new one takes over the whole tab
        if (tight && KEPT.has(own) && KEPT.has(path)) return location.reload();

        const added = Object.assign(document.createElement("iframe"), { className: "page-frame", src: url.href });
        added.allow = "fullscreen; autoplay; clipboard-write";
        frames.set(path, added);
        // Until the new page is ready the old one stays on screen, as when a browser loads a page.
        // It is not shown at all if the visitor has gone somewhere else in the meantime.
        const ready = ({ type }) => {
            if (added.dataset.ready) return;
            added.dataset.ready = "yes";
            if (type === "load") added.dataset.broken = "yes"; // an error page never says that it is ready
            added.title = within(added)?.document.title ?? "";
            if (location.pathname === path) show(added, new URL(location.href), y);
            else if (!KEPT.has(path)) {
                added.remove();
                frames.delete(path);
            }
        };
        added.addEventListener("ready", ready);
        added.addEventListener("load", ready);
        added.addEventListener("retitled", () => {
            added.title = within(added).document.title;
            entitle();
        });
        added.addEventListener("go", ({ detail }) => go(new URL(detail)));
        document.documentElement.append(added);
    }

    function go(url) {
        remember();
        if (url.href !== location.href) {
            entry = Date.now();
            history.pushState({ at: entry }, "", url);
        }
        open(url);
    }

    catchNavigation(go);
    addEventListener("popstate", ({ state }) => {
        remember();
        entry = state?.at;
        const url = new URL(location.href);
        if (url.pathname !== own) open(url, scrolled.get(entry));
        else if (shown) show(null, url, scrollY); // the browser itself puts this page back where the entry left it
    });
}

if (window.navigation) (frame ? inFrame : underneath)();
