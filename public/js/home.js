import { Loom } from "./loom.js";
import { Traffic } from "./traffic-sim.js";
import { drawDesign } from "./design.js";

const $ = (selector) => document.querySelector(selector);

/* Carpet */
const loom = new Loom($("#loom"));
const yarns = [...document.querySelectorAll(".yarn")];
yarns.forEach((button, i) => button.addEventListener("click", () => {
    loom.yarn = i;
    yarns.forEach((other) => other.setAttribute("aria-pressed", other === button));
}));

const root = document.documentElement;
const dyes = [...document.querySelectorAll(".dye")];
const markDye = () => dyes.forEach((button) =>
    button.setAttribute("aria-pressed", button.value === (root.dataset.carpet || "madder")));
dyes.forEach((button) => button.addEventListener("click", () => {
    root.dataset.carpet = button.value;
    try { localStorage.setItem("carpet", button.value); } catch { /* not remembered, still applied */ }
    markDye();
    loom.dye();
    loom.weave();
    traffic.draw();
}));
markDye();

$("#unpick").addEventListener("click", () => loom.unpick());
$("#save").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(loom.bmp());
    link.download = `darciarch-${loom.columns}x${loom.rows}.bmp`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

/* The shell tour plays by itself while it is on screen, unless the visitor paused it */
const tour = $("#tour");
let wanted = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let onScreen = false;
new IntersectionObserver((entries) => {
    const visible = entries.at(-1).isIntersecting;
    if (visible === onScreen) return;
    onScreen = visible;
    if (visible) {
        if (wanted) tour.play().catch(() => { /* the browser refuses: the controls are there */ });
    } else {
        wanted = !tour.paused;
        tour.pause();
    }
}, { threshold: .3 }).observe(tour);

/* KnotVision: the drawing, and one corner of it as loom points */
const smooth = $("#smooth");
drawDesign(smooth);
const points = $("#points");
const across = 66, down = 54;
points.width = across;
points.height = down;
const pen = points.getContext("2d");
pen.imageSmoothingQuality = "high";
const share = .5;
pen.drawImage(smooth, 0, 0, smooth.width * share, smooth.width * share * down / across, 0, 0, across, down);

/* Traffic */
const traffic = new Traffic($("#network"));

/* Crypto tracker: the price it would show right now */
const price = $("#btc");
const readPrice = async () => {
    if (document.hidden) return;
    try {
        const response = await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT");
        const value = Number((await response.json()).price);
        if (value) price.textContent = `BTC-USDT ${value.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
    } catch { /* the row reads fine without a price */ }
};
readPrice();
setInterval(readPrice, 5000);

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
    const known = new Map([...list.children].map((item) => [item.querySelector("a").textContent, item.querySelector("p")?.textContent]));
    list.replaceChildren(...(await response.json()).map((repo) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = repo.url;
        link.textContent = repo.name;
        const about = document.createElement("p");
        about.textContent = repo.description || known.get(repo.name) || "";
        const facts = document.createElement("p");
        facts.textContent = [repo.language, repo.stars && `${repo.stars} ${repo.stars === 1 ? "star" : "stars"}`, `updated ${ago(repo.pushed)}`]
            .filter(Boolean).join(", ");
        item.append(link, about, facts);
        return item;
    }));
} catch { /* keep the list that came with the page */ }
