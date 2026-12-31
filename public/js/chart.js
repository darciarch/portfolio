// A small line chart: one axis, a crosshair that reads out every series, and a legend
// when there is more than one line.

import { language } from "./lang.js";

const SVG = "http://www.w3.org/2000/svg";
const make = (name, attributes = {}, text) => {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
};

function ticks(low, high, count) {
    const raw = (high - low) / count;
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw);
    const list = [];
    for (let value = Math.ceil(low / step) * step; value <= high + step * 1e-6; value += step) list.push(Math.abs(value) < step * 1e-6 ? 0 : value);
    return list;
}

/** Fills `figure` with a chart. series: [{ name, values, color, dash }], dates: ISO strings. */
export function lineChart(figure, { title, dates, series, format, height = 300, zero = false }) {
    const heading = document.createElement("h2");
    heading.textContent = title;
    const plot = document.createElement("div");
    plot.className = "plot";
    const svg = make("svg", { role: "img", "aria-label": title });
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    plot.append(svg, tip);
    figure.replaceChildren(heading);

    if (series.length > 1) {
        const legend = document.createElement("ul");
        legend.className = "legend";
        for (const { name, color, dash } of series) {
            const item = document.createElement("li");
            const key = make("svg", { viewBox: "0 0 26 10", "aria-hidden": "true" });
            key.append(make("path", { d: "M1 5H25", stroke: color, "stroke-width": 3, "stroke-dasharray": dash ?? "" }));
            item.append(key, name);
            legend.append(item);
        }
        figure.append(legend);
    }
    figure.append(plot);

    const times = dates.map((date) => Date.parse(date));
    const all = series.flatMap(({ values }) => values);
    let low = Math.min(...all), high = Math.max(...all);
    if (zero) { low = Math.min(0, low); high = Math.max(0, high); }
    if (low === high) { low -= 1; high += 1; }
    const room = (high - low) * .06;
    if (low !== 0) low -= room;
    if (high !== 0) high += room;

    let x, y, width, cross, dots;
    const top = 8, bottom = 26, left = 62, right = 10;
    const draw = () => {
        width = plot.clientWidth;
        if (!width) return;
        x = (time) => left + (time - times[0]) / (times.at(-1) - times[0] || 1) * (width - left - right);
        y = (value) => top + (high - value) / (high - low) * (height - top - bottom);
        svg.setAttribute("height", height);
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        svg.replaceChildren();

        for (const value of ticks(low, high, 4)) {
            svg.append(
                make("line", { class: "grid", x1: left, x2: width - right, y1: y(value), y2: y(value) }),
                make("text", { x: left - 10, y: y(value) + 4, "text-anchor": "end" }, format(value, true))
            );
        }
        const first = new Date(times[0]).getUTCFullYear(), last = new Date(times.at(-1)).getUTCFullYear();
        const every = Math.max(1, Math.ceil((last - first) / Math.max(2, Math.floor((width - left) / 80))));
        for (let year = first + 1; year <= last; year += every) {
            const at = x(Date.UTC(year, 0, 1));
            if (at < width - right - 14) svg.append(make("text", { x: at, y: height - 6, "text-anchor": "middle" }, year));
        }

        for (const { values, color, dash } of series) {
            const d = values.map((value, i) => `${i ? "L" : "M"}${x(times[i]).toFixed(1)} ${y(value).toFixed(1)}`).join("");
            svg.append(make("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-dasharray": dash ?? "" }));
        }
        cross = make("line", { class: "cross", y1: top, y2: height - bottom, visibility: "hidden" });
        dots = series.map(({ color }) => make("circle", { r: 5, fill: color, stroke: "var(--bg)", "stroke-width": 2, visibility: "hidden" }));
        svg.append(cross, ...dots);
    };

    const point = (event) => {
        if (!width) return;
        const time = times[0] + (event.clientX - svg.getBoundingClientRect().left - left) / (width - left - right) * (times.at(-1) - times[0]);
        let i = times.findIndex((value) => value >= time);
        if (i < 0) i = times.length - 1;
        if (i > 0 && time - times[i - 1] < times[i] - time) i--;
        const at = x(times[i]);
        cross.setAttribute("x1", at);
        cross.setAttribute("x2", at);
        cross.setAttribute("visibility", "visible");
        dots.forEach((dot, n) => {
            dot.setAttribute("cx", at);
            dot.setAttribute("cy", y(series[n].values[i]));
            dot.setAttribute("visibility", "visible");
        });
        tip.replaceChildren(new Date(times[i]).toLocaleDateString(language(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }));
        for (const { name, values } of series) {
            const value = document.createElement("b");
            value.textContent = format(values[i]);
            tip.append(document.createElement("br"), `${name} `, value);
        }
        tip.hidden = false;
        const side = at + tip.offsetWidth + 24 > width ? at - tip.offsetWidth - 12 : at + 12;
        tip.style.transform = `translate(${Math.max(0, side)}px, 8px)`;
    };
    const leave = () => {
        tip.hidden = true;
        for (const mark of [cross, ...(dots ?? [])]) mark?.setAttribute("visibility", "hidden");
    };
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointerleave", leave);
    new ResizeObserver(draw).observe(plot);
}
