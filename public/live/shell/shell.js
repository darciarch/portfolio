import { projects } from "/js/projects.js";
import { paint, palette, scenes } from "./wallpaper.js";

const $ = (id) => document.getElementById(id);
const make = (tag, properties = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...children);
    return element;
};
const glyph = (code) => String.fromCodePoint(code);
const ICON = {
    light: [0xF00DE, 0xF00DF, 0xF00E0], sound: [0xF075F, 0xF057F, 0xF0580, 0xF057E], bell: 0xF009A, rings: 0xF116B, quiet: 0xF009B,
    battery: [0xF008E, 0xF007A, 0xF007B, 0xF007C, 0xF007D, 0xF007E, 0xF007F, 0xF0080, 0xF0081, 0xF0082, 0xF0079], charging: 0xF0084,
    left: 0xF0141, right: 0xF0142
};
const pick = (list, share) => list[Math.min(list.length - 1, Math.floor(share * list.length))];
const screen = $("screen");

/* Wallpaper and colours */

const wallpapers = scenes.map((scene) => {
    const canvas = make("canvas", { width: 1120, height: 700 });
    paint(canvas, scene);
    return { name: scene.name, scene, image: canvas };
});
let current = wallpapers[0];

function cover(canvas, image) {
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    canvas.getContext("2d").drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
}
function hang() {
    const canvas = $("wallpaper");
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = screen.clientWidth * ratio;
    canvas.height = screen.clientHeight * ratio;
    if (current.scene) paint(canvas, current.scene);
    else cover(canvas, current.image);
}
function choose(wallpaper, announce = true) {
    current = wallpaper;
    hang();
    for (const [name, value] of Object.entries(palette(wallpaper.image))) screen.style.setProperty(`--s-${name}`, value);
    cover($("thumb"), wallpaper.image);
    showCards();
    if (announce) notify("New wallpaper", `${wallpaper.name}. The shell took its colours from it.`);
}
new ResizeObserver(hang).observe(screen);

function showCards() {
    $("cards").replaceChildren(...wallpapers.map((wallpaper) => {
        const thumb = make("canvas", { width: 560, height: 350 });
        cover(thumb, wallpaper.image);
        const button = make("button", { ariaLabel: wallpaper.name, ariaPressed: String(wallpaper === current) }, thumb);
        button.addEventListener("click", () => wallpaper === current ? closePicker() : choose(wallpaper));
        return button;
    }));
    $("cardname").textContent = current.name;
}
function openPicker() {
    open(null);
    $("picker").hidden = false;
    $("cards").querySelector("[aria-pressed=true]").focus();
}
function closePicker() { $("picker").hidden = true; }
$("openpicker").addEventListener("click", openPicker);
$("picker").addEventListener("click", (event) => {
    if (event.target === $("picker") || event.target === $("cards")) closePicker();
});
$("own").addEventListener("change", async () => {
    const [file] = $("own").files;
    if (!file) return;
    try {
        const picture = await createImageBitmap(file);
        const image = make("canvas", { width: 1920, height: 1200 });
        cover(image, picture);
        const wallpaper = { name: file.name.replace(/\.\w+$/, ""), image };
        wallpapers.push(wallpaper);
        choose(wallpaper);
    } catch {
        $("cardname").textContent = "This file could not be read as a picture.";
    }
});

/* Panels: one at a time */

let panel = null;
function open(name) {
    panel = panel === name ? null : name;
    for (const section of document.querySelectorAll(".panel")) section.hidden = section.id !== panel;
    for (const button of document.querySelectorAll("[data-panel]")) button.setAttribute("aria-expanded", button.dataset.panel === panel);
    if (panel === "time") { month = 0; drawMonth(); loadWeather(); }
    if (panel === "map") drawMap();
    if (panel === "notes") { unread = 0; drawNotes(); }
}
for (const button of document.querySelectorAll("[data-panel]")) button.addEventListener("click", () => open(button.dataset.panel));
addEventListener("pointerdown", (event) => {
    if (panel && !event.target.closest(".panel, .top")) open(null);
});
addEventListener("keydown", (event) => {
    if (event.key === "Escape") { closePicker(); if (panel) open(null); }
    if (!$("picker").hidden && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
        const step = event.key === "ArrowLeft" ? -1 : 1;
        choose(wallpapers[(wallpapers.indexOf(current) + step + wallpapers.length) % wallpapers.length], false);
        $("cards").querySelector("[aria-pressed=true]").focus();
    }
});

/* Workspaces and windows */

const SPACES = 10, SHOWN = 7;
let space = 1;

function terminal() {
    const output = make("div");
    const input = make("input", { ariaLabel: "Command", autocapitalize: "off", autocomplete: "off", spellcheck: false });
    const form = make("form", {}, make("span", { className: "prompt", textContent: "~ ❯" }), input);
    const inside = make("div", { className: "inside terminal" }, output, form);
    const print = (text) => output.append(`${text}\n`);
    const commands = {
        help: () => "projects          list what runs on this site\nopen <number>     go to a project\nwallpaper         change the wallpaper\nmap               show every workspace\nweather           time and weather\ninstall           how to get the real shell\nclear             empty this window",
        projects: () => projects.map(({ name }, i) => `${i + 1}  ${name}`).join("\n"),
        open: (target) => {
            const project = projects[target - 1] ?? projects.find(({ slug }) => slug === target);
            if (!project) return "Give a number from `projects`, like: open 2";
            location.href = `/live/${project.slug}/`;
            return `Opening ${project.name}`;
        },
        wallpaper: () => { openPicker(); },
        map: () => { if (panel !== "map") open("map"); },
        weather: () => { if (panel !== "time") open("time"); },
        install: () => "git clone https://github.com/darciarch/darciarch-quickshell-dotfiles\ncd darciarch-quickshell-dotfiles\n./installation/install.sh"
    };
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const line = input.value.trim();
        input.value = "";
        if (line === "clear") return output.replaceChildren();
        print(`~ ❯ ${line}`);
        const [name, ...rest] = line.split(/\s+/);
        if (name) {
            const answer = Object.hasOwn(commands, name) ? commands[name](rest.join(" ")) : `${name}: not found. Try: help`;
            if (answer) print(answer);
        }
        inside.scrollTop = inside.scrollHeight;
    });
    inside.addEventListener("click", () => { if (!getSelection().toString()) input.focus(); });
    print("Type help to see what this terminal can do.");
    return inside;
}

const readme = () => {
    const inside = make("div", { className: "inside read" });
    inside.innerHTML = `
        <h2>My desktop shell, in a browser</h2>
        <p>The real one is written in QML and runs on Hyprland. This page rebuilds its bar, five of its panels and the way it finds its colours.</p>
        <ul>
            <li>Click the <b>clock</b> for the calendar and the weather where you are.</li>
            <li>Scroll on the <b>brightness</b> and <b>volume</b> icons, and watch the line under the bar.</li>
            <li>Change the <b>wallpaper</b>, or use your own picture: the shell recolours itself with the same calculation as the original.</li>
            <li>Right click a <b>workspace number</b> for the map. Workspace 2 plays a recording of the real shell.</li>
        </ul>
        <p><a href="https://github.com/darciarch/darciarch-quickshell-dotfiles">Install it from GitHub</a></p>`;
    return inside;
};
const tour = () => make("video", { src: "/video/shell-tour.mp4", poster: "/img/shell-hero.webp", controls: true, muted: true, loop: true, playsInline: true, preload: "none" });

const windows = { 1: [["README.md", readme()], ["kitty", terminal()]], 2: [["mpv", tour()]] };

for (let n = 1; n <= SHOWN; n++) {
    const button = make("button", { ariaLabel: `Workspace ${n}` }, make("span", { textContent: n }));
    button.addEventListener("click", () => n === space ? open("map") : go(n));
    button.addEventListener("contextmenu", (event) => { event.preventDefault(); if (panel !== "map") open("map"); });
    $("spaces").append(button);
}
$("spaces").addEventListener("wheel", (event) => {
    event.preventDefault();
    const used = Object.keys(windows).map(Number);
    const next = event.deltaY > 0 ? used.find((n) => n > space) ?? used[0] : used.findLast((n) => n < space) ?? used.at(-1);
    if (next !== space) go(next);
}, { passive: false });

function go(n) {
    space = n;
    document.querySelector(".windows video")?.pause();
    const here = windows[n] ?? [];
    $("windows").replaceChildren(...here.map(([name, content]) => make("article", { className: "win", ariaLabel: name }, content)));
    $("app").textContent = here[0]?.[0] ?? "Empty workspace";
    $("top").classList.toggle("empty", !here.length);
    [...$("spaces").children].forEach((button, i) => {
        button.ariaPressed = String(i + 1 === n);
        button.classList.toggle("used", Boolean(windows[i + 1]));
    });
    if (panel) open(null);
}

function drawMap() {
    $("map").replaceChildren(...Array.from({ length: SPACES }, (_, i) => {
        const n = i + 1;
        const here = windows[n] ?? [];
        const button = make("button", { ariaLabel: `Workspace ${n}`, ariaPressed: String(n === space), className: here.length ? "used" : "" },
            ...here.map(([name]) => make("i", { textContent: name })), make("b", { textContent: n }));
        button.addEventListener("click", () => n === space ? open(null) : go(n));
        return button;
    }));
}

/* Brightness and volume */

const levels = { brightness: 100, volume: 60 };
let hideLevel;
function setLevel(name, value, show = true) {
    levels[name] = Math.max(name === "brightness" ? 10 : 0, Math.min(100, Math.round(value)));
    $(name).value = levels[name];
    $("dimmer").style.opacity = (100 - levels.brightness) / 100 * .85;
    $("light").textContent = glyph(pick(ICON.light, levels.brightness / 101));
    $("sound").textContent = glyph(levels.volume ? pick(ICON.sound.slice(1), levels.volume / 101) : ICON.sound[0]);
    if (!show) return;
    $("level").hidden = false;
    $("level").style.width = `${levels[name]}%`;
    $("leveltext").textContent = levels[name];
    clearTimeout(hideLevel);
    hideLevel = setTimeout(() => { $("level").hidden = true; }, 1200);
}
for (const [button, name] of [["light", "brightness"], ["sound", "volume"]]) {
    $(button).addEventListener("wheel", (event) => {
        event.preventDefault();
        setLevel(name, levels[name] + (event.deltaY < 0 ? 5 : -5));
    }, { passive: false });
    $(name).addEventListener("input", () => setLevel(name, $(name).value));
}

navigator.getBattery?.().then((battery) => {
    const show = () => {
        $("battery").hidden = false;
        $("battery").replaceChildren(
            make("b", { textContent: Math.round(battery.level * 100) }),
            make("span", { className: "glyph", textContent: glyph(battery.charging ? ICON.charging : pick(ICON.battery, battery.level)) })
        );
    };
    show();
    battery.addEventListener("levelchange", show);
    battery.addEventListener("chargingchange", show);
}).catch(() => { /* the bar is complete without it */ });

/* Notifications */

let notes = [], unread = 0, quiet = false;
function notify(title, text) {
    notes.unshift({ title, text });
    notes = notes.slice(0, 20);
    if (panel !== "notes") unread++;
    if (!quiet && panel !== "notes") {
        const toast = make("div", {}, make("b", { textContent: title }), text);
        $("toasts").prepend(toast);
        setTimeout(() => toast.remove(), 4500);
    }
    drawNotes();
}
function drawNotes() {
    $("bell").textContent = glyph(quiet ? ICON.quiet : unread ? ICON.rings : ICON.bell);
    $("quiet").ariaPressed = String(quiet);
    $("clear").hidden = !notes.length;
    $("notelist").replaceChildren(...(notes.length
        ? notes.map(({ title, text }) => make("li", {}, make("b", { textContent: title }), text))
        : [make("li", { textContent: "Nothing new. Change the wallpaper and it will tell you here." })]));
}
$("quiet").addEventListener("click", () => { quiet = !quiet; drawNotes(); });
$("clear").addEventListener("click", () => { notes = []; unread = 0; drawNotes(); });

/* Clock and calendar */

let month = 0;
const two = (n) => String(n).padStart(2, "0");
function week(date) {
    const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7)); // the Thursday decides
    return Math.ceil(((day - Date.UTC(day.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
function tick() {
    const now = new Date();
    const time = `${two(now.getHours())}:${two(now.getMinutes())}`;
    $("clock").textContent = $("bigclock").textContent = time;
    $("seconds").textContent = two(now.getSeconds());
    $("date").textContent = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    $("weekday").textContent = now.toLocaleDateString("en-GB", { weekday: "long" });
    $("fulldate").textContent = `${now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, week ${week(now)}`;
    place($("sun"), now.getHours() + now.getMinutes() / 60);
}
function drawMonth() {
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth() + month, 1);
    $("month").textContent = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const skip = (first.getDay() + 6) % 7;
    const cells = ["", "Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => make("span", { className: "head", textContent: name }));
    for (let slot = 0; slot < skip + count; slot++) {
        const day = slot - skip + 1;
        if (slot % 7 === 0) {
            const monday = new Date(first.getFullYear(), first.getMonth(), Math.max(1, day));
            cells.push(make("span", { className: "week", textContent: week(monday) }));
        }
        const isToday = month === 0 && day === today.getDate();
        cells.push(make("span", { textContent: day > 0 ? day : "", className: isToday ? "today" : slot % 7 > 4 ? "end" : "" }));
    }
    $("days").replaceChildren(...cells);
}
$("earlier").textContent = glyph(ICON.left);
$("later").textContent = glyph(ICON.right);
$("earlier").addEventListener("click", () => { month--; drawMonth(); });
$("later").addEventListener("click", () => { month++; drawMonth(); });

/* Weather: a tilted 24 hour dial, midday at the front and night at the back */

function place(element, hour) {
    const angle = (hour - 12) / 24 * 2 * Math.PI;
    element.style.left = `${50 - 42 * Math.sin(angle)}%`;
    element.style.top = `${50 + 23 / 60 * 100 * Math.cos(angle)}%`;
    element.style.setProperty("--near", (.88 + .14 * Math.cos(angle)).toFixed(3));
}

// WMO weather codes, by the highest code of each kind
const SKIES = [
    [0, "Clear", 0xF0599], [2, "Partly cloudy", 0xF0595], [3, "Overcast", 0xF0590], [48, "Fog", 0xF0591], [57, "Drizzle", 0xF0597],
    [67, "Rain", 0xF0597], [77, "Snow", 0xF0598], [82, "Showers", 0xF0597], [86, "Snow showers", 0xF0598], [99, "Thunderstorm", 0xF0593]
];
const sky = (code) => SKIES.find(([limit]) => code <= limit) ?? SKIES[0];

let town = null, loadedAt = 0;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";
const read = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.status);
    return response.json();
};

async function loadWeather(name) {
    if (!name && town && Date.now() - loadedAt < 9e5) return;
    try {
        if (name || !town) {
            // Without a choice: the city of the system's time zone, like the original
            const query = name || zone.split("/").at(-1).replaceAll("_", " ");
            const found = await read(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(query)}`);
            if (!found.results?.length) { $("sky").textContent = `No place called ${query} was found.`; return; }
            [town] = found.results;
        }
        $("place").value = town.name;
        const data = await read(`https://api.open-meteo.com/v1/forecast?latitude=${town.latitude}&longitude=${town.longitude}`
            + "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m"
            + "&hourly=temperature_2m,weather_code,precipitation_probability&wind_speed_unit=ms&forecast_days=3&timezone=auto");
        loadedAt = Date.now();
        drawWeather(data);
    } catch {
        $("sky").textContent = "The weather could not be loaded.";
    }
}
function drawWeather({ current: now, hourly }) {
    const degrees = (value) => `${Math.round(value)}°`;
    const [, name, icon] = sky(now.weather_code);
    $("skyicon").textContent = glyph(icon);
    $("degrees").textContent = degrees(now.temperature_2m);
    $("sky").textContent = name;

    const start = Math.max(0, hourly.time.indexOf(`${now.time.slice(0, 13)}:00`));
    $("slots").replaceChildren(...Array.from({ length: 8 }, (_, i) => {
        const at = start + i * 3;
        const slot = make("div", { className: "slot" },
            make("span", { className: "dim", textContent: hourly.time[at].slice(11) }),
            make("i", { className: "glyph", textContent: glyph(sky(hourly.weather_code[at])[2]) }),
            make("b", { textContent: degrees(hourly.temperature_2m[at]) }));
        place(slot, Number(hourly.time[at].slice(11, 13)));
        return slot;
    }));

    const rain = hourly.precipitation_probability[start] ?? 0;
    $("gauges").innerHTML = [
        ["Wind", `${Math.round(now.wind_speed_10m)} m/s`, now.wind_speed_10m / 20],
        ["Humidity", `${Math.round(now.relative_humidity_2m)}%`, now.relative_humidity_2m / 100],
        ["Rain", `${Math.round(rain)}%`, rain / 100],
        ["Feels", degrees(now.apparent_temperature), (now.apparent_temperature + 10) / 50]
    ].map(([label, text, share]) => `<div><svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="17.5" fill="none" stroke="var(--raise-more)" stroke-width="3"/>
        <circle cx="20" cy="20" r="17.5" fill="none" stroke="var(--s-water)" stroke-width="3" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.max(0, Math.min(1, share)) * 100} 100" transform="rotate(-90 20 20)"/></svg>
        <b>${text}</b><span class="dim">${label}</span></div>`).join("");
}
$("placeform").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("place").value.trim()) loadWeather($("place").value.trim());
});

/* Start */

choose(current, false);
setLevel("brightness", 100, false);
setLevel("volume", 60, false);
drawNotes();
go(1);
tick();
setInterval(tick, 1000);
