// Everything on the home page that moves with the scroll runs through this one loop:
// a scene reads where its element is, once per frame, and only while it is near the screen.

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
/** True when the visitor asked for less motion: scenes then show their end state. */
export const still = () => reduce.matches;

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const ease = (t) => t * t * (3 - 2 * t);

const scenes = [];
let queued = false;

const near = new IntersectionObserver((entries) => {
    for (const entry of entries) {
        for (const scene of scenes) if (scene.element === entry.target) scene.live = entry.isIntersecting;
    }
    queue();
}, { rootMargin: "40% 0px" });

/** Calls update(rect, viewport height) on every frame the element is on or near the screen. */
export function track(element, update) {
    scenes.push({ element, update, live: false });
    near.observe(element);
}

/** How far a tall section has scrolled past its sticky child: 0 when it reaches the top, 1 when it leaves. */
export const pinned = (rect, height) => clamp(-rect.top / Math.max(1, rect.height - height));

function frame() {
    queued = false;
    const height = innerHeight;
    for (const scene of scenes) if (scene.live) scene.update(scene.element.getBoundingClientRect(), height);
}

export function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
}
addEventListener("scroll", queue, { passive: true });
addEventListener("resize", queue);
reduce.addEventListener("change", queue);

/* Things that play as they come into view, and play again whenever they come back up from below the screen */

// Out of sight below the screen means the visitor went back up past it: the next time down, it plays again
const below = (entry) => !entry.isIntersecting && entry.boundingClientRect.top > 0;

const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("seen");
        entry.target.dispatchEvent(new Event("seen"));
    }
}, { rootMargin: "0px 0px -12% 0px", threshold: .1 });
// Only once the whole element is out of sight, so nothing vanishes while it can still be seen
const gone = new IntersectionObserver((entries) => {
    for (const entry of entries) if (below(entry)) entry.target.classList.remove("seen");
});

/** Adds the class "seen" (and fires a "seen" event) when the element scrolls into view, and takes it away again once
    the element is out of sight below the screen. */
export const reveal = (element) => {
    seen.observe(element);
    gone.observe(element);
};

/** Wraps every word in a span, so headlines can rise word by word and statements light up as they are read. */
export function words(element) {
    const walk = (node) => {
        for (const child of [...node.childNodes]) {
            if (child.nodeType === Node.ELEMENT_NODE) { walk(child); continue; }
            if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
            const parts = child.textContent.split(/(\s+)/);
            child.replaceWith(...parts.map((part) => {
                if (!part.trim()) return document.createTextNode(part);
                const word = document.createElement("span");
                word.className = "word";
                word.append(Object.assign(document.createElement("span"), { textContent: part }));
                return word;
            }));
        }
    };
    walk(element);
    const list = [...element.querySelectorAll(".word")];
    list.forEach((word, i) => word.style.setProperty("--i", i));
    return list;
}

/** Counts a number up from zero once all of it is in view, keeping its separators and decimals, and again each time
    it comes back up from below the screen.
    It waits for the whole number rather than for reveal(), whose margin leaves out the bottom of the screen:
    a number pinned down there would otherwise stay at zero. */
export function count(element) {
    const target = Number(element.textContent.replace(/,/g, ""));
    if (!Number.isFinite(target) || still()) return;
    const decimals = (element.textContent.split(".")[1] || "").length;
    const write = (value) => {
        element.textContent = value.toLocaleString("en", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    };
    let counted = false, frame = 0;
    write(0);
    new IntersectionObserver(([entry]) => {
        if (below(entry)) {
            counted = false;
            cancelAnimationFrame(frame);
            write(0);
        }
        if (counted || entry.intersectionRatio < .99) return;
        counted = true;
        const start = performance.now();
        const step = (now) => {
            const t = clamp((now - start) / 1400);
            write(target * (1 - (1 - t) ** 3));
            if (t < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    }, { threshold: [0, 1] }).observe(element);
}
