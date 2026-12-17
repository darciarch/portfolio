import { Python, reporter } from "/js/python.js";
import { lineChart } from "/js/chart.js";

const $ = (id) => document.getElementById(id);
const report = reporter($("status"), $("log"));
const python = new Python(
    { repo: "dca-sp500-strategy", packages: ["numpy", "pandas"], harness: "harness.py" },
    { onProgress: (text) => report.onProgress(text), onLog: (line) => report.onLog(line) }
);

const money = (value) => `$${Math.round(value).toLocaleString("en")}`;
const percent = (value) => `${value.toFixed(1)}%`.replace("-", "−");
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

$("form").addEventListener("submit", (event) => {
    event.preventDefault();
    work("Running the backtest …", async () => {
        const r = await python.call("backtest", options());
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
                Object.assign(document.createElement("dt"), { textContent: name }),
                Object.assign(document.createElement("dd"), { textContent: value })
            );
            return group;
        }));
        lineChart($("value"), {
            title: "Value of the portfolio", dates: r.dates, format: money,
            series: [
                { name: "This strategy", values: r.portfolio, color: "var(--hi)" },
                { name: "All in on day one", values: r.held, color: "var(--ink)", dash: "5 4" }
            ]
        });
        lineChart($("drawdown"), {
            title: "Below its highest value so far", dates: r.dates, format: percent, height: 180, zero: true,
            series: [{ name: "Portfolio", values: r.drawdown, color: "var(--hi)" }]
        });
        fill($("buys"), r.buys.map(([level, count, amount]) => [level, count, money(amount)]));
        const gap = r.final - r.held_final;
        report.say(`${r.dates[0]} to ${r.dates.at(-1)}: ${money(Math.abs(gap))} ${gap < 0 ? "behind" : "ahead of"} buying everything on the first day.`);
    });
});

$("windows").addEventListener("click", () => work("Running a backtest for every stretch. This can take a minute …", async () => {
    const r = await python.call("windows", options());
    $("stretches").hidden = false;
    lineChart($("cagr"), {
        title: "Yearly return of a five-year stretch, by its first month", dates: r.starts, format: percent, height: 220, zero: true,
        series: [{ name: "Per year", values: r.cagr, color: "var(--hi)" }]
    });
    fill($("rows"), r.starts.map((start, i) => [start.slice(0, 7), r.ends[i], percent(r.cagr[i])]));
    report.say(`${r.cagr.length} stretches: between ${percent(Math.min(...r.cagr))} and ${percent(Math.max(...r.cagr))} per year.`);
    $("stretches").scrollIntoView();
}));
