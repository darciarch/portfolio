import { language, t, write } from "/js/lang.js";

const $ = (id) => document.getElementById(id);
const say = (text) => write($("status"), () => t(text));
const API = "https://data-api.binance.vision/api/v3/ticker/price?symbol=";
const EVERY = 2500;

let timer, pair, seen = [];

for (const name of ["BTC-USDT", "ETH-USDT", "SOL-USDT", "ETH-BTC", "BTC-TRY"]) {
    const button = document.createElement("button");
    button.className = "button quiet";
    button.textContent = name;
    button.addEventListener("click", () => follow(name));
    $("quick").append(button);
}

$("form").addEventListener("submit", (event) => {
    event.preventDefault();
    follow($("pair").value);
});

function follow(text) {
    const name = text.trim().toUpperCase().replace(/[\s/_]+/, "-");
    if (!/^[A-Z0-9]+-[A-Z0-9]+$/.test(name)) {
        say("Write the pair with a dash, like BTC-USDT.");
        return;
    }
    pair = name;
    seen = [];
    $("pair").value = $("symbol").textContent = name;
    write($("price"), () => "…");
    say("");
    $("line").replaceChildren();
    clearTimeout(timer);
    track(name);
}

async function track(name) {
    if (!document.hidden) {
        try {
            const response = await fetch(API + name.replace("-", ""));
            if (name !== pair) return;
            if (response.status === 400) {
                write($("price"), () => "");
                write($("status"), () => t("Binance has no pair called {name}. Try USDT instead of USD.", { name }));
                return;
            }
            if (!response.ok) throw new Error(response.status);
            const price = Number((await response.json()).price);
            if (name !== pair) return;
            seen = [...seen, price].slice(-240);
            show(price, name.split("-")[1]);
        } catch {
            if (name !== pair) return;
            say("No answer from Binance. Trying again.");
        }
    }
    timer = setTimeout(track, EVERY, name);
}

const money = (price) => price.toLocaleString(language(), price >= 1
    ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
    : { maximumSignificantDigits: 5 });

function show(price, currency) {
    write($("price"), () => `${money(price)} ${/^USD/.test(currency) ? "$" : currency}`);
    const first = seen[0];
    const change = (price / first - 1) * 100;
    if (seen.length < 2) return say("Collecting prices …");

    const low = Math.min(...seen), high = Math.max(...seen);
    write($("status"), () => t(change < 0
        ? "Down {change}% since you opened it, between {low} and {high}."
        : "Up {change}% since you opened it, between {low} and {high}.", {
        change: Math.abs(change).toLocaleString(language(), { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
        low: money(low), high: money(high)
    }));
    const points = seen.map((value, i) =>
        `${(i / (seen.length - 1) * 1000).toFixed(1)},${(high === low ? 60 : 8 + (high - value) / (high - low) * 104).toFixed(1)}`);
    $("line").innerHTML = `<svg viewBox="0 0 1000 120" height="140" preserveAspectRatio="none" role="img" aria-label="${t("Prices since you opened the page")}"><polyline points="${points.join(" ")}" fill="none" stroke="var(--hi)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

follow("BTC-USDT");
