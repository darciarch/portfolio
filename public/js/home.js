import { Loom, Edge } from "./loom.js";
import { Traffic } from "./traffic-sim.js";
import { drawDesign, SAMPLE_YARNS } from "./design.js";
import { track, pinned, position, clamp, ease, still, reveal, words, count } from "./scrolly.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const root = document.documentElement;
const moving = !still();
root.classList.toggle("moving", moving);
const narrow = matchMedia("(max-width: 860px)");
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

/* A thread along the bottom of the bar: how much of the page is behind you */
const progress = document.createElement("span");
progress.className = "progress";
$(".bar").append(progress);
track(document.body, (rect, height) => progress.style.setProperty("--progress", pinned(rect, height).toFixed(4)));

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

/* Opening: the carpet sinks back while the about section slides over it */
const hero = $(".hero");
if (moving) track(hero, (rect, height) => hero.style.setProperty("--p", clamp(scrollY / height).toFixed(4)));

/* About: the statement lights up as it is read, then the cards fly past */
const deck = $(".deck");
const deckTrack = $(".deck-track");
const cards = [...deckTrack.children];
const statement = $(".statement");
const statementWords = moving ? words(statement) : [];
const deckRoute = { from: 0, travel: 0, centres: [] };
const measureDeck = () => {
    if (!moving) return;
    const gutter = parseFloat(getComputedStyle($(".deck-head")).paddingLeft);
    deckRoute.from = innerWidth;
    deckRoute.travel = innerWidth + deckTrack.scrollWidth - (innerWidth - gutter);
    deckRoute.centres = cards.map((card) => card.offsetLeft - deckTrack.offsetLeft + card.offsetWidth / 2);
    deck.style.setProperty("--deck-height", `${Math.round(innerHeight * 1.45 + deckRoute.travel * 1.1)}px`);
};
measureDeck();
addEventListener("resize", measureDeck);
document.fonts.ready.then(measureDeck);
if (moving) {
    track(deck, (rect, height) => {
        const past = -rect.top;
        statement.style.setProperty("--lit", (clamp((past + height * .5) / (height * .9)) * (statementWords.length + 3)).toFixed(2));
        const x = deckRoute.from - clamp((past - height * .3) / (deckRoute.travel * 1.1)) * deckRoute.travel;
        deckTrack.style.setProperty("--x", `${x.toFixed(1)}px`);
        cards.forEach((card, i) => {
            const off = (x + deckRoute.centres[i] - innerWidth / 2) / innerWidth;
            card.style.setProperty("--r", `${(off * 13).toFixed(2)}deg`);
            card.style.setProperty("--y", `${(off * off * 130).toFixed(1)}px`);
        });
    });
}

/* Overview: the chapters fan out as they come up */
const fan = $(".fan");
if (moving) track(fan, (rect, height) => fan.style.setProperty("--s", ease(clamp((height - rect.top) / (height * .75))).toFixed(3)));
drawDesign($("#fan-design"));
const fanTraffic = new Traffic($("#fan-traffic"));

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

/* Every chapter: the step nearest the middle of the screen is the one the stage shows */
function story(section, { change, move } = {}) {
    const steps = $$(".step", section);
    let current = -1;
    const select = (index) => {
        if (index === current) return;
        steps[current]?.classList.remove("active");
        current = index;
        steps[current].classList.add("active");
        change?.(current, steps[current]);
    };
    select(0);
    track(section, (rect, height) => {
        const at = position(steps, height * (narrow.matches ? .72 : .55));
        select(Math.round(at));
        move?.(moving ? at : Math.round(at));
    });
}

/* 01: the shell tour jumps to the part each step talks about, and loops it */
const tour = $("#tour");
const play = $("#play");
const ticks = $$(".ticks li");
let segment = [0, 30], tick = 0, wanted = moving, onScreen = false;
const resume = () => {
    if (wanted && onScreen) tour.play().catch(() => { /* the browser refuses: the button is there */ });
    else tour.pause();
};
const watch = () => {
    if (tour.paused) return;
    const [from, to] = segment;
    if (tour.currentTime >= to - .08 || tour.currentTime < from - .25) tour.currentTime = from;
    ticks[tick]?.style.setProperty("--fill", clamp((tour.currentTime - from) / (to - from)).toFixed(3));
    requestAnimationFrame(watch);
};
const showPlay = () => {
    play.setAttribute("aria-pressed", !tour.paused);
    $(".sr", play).textContent = tour.paused ? "Play the tour" : "Pause the tour";
};
tour.addEventListener("play", () => { showPlay(); watch(); });
tour.addEventListener("pause", showPlay);
play.addEventListener("click", () => {
    wanted = tour.paused;
    if (wanted) tour.play().catch(() => {}); else tour.pause();
});
new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    resume();
}, { threshold: .25 }).observe(tour);
story($("#shell-story"), {
    change(i, step) {
        segment = [Number(step.dataset.from), Number(step.dataset.to)];
        tick = i;
        ticks.forEach((other, j) => {
            other.classList.toggle("done", j < i);
            other.style.setProperty("--fill", 0);
        });
        if (Math.abs(tour.currentTime - segment[0]) > .3) tour.currentTime = segment[0];
        resume();
    }
});

/* 02: KnotVision. The design zooms into its corner, the loom's grid appears,
   a plain resize mixes the colours, then the points are rewoven with one yarn each. */
const knots = $("#knots");
const knotsCaption = $("#knots-caption");
const POINTS = 60, CORNER = 480;
const smooth = Object.assign(document.createElement("canvas"), { width: 960, height: 1440 });
drawDesign(smooth);
const plain = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
const plainPen = plain.getContext("2d", { willReadFrequently: true });
plainPen.imageSmoothingQuality = "high";
plainPen.drawImage(smooth, 0, 0, CORNER, CORNER, 0, 0, POINTS, POINTS);
const snapped = Object.assign(document.createElement("canvas"), { width: POINTS, height: POINTS });
{
    const palette = Object.values(SAMPLE_YARNS).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    const image = plainPen.getImageData(0, 0, POINTS, POINTS);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
        let best = palette[0], distance = Infinity;
        for (const colour of palette) {
            const d = 2 * (data[i] - colour[0]) ** 2 + 4 * (data[i + 1] - colour[1]) ** 2 + 3 * (data[i + 2] - colour[2]) ** 2;
            if (d < distance) { distance = d; best = colour; }
        }
        data.set([...best, 255], i);
    }
    snapped.getContext("2d").putImageData(image, 0, 0);
}
const CAPTIONS = [
    "A flat design",
    "Top left corner, 60 × 60 points",
    "A plain resize: mixed colours",
    "One yarn per point",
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
    const at = knotsAt;
    const zoom = ease(clamp((at - .2) / .7));
    const grid = ease(clamp((at - .55) / .4));
    const mixed = ease(clamp((at - 1.45) / .45));
    const woven = clamp((at - 2.3) / .6);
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
    if (woven > 0) {
        const rows = Math.round(woven * POINTS);
        const top = (POINTS - rows) * CORNER / POINTS;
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
story($("#knot-story"), {
    change(i) { knotsCaption.textContent = CAPTIONS[i]; },
    move(at) { knotsAt = at; paintKnots(); }
});

/* 03: the traffic simulation points at whatever the step is about */
const traffic = new Traffic($("#network"));
story($("#traffic-story"), {
    change(i, step) {
        traffic.focus = step.dataset.focus || null;
        traffic.draw();
    }
});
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

/* Dyes: the whole page takes its colours from the carpet */
const dyes = $$(".dye");
const markDye = () => dyes.forEach((button) =>
    button.setAttribute("aria-pressed", button.value === (root.dataset.carpet || "madder")));
let dyeing;
dyes.forEach((button) => button.addEventListener("click", () => {
    root.dataset.carpet = button.value;
    try { localStorage.setItem("carpet", button.value); } catch { /* not remembered, still applied */ }
    root.classList.add("dyeing");
    clearTimeout(dyeing);
    dyeing = setTimeout(() => root.classList.remove("dyeing"), 700);
    markDye();
    loom.dye();
    loom.weave();
    fringe.dye();
    fringe.draw();
    traffic.draw();
    fanTraffic.draw();
    knotsShown = -1;
    paintKnots();
}));
markDye();

/* Repositories, live from GitHub; the list in the page is the fallback */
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
    list.replaceChildren(...(await response.json()).map((repo) => {
        const item = document.createElement("li");
        const link = Object.assign(document.createElement("a"), { href: repo.url, textContent: repo.name });
        const about = Object.assign(document.createElement("p"), { textContent: repo.description || known.get(repo.name) || "" });
        const facts = Object.assign(document.createElement("p"), {
            textContent: [repo.language, repo.stars && `${repo.stars} ${repo.stars === 1 ? "star" : "stars"}`, `updated ${ago(repo.pushed)}`]
                .filter(Boolean).join(", ")
        });
        item.append(link, about, facts);
        return item;
    }));
} catch { /* keep the list that came with the page */ }
appear([...list.children]);
