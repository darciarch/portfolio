import { Loom, Edge } from "./loom.js";
import { Traffic } from "./traffic-sim.js";
import { drawDesign, SAMPLE_YARNS } from "./design.js";
import { track, pinned, clamp, ease, still, reveal, words, count } from "./scrolly.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const root = document.documentElement;
const moving = !still();
root.classList.toggle("moving", moving);
const yarn = (name) => getComputedStyle(root).getPropertyValue(`--${name}`).trim();

/* The carpet, and weaving into it */
const loom = new Loom($("#loom"), { fill: true });
const yarns = $$(".yarn");
yarns.forEach((button, i) => button.addEventListener("click", () => {
    loom.yarn = i;
    yarns.forEach((other) => other.setAttribute("aria-pressed", other === button));
}));
$("#unpick").addEventListener("click", () => loom.unpick());
$("#save").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(loom.bmp());
    link.download = `darciarch-${loom.columns}x${loom.rows}.bmp`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

/* A thread along the bottom of the bar: how much of the page is behind you.
   The bar steps out of the way only once you have read on down the page for a while, more than half a screen
   without turning back, so a short scroll leaves it where it is. It comes back as soon as you scroll up. */
const bar = $(".bar");
const progress = document.createElement("span");
progress.className = "progress";
bar.append(progress);
const TUCK_AFTER = .6; // of the screen's height, scrolled down in one go
let lastY = scrollY, frameY = scrollY, downFrom = scrollY, goingDown = false, nudged = false;
track(document.body, (rect, height) => {
    progress.style.setProperty("--progress", pinned(rect, height).toFixed(4));
    const y = scrollY;
    goingDown = y > frameY; // read by the scenes after this one, in the same frame
    frameY = y;
    if (nudged) { // the page moved itself back (see KnotVision), which is no reason to show or hide the bar
        nudged = false;
        lastY = y;
        return;
    }
    const moved = y - lastY;
    if (y > 80 && Math.abs(moved) < 8) return; // the wobble of a touchpad decides nothing
    lastY = y;
    if (moved < 0 || y <= 80) {
        downFrom = y;
        bar.classList.remove("tucked");
    } else if (y - downFrom > height * TUCK_AFTER && !bar.querySelector(".menu:not([hidden])")) {
        bar.classList.add("tucked");
    }
});

/* Headlines rise word by word; cards and rows come in as they are reached */
for (const heading of $$(".rise")) {
    if (moving) words(heading);
    reveal(heading);
}
const appear = (elements) => {
    if (!moving) return;
    elements.forEach((element, n) => {
        element.classList.add("reveal");
        element.style.setProperty("--n", n % 4);
        reveal(element);
    });
};
appear($$(".tile"));
appear($$(".skills > div"));
$$(".timeline").forEach((line) => appear([...line.children]));
$$("[data-count]").forEach(count);

/* Overview: a picture for each chapter */
appear($$(".covers > li"));
drawDesign($("#cover-design"));
const coverTraffic = new Traffic($("#cover-traffic"));

/* Markets: many possible futures for one strategy, and buying more the deeper prices fall.
   Both are drawings from a seeded random walk, not results. */
const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const svg = (tag, attributes) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
};
const line = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function futures(canvas) {
    const width = canvas.clientWidth || 300, height = canvas.clientHeight || 300;
    const random = seeded(11);
    const steps = 60, runs = 34;
    const walks = Array.from({ length: runs }, () => {
        let value = 0;
        return Array.from({ length: steps + 1 }, () => {
            const here = value;
            value += .018 + (random() + random() + random() - 1.5) * .07;
            return here;
        });
    });
    const y = (value) => clamp(height * .72 - value * height * .5, 8, height - 8);
    const middle = walks[0].map((_, i) => walks.map((walk) => walk[i]).sort((a, b) => a - b)[runs >> 1]);
    canvas.setAttribute("viewBox", `0 0 ${width} ${height}`);
    canvas.replaceChildren(
        ...walks.map((walk, k) => svg("path", { class: "run", pathLength: 1, style: `--k:${k}`, d: line(walk.map((v, i) => [i / steps * width, y(v)])) })),
        svg("path", { class: "mid", pathLength: 1, style: `--k:${runs}`, d: line(middle.map((v, i) => [i / steps * width, y(v)])) })
    );
}

function dip(canvas) {
    const width = canvas.clientWidth || 300, height = canvas.clientHeight || 200;
    const random = seeded(5);
    const steps = 48;
    const prices = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return 1 + t * .25 - .42 * Math.exp(-(((t - .42) / .16) ** 2)) + (random() - .5) * .05;
    });
    let peak = 0;
    const bars = [];
    prices.forEach((price, i) => {
        peak = Math.max(peak, price);
        if (i % 3 === 1) bars.push([i, (peak - price) / peak]);
    });
    const x = (i) => 14 + i / steps * (width - 28);
    const y = (price) => height * .08 + (1.3 - price) * height * .9;
    const slot = (width - 28) / steps * 3 * .55;
    canvas.setAttribute("viewBox", `0 0 ${width} ${height}`);
    canvas.replaceChildren(
        ...bars.map(([i, drawdown], k) => svg("rect", {
            style: `--k:${k}`, x: (x(i) - slot / 2).toFixed(1), width: slot.toFixed(1),
            y: (height - 10 - (8 + drawdown * height * 1.1)).toFixed(1), height: (8 + drawdown * height * 1.1).toFixed(1), rx: 2
        })),
        svg("path", { class: "price-line", pathLength: 1, d: line(prices.map((price, i) => [x(i), y(price)])) })
    );
}

const drawings = [...$$(".paths").map((canvas) => [canvas, futures]), ...$$(".dip").map((canvas) => [canvas, dip])];
const sketch = () => drawings.forEach(([canvas, draw]) => draw(canvas));
sketch();
drawings.forEach(([canvas]) => reveal(canvas));
let sketched;
addEventListener("resize", () => {
    clearTimeout(sketched);
    sketched = setTimeout(sketch, 200);
});

/* Every chapter: the picture grows into place as it comes up the screen */
if (moving) {
    for (const figure of $$(".grow")) {
        track(figure, (rect, height) => figure.style.setProperty("--g", ease(clamp((height - rect.top) / (height * .7))).toFixed(3)));
    }
}

/* The parts under a picture: the one showing is lit. Given how far along it is, the lines along their tops
   fill up to that point; without it, only the line of the part showing is lit. */
function partsOf(list, select) {
    const buttons = $$(".part", list);
    let current = -1;
    return {
        buttons,
        show(index, fill) {
            if (index !== current) {
                buttons[current]?.removeAttribute("aria-current");
                buttons[index].setAttribute("aria-current", "step");
                current = index;
                select?.(index, buttons[index]);
            }
            buttons.forEach((button, j) => button.style.setProperty("--fill",
                fill === undefined ? Number(j === index) : j < index ? 1 : j > index ? 0 : clamp(fill).toFixed(3)));
        }
    };
}

/* 01: the shell tour plays by itself while it is on screen. The bar along its bottom shows where it is, with a gap
   where each part begins, and can be dragged to any second; the part playing is lit underneath. */
const tour = $("#tour");
const play = $("#play");
const seek = $("#seek");
const clock = $("#tour-time");
const rail = $("#tour-track");
const shellParts = partsOf($("#shell-parts"));
const spans = shellParts.buttons.map((button) => [Number(button.dataset.from), Number(button.dataset.to)]);
let length = spans.at(-1)[1]; // until the video says how long it really is
const minutes = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const measure = () => {
    if (tour.duration) length = tour.duration;
    seek.max = length;
    rail.replaceChildren(...spans.slice(1).map(([from]) => {
        const gap = document.createElement("i");
        gap.style.setProperty("--at", (from / length).toFixed(4));
        return gap;
    }));
    follow();
};
let wanted = moving, onScreen = false, dragging = false;
const resume = () => {
    if (wanted && onScreen && !dragging) tour.play().catch(() => { /* the browser refuses: the button is there */ });
    else tour.pause();
};
const follow = () => {
    const time = tour.currentTime;
    const found = spans.findIndex(([, to]) => time < to);
    const index = found < 0 ? spans.length - 1 : found;
    shellParts.show(index);
    rail.style.setProperty("--p", clamp(time / length).toFixed(4));
    const said = `${minutes(time)} / ${minutes(length)}`;
    if (clock.textContent !== said) {
        clock.textContent = said;
        seek.setAttribute("aria-valuetext", `${minutes(time)}, ${$("b", shellParts.buttons[index]).textContent}`);
    }
    if (!dragging) seek.value = time;
};
let watching = 0;
const following = () => {
    cancelAnimationFrame(watching);
    follow();
    if (!tour.paused) watching = requestAnimationFrame(following);
};
const showPlay = () => {
    play.setAttribute("aria-pressed", !tour.paused);
    $(".sr", play).textContent = tour.paused ? "Play the tour" : "Pause the tour";
};
const toggle = () => {
    wanted = tour.paused;
    if (wanted) tour.play().catch(() => {}); else tour.pause();
};
tour.addEventListener("play", () => { showPlay(); following(); });
tour.addEventListener("pause", showPlay);
tour.addEventListener("seeked", follow);
tour.addEventListener("loadedmetadata", measure);
tour.addEventListener("click", toggle);
play.addEventListener("click", toggle);

// Dragging holds the video still and picks it up again on release, if it was meant to be playing
seek.addEventListener("pointerdown", () => {
    dragging = true;
    tour.pause();
    const release = () => {
        removeEventListener("pointerup", release);
        removeEventListener("pointercancel", release);
        dragging = false;
        resume();
    };
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
});
seek.addEventListener("input", () => {
    tour.currentTime = Number(seek.value);
    follow();
});
// The arrow keys jump five seconds, as in most players: the input's own step is far too fine for that
seek.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[event.key];
    if (!by) return;
    event.preventDefault();
    tour.currentTime = clamp(tour.currentTime + by, 0, length);
});
shellParts.buttons.forEach((button, i) => button.addEventListener("click", () => {
    tour.currentTime = spans[i][0];
    wanted = true;
    resume();
    follow();
}));
measure();
new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    resume();
}, { threshold: .35 }).observe(tour);

/* 02: KnotVision. The design zooms into its corner, the loom's grid appears, a plain resize mixes the colours
   and everything but the mixed points fades, then the points are rewoven with one yarn each. */
const knots = $("#knots");
const board = knots.closest(".board");
const knotsCaption = $("#knots-caption");
const knotsStep = $("#knots-step");
const POINTS = 60, CORNER = 480;
const smooth = Object.assign(document.createElement("canvas"), { width: 960, height: 1440 });
drawDesign(smooth);
const plain = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
const plainPen = plain.getContext("2d", { willReadFrequently: true });
plainPen.imageSmoothingQuality = "high";
plainPen.drawImage(smooth, 0, 0, CORNER, CORNER, 0, 0, POINTS, POINTS);
const snapped = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
// Opaque on the points the plain resize left as one yarn, clear on the mixed ones: the veil pales only the former
const clean = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
{
    const palette = Object.values(SAMPLE_YARNS).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    const image = plainPen.getImageData(0, 0, POINTS, POINTS);
    const data = image.data;
    const mask = new ImageData(POINTS, POINTS);
    for (let i = 0; i < data.length; i += 4) {
        let best = palette[0], distance = Infinity;
        for (const colour of palette) {
            const d = 2 * (data[i] - colour[0]) ** 2 + 4 * (data[i + 1] - colour[1]) ** 2 + 3 * (data[i + 2] - colour[2]) ** 2;
            if (d < distance) { distance = d; best = colour; }
        }
        data.set([...best, 255], i);
        if (distance < 1500) mask.data[i + 3] = 255; // closer than this, the eye cannot tell it from the yarn
    }
    snapped.getContext("2d").putImageData(image, 0, 0);
    clean.getContext("2d").putImageData(mask, 0, 0);
}
const veil = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
const dyeVeil = () => {
    const pen = veil.getContext("2d");
    pen.globalCompositeOperation = "copy";
    pen.drawImage(clean, 0, 0);
    pen.globalCompositeOperation = "source-in";
    pen.fillStyle = yarn("light");
    pen.fillRect(0, 0, POINTS, POINTS);
    pen.globalCompositeOperation = "source-over";
};
dyeVeil();
const CAPTIONS = [
    "A flat design",
    "Top left corner, 60 × 60 points",
    "A plain resize: the mixed points",
    "One yarn per point"
];
let knotsAt = 0, knotsShown = -1, knotsSize = 0;
function paintKnots() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const size = Math.round(knots.clientWidth * ratio);
    if (!size) return;
    if (size !== knotsSize) {
        knots.width = knots.height = knotsSize = size;
        knotsShown = -1;
    }
    if (Math.abs(knotsAt - knotsShown) < .002) return;
    knotsShown = knotsAt;
    // Each stage has its own stretch of the glide, so one change has finished before the next begins
    const at = knotsAt;
    const zoom = ease(clamp((at - .1) / .6));
    const grid = ease(clamp((at - .6) / .35));
    const mixed = ease(clamp((at - 1.1) / .4));
    const pale = ease(clamp((at - 1.5) / .4));
    const woven = clamp((at - 2.1) / .8);
    const span = Math.exp(Math.log(1440) + (Math.log(CORNER) - Math.log(1440)) * zoom);
    const k = size / span;
    const pen = knots.getContext("2d");
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalAlpha = 1;
    pen.fillStyle = yarn("light");
    pen.fillRect(0, 0, size, size);
    pen.setTransform(k, 0, 0, k, 240 * (1 - zoom) * k, 0);
    pen.imageSmoothingEnabled = true;
    pen.drawImage(smooth, 0, 0);
    pen.imageSmoothingEnabled = false;
    if (mixed > 0) {
        pen.globalAlpha = mixed;
        pen.drawImage(plain, 0, 0, CORNER, CORNER);
        pen.globalAlpha = 1;
    }
    const rows = Math.round(woven * POINTS);
    const top = (POINTS - rows) * CORNER / POINTS;
    // The rows not rewoven yet keep the veil, which leaves only the mixed points in full colour
    if (pale > 0 && rows < POINTS) {
        pen.globalAlpha = pale * .72;
        pen.drawImage(veil, 0, 0, POINTS, POINTS - rows, 0, 0, CORNER, top);
        pen.globalAlpha = 1;
    }
    if (woven > 0) {
        if (rows) pen.drawImage(snapped, 0, POINTS - rows, POINTS, rows, 0, top, CORNER, CORNER - top);
        if (rows < POINTS) {
            pen.fillStyle = yarn("accent");
            pen.fillRect(0, top - 2.5 * ratio / k, CORNER, 5 * ratio / k);
        }
    }
    if (grid > 0) {
        pen.globalAlpha = grid * .45;
        pen.strokeStyle = yarn("deep");
        pen.lineWidth = ratio / k;
        pen.beginPath();
        for (let i = 0; i <= POINTS; i++) {
            const at = i * CORNER / POINTS;
            pen.moveTo(at, 0); pen.lineTo(at, CORNER);
            pen.moveTo(0, at); pen.lineTo(CORNER, at);
        }
        pen.stroke();
    }
    if (zoom < 1) {
        pen.globalAlpha = clamp(zoom * 3) * (1 - zoom);
        pen.strokeStyle = yarn("accent");
        pen.lineWidth = 4 * ratio / k;
        pen.strokeRect(0, 0, CORNER, CORNER);
    }
    pen.globalAlpha = 1;
}
new ResizeObserver(paintKnots).observe(knots);

// Each part glides the drawing from where it is to its own stage. Forwards it takes its time, so every change can
// be followed; rewinding to an earlier part is quicker.
const glideLength = (from, to) => to > from ? Math.min(1200 + 1000 * (to - from), 4500) : 600 + 300 * (from - to);
let glide = 0;
const knotsTo = (target) => {
    cancelAnimationFrame(glide);
    if (!moving) {
        knotsAt = target;
        paintKnots();
        return;
    }
    const from = knotsAt, start = performance.now();
    const length = glideLength(from, target);
    const step = (now) => {
        const t = clamp((now - start) / length);
        knotsAt = from + (target - from) * ease(t);
        paintKnots();
        if (t < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
};

// A new part is announced on the board as well as in the list: a ring goes out from its edge and the caption rises in
let announced = false;
const announce = () => {
    if (!moving || !announced) {
        announced = true;
        return;
    }
    const ring = getComputedStyle(board).getPropertyValue("--hi").trim();
    board.animate([
        { outlineStyle: "solid", outlineWidth: "4px", outlineColor: ring, outlineOffset: "0px" },
        { outlineStyle: "solid", outlineWidth: "4px", outlineColor: "transparent", outlineOffset: "18px" }
    ], { duration: 750, easing: "cubic-bezier(.2, .75, .1, 1)" });
    for (const words of [knotsCaption, knotsStep]) {
        words.animate([{ opacity: 0, transform: "translateY(.7em)" }, { opacity: 1, transform: "none" }], { duration: 500, easing: "cubic-bezier(.2, .75, .1, 1)" });
    }
};

/* Scrolling through the pinned stretch moves the tour on, one quarter of it per part. Each time the visitor comes down
   into it from above, every part plays out before the next can come: the scroll cannot get past the end of its
   quarter, nor out of the stretch after the last part, until its glide has ended and the drawing has stood still for
   a moment. Meanwhile the line above the part fills with the time left. Going back up holds nothing, and neither does
   going down again without first going back above the stretch, arriving inside it some other way (a reload that keeps
   the scroll, say), or following a link across it. */
const DWELL = 900; // how long a finished stage stands still before the next part can come, in milliseconds
const knotPin = $("#knot-pin");
const knotParts = partsOf($("#knot-parts"), (i) => {
    knotsCaption.textContent = CAPTIONS[i];
    knotsStep.textContent = `${i + 1} / ${CAPTIONS.length}`;
    knotsTo(i);
    announce();
});
const knotSteps = knotParts.buttons.length;
// After the last part comes half a part's worth of scroll where it stays as it is. Holding the way out pushes the
// scroll back from there, while the tour is still pinned, so the push back never shows.
const knotSlots = knotSteps + .5;
let reached = 0, fromTop = false, wasInside = false, heldFrom = 0, heldUntil = 0, scrollAt = 0, holding = 0;
let travelling = false, travelTimer = 0;
knotParts.show(0, 0);
// The line of the part showing follows the scroll, but while a part is held it fills no faster than the time
const fillKnots = () => {
    const index = Math.min(knotSteps - 1, Math.floor(scrollAt));
    const now = performance.now();
    let fill = scrollAt - index;
    if (index === reached && now < heldUntil) fill = Math.min(fill, (now - heldFrom) / (heldUntil - heldFrom));
    knotParts.show(index, fill);
    if (now < heldUntil) holding = requestAnimationFrame(fillKnots);
};
track(knotPin, (rect, height) => {
    // How far along the tour the scroll is, in parts. It runs on past the last part as the stretch scrolls away,
    // so leaving while the last part still plays is held as well.
    const along = -rect.top / Math.max(1, rect.height - height) * knotSlots;
    let at = clamp(along, 0, knotSteps);
    let index = Math.min(knotSteps - 1, Math.floor(at));
    let inside = rect.top <= 0 && rect.bottom >= height;
    const now = performance.now();
    // Above the stretch, the next way down plays the whole tour again
    if (rect.top > 0) {
        fromTop = true;
        reached = 0;
        heldUntil = 0;
    }
    let first = false;
    if (moving && fromTop && (inside || wasInside) && goingDown && !travelling) {
        const allowed = now < heldUntil ? reached : reached + 1;
        if (Math.floor(along) > allowed && allowed < knotSteps) {
            // Back to just before the end of the part allowed. A little short of it, so rounding cannot tip it over.
            at = allowed + .97;
            index = allowed;
            inside = true;
            nudged = true;
            scrollTo({ top: scrollY + rect.top + (rect.height - height) * at / knotSlots, behavior: "instant" });
            // The next push down starts from here: measured from where it was pushed back from, it would not look
            // like a move down at all, and would slip through
            frameY = scrollY;
        }
        first = index > reached;
    }
    if (!inside && rect.top <= 0) fromTop = false; // out at the bottom: from here on, nothing is a first way down
    wasInside = inside;
    if (first) {
        heldFrom = now;
        heldUntil = now + glideLength(knotsAt, index) + DWELL;
    }
    if (inside) reached = Math.max(reached, index);
    scrollAt = at;
    cancelAnimationFrame(holding);
    fillKnots();
});

// Following a link on this page, or clicking a part, carries the visitor wherever it goes without holding them
const travel = () => {
    travelling = true;
    clearTimeout(travelTimer);
    travelTimer = setTimeout(() => { travelling = false; }, 2500); // for browsers without scrollend
};
// The journey ends a frame after the scroll does, so the stretch still sees where it arrived as part of it
addEventListener("scrollend", () => {
    if (!travelling) return;
    clearTimeout(travelTimer);
    requestAnimationFrame(() => requestAnimationFrame(() => { travelling = false; }));
});
document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href*='#']");
    if (link && link.pathname === location.pathname) travel();
});
knotParts.buttons.forEach((button, i) => button.addEventListener("click", () => {
    travel();
    const top = knotPin.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top + (knotPin.offsetHeight - innerHeight) * (i + .02) / knotSlots });
}));

// Coming back to the page from another one, the drawing starts over if the tour is still to come
addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    if (knotPin.getBoundingClientRect().top > innerHeight) {
        cancelAnimationFrame(glide);
        knotsAt = 0;
        paintKnots();
        knotParts.show(0, 0);
    }
});

/* 03: the traffic simulation points at whichever part was picked last */
const traffic = new Traffic($("#network"));
const trafficParts = partsOf($("#traffic-parts"), (i, button) => {
    traffic.focus = button.dataset.focus;
    traffic.draw();
});
trafficParts.buttons.forEach((button, i) => button.addEventListener("click", () => trafficParts.show(i)));
trafficParts.show(0);
const addTraffic = (kind) => {
    traffic.add(kind);
    $("#add-car").disabled = $("#add-bike").disabled = traffic.vehicles.length >= 40;
};
$("#add-car").addEventListener("click", () => addTraffic("car"));
$("#add-bike").addEventListener("click", () => addTraffic("bike"));

/* 04: the thread runs down the section as you go */
const more = $(".more");
const thread = $(".thread");
if (moving) track(more, (rect, height) => thread.style.setProperty("--p", ease(clamp((height * .8 - rect.top) / (rect.height * .85))).toFixed(4)));

/* Crypto tracker: the price it would show right now, and the last two days */
const price = $("#btc");
const money = (value) => value.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const readPrice = async () => {
    if (document.hidden) return;
    try {
        const response = await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT");
        const value = Number((await response.json()).price);
        if (value) price.textContent = money(value);
    } catch { /* the card reads fine without a price */ }
};
readPrice();
setInterval(readPrice, 5000);
(async () => {
    try {
        const response = await fetch("https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=48");
        const closes = (await response.json()).map((row) => Number(row[4]));
        const low = Math.min(...closes), high = Math.max(...closes);
        $(".spark path").setAttribute("d", line(closes.map((close, i) => [i / (closes.length - 1) * 300, 94 - (close - low) / (high - low || 1) * 84])));
    } catch {
        $("#btc-when").textContent = "Live on the project page";
    }
})();

/* Waybar: the clock, a stopwatch since you opened the page, and workspaces taking turns */
const pad = (n) => String(n).padStart(2, "0");
const opened = Date.now();
const spaces = $$(".spaces i");
let space = 0;
spaces[0].classList.add("on");
setInterval(() => {
    const now = new Date();
    const seconds = Math.floor((Date.now() - opened) / 1000);
    $("#mini-clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    $("#mini-up").textContent = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
    if (moving && seconds % 2 === 0 && !document.hidden) {
        spaces[space].classList.remove("on");
        space = (space + 1) % spaces.length;
        spaces[space].classList.add("on");
    }
}, 1000);

/* 05: the thread down each part of the CV */
for (const timeline of $$(".timeline")) {
    if (moving) track(timeline, (rect, height) => timeline.style.setProperty("--p", clamp((height * .7 - rect.top) / rect.height).toFixed(3)));
}

/* The end of the carpet hangs at the bottom of the page */
const fringe = new Edge($(".fringe"));

/* A new dye from the bar: repaint everything this page draws itself */
document.addEventListener("dye", () => {
    loom.dye();
    loom.weave();
    fringe.dye();
    fringe.draw();
    traffic.draw();
    coverTraffic.draw();
    dyeVeil();
    knotsShown = -1;
    paintKnots();
});

/* Repositories, live from GitHub, with the commits in all of them added up; the list in the page is the fallback */
const list = $("#repos");
const ago = (date) => {
    const days = Math.round((new Date(date) - Date.now()) / 864e5);
    const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
    if (days > -31) return format.format(days, "day");
    if (days > -365) return format.format(Math.round(days / 30.4), "month");
    return format.format(Math.round(days / 365), "year");
};
try {
    const response = await fetch("/api/repos");
    if (!response.ok) throw new Error(response.status);
    const known = new Map([...list.children].map((item) => [$("a", item).textContent, $("p", item)?.textContent]));
    const repos = await response.json();
    list.replaceChildren(...repos.map((repo) => {
        const item = document.createElement("li");
        const link = Object.assign(document.createElement("a"), { href: repo.url, textContent: repo.name });
        const about = Object.assign(document.createElement("p"), { textContent: repo.description || known.get(repo.name) || "" });
        const facts = Object.assign(document.createElement("p"), {
            className: "meta",
            textContent: [repo.language, repo.stars && `${repo.stars} ${repo.stars === 1 ? "star" : "stars"}`, `updated ${ago(repo.pushed)}`]
                .filter(Boolean).join(", ")
        });
        item.append(link, about, facts);
        return item;
    }));
    // The total only shows when every repository could be counted: a partial sum would read as the whole
    if (repos.length && repos.every((repo) => Number.isFinite(repo.commits))) {
        $("#commits").textContent = repos.reduce((sum, repo) => sum + repo.commits, 0).toLocaleString("en");
        $("#repo-count").textContent = repos.length;
        $("#tally").hidden = false;
        count($("#commits"));
    }
} catch { /* keep the list that came with the page */ }
appear([...list.children]);
