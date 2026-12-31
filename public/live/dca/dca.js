import { Python, reporter } from "/js/python.js";
import { lineChart } from "/js/chart.js";
import { language, t } from "/js/lang.js";

const $ = (id) => document.getElementById(id);
const report = reporter($("status"), $("log"));
const python = new Python(
    { repo: "dca-sp500-strategy", packages: ["numpy", "pandas"], harness: "harness.py" },
    { onProgress: (...step) => report.onProgress(...step), onLog: (line) => report.onLog(line) }
);

const money = (value) => Math.round(value).toLocaleString(language(), { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const percent = (value) => (value / 100).toLocaleString(language(), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace("-", "−");
const options = () => Object.fromEntries(new FormData($("form")));

function fill(body, rows) {
    body.replaceChildren(...rows.map((cells) => {
        const row = document.createElement("tr");
        row.append(...cells.map((text) => Object.assign(document.createElement("td"), { textContent: text })));
        return row;
    }));
}

async function work(text, job) {
    const buttons = [$("run"), $("windows")];
    buttons.forEach((button) => { button.disabled = true; });
    try {
        report.say("Starting …", true);
        await python.start();
        report.say(text, true);
        await job();
        buttons.forEach((button) => { button.disabled = false; });
    } catch (error) {
        report.say(error.message);
        $("run").disabled = false;
    }
}

function showResult(r) {
    $("result").hidden = false;
    $("figures").replaceChildren(...[
        ["Ends at", money(r.final)],
        ["All in on day one", money(r.held_final)],
        ["Return", percent(r.gain)],
        ["Per year", percent(r.cagr)],
        ["Deepest fall", percent(r.worst)]
    ].map(([name, value]) => {
        const group = document.createElement("div");
        group.append(
            Object.assign(document.createElement("dt"), { textContent: t(name) }),
            Object.assign(document.createElement("dd"), { textContent: value })
        );
        return group;
    }));
    lineChart($("value"), {
        title: t("Value of the portfolio"), dates: r.dates, format: money,
        series: [
            { name: t("This strategy"), values: r.portfolio, color: "var(--hi)" },
            { name: t("All in on day one"), values: r.held, color: "var(--ink)", dash: "5 4" }
        ]
    });
    lineChart($("drawdown"), {
        title: t("Below its highest value so far"), dates: r.dates, format: percent, height: 180, zero: true,
        series: [{ name: t("Portfolio"), values: r.drawdown, color: "var(--hi)" }]
    });
    fill($("buys"), r.buys.map(([level, count, amount]) => [level, count, money(amount)]));
}

function showStretches(r) {
    $("stretches").hidden = false;
    lineChart($("cagr"), {
        title: t("Yearly return of a five-year stretch, by its first month"), dates: r.starts, format: percent, height: 220, zero: true,
        series: [{ name: t("Per year"), values: r.cagr, color: "var(--hi)" }]
    });
    fill($("rows"), r.starts.map((start, i) => [start.slice(0, 7), r.ends[i], percent(r.cagr[i])]));
}

// Whatever has been worked out so far is drawn again in the new language
let result, stretches;
document.addEventListener("language", () => {
    if (result) showResult(result);
    if (stretches) showStretches(stretches);
});

$("form").addEventListener("submit", (event) => {
    event.preventDefault();
    work("Running the backtest …", async () => {
        const r = result = await python.call("backtest", options());
        showResult(r);
        const gap = r.final - r.held_final;
        report.say(() => t(gap < 0
            ? "{from} to {to}: {gap} behind buying everything on the first day."
            : "{from} to {to}: {gap} ahead of buying everything on the first day.",
        { from: r.dates[0], to: r.dates.at(-1), gap: money(Math.abs(gap)) }));
    });
});

$("windows").addEventListener("click", () => work("Running a backtest for every stretch. This can take a minute …", async () => {
    const r = stretches = await python.call("windows", options());
    showStretches(r);
    report.say(() => t("{n} stretches: between {low} and {high} per year.",
        { n: r.cagr.length, low: percent(Math.min(...r.cagr)), high: percent(Math.max(...r.cagr)) }));
    $("stretches").scrollIntoView();
}));
