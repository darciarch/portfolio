const $ = (id) => document.getElementById(id);
const icon = (code) => String.fromCodePoint(code);
const ICONS = {
    clock: 0xF0954, battery: [0xF008E, 0xF007A, 0xF007B, 0xF007C, 0xF007D, 0xF007E, 0xF007F, 0xF0080, 0xF0081, 0xF0082, 0xF0079],
    charging: 0xF0084, window: 0xF05AF, light: [0xF00DE, 0xF00DF, 0xF00E0], mute: 0xF075F, volume: [0xF057F, 0xF0580, 0xF057E],
    uptime: 0xF051F, wifi: 0xF05A9, profiles: { balanced: 0xF0F85, performance: 0xF04C5, "power-saver": 0xF0F86 },
    cpu: 0xF061A, bell: 0xF009A, quiet: 0xF009B
};
const level = (list, share) => list[Math.min(list.length - 1, Math.floor(share * list.length))];

/** Fills a module with an icon and text */
function set(id, code, text = "") {
    const glyph = document.createElement("i");
    glyph.textContent = icon(code);
    $(id).replaceChildren(glyph, text);
}

const state = {
    workspace: 1, light: 100, volume: 70, muted: false, profile: 0, quiet: false,
    watch: { since: 0, kept: 0, running: false }
};
const opened = Date.now();

/* Workspaces: a window on the first two, the others are empty, which clears the bar */
const windows = {
    1: ["kitty", "<em>~ ❯</em> cat README.md\n\nScroll on the <strong>volume</strong> and the <strong>brightness</strong>.\nClick the volume to mute it.\nClick the <strong>hourglass</strong> for a stopwatch, right click it to reset.\nClick the <strong>gauge</strong> to change the power profile.\nClick the <strong>chip</strong> to close every window (the original then opens a fixed set of apps).\nClick the <strong>bell</strong> for do not disturb.\nHover the <strong>clock</strong> for the calendar and scroll on it to change the month.\nGo to an empty workspace and the bar turns transparent."],
    2: ["Code", "<em>$</em> git clone https://github.com/darciarch/Waybar-Config ~/.config/waybar\n<em>$</em> ~/.config/waybar/scripts/first_time_setup.sh\n<em>$</em> ~/.config/waybar/scripts/launch.sh"]
};
for (let n = 1; n <= 7; n++) {
    const button = document.createElement("button");
    button.textContent = n;
    button.ariaLabel = `Workspace ${n}`;
    button.addEventListener("click", () => { state.workspace = n; place(); });
    $("workspaces").append(button);
}
function place() {
    [...$("workspaces").children].forEach((button, i) => button.setAttribute("aria-pressed", i + 1 === state.workspace));
    const client = windows[state.workspace];
    $("client").innerHTML = client?.[1] ?? "";
    $("window").hidden = !client;
    if (client) set("window", ICONS.window, client[0]);
    $("waybar").classList.toggle("empty", !client);
}

/* Clock with the calendar in its tooltip */
let month = 0;
const tick = () => {
    const now = new Date();
    set("clock", ICONS.clock, now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
    uptime();
};
function calendar() {
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth() + month, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const name = first.toLocaleDateString("en", { month: "long", year: "numeric" });
    let text = `<b>${name.padStart(10 + Math.floor(name.length / 2))}</b>\n<span class="days">Mo Tu We Th Fr Sa Su</span>\n`;
    text += "   ".repeat((first.getDay() + 6) % 7);
    for (let day = 1; day <= days; day++) {
        const cell = String(day).padStart(2);
        text += month === 0 && day === today.getDate() ? `<span class="today">${cell}</span>` : cell;
        text += (first.getDay() + 6 + day) % 7 === 0 ? "\n" : " ";
    }
    return text.trimEnd();
}

/* Uptime of this page, and a stopwatch on click */
const span = (ms) => {
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return h ? `${h}h ${m}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
};
const measured = () => state.watch.kept + (state.watch.running ? Date.now() - state.watch.since : 0);
function uptime() {
    set("uptime", ICONS.uptime, span(Date.now() - opened));
    $("uptime").className = `module uptime ${state.watch.running ? "running" : measured() ? "paused" : ""}`;
}
$("uptime").addEventListener("click", () => {
    const { watch } = state;
    if (watch.running) watch.kept = measured();
    watch.since = Date.now();
    watch.running = !watch.running;
    uptime();
    tooltip("uptime");
});
$("uptime").addEventListener("contextmenu", (event) => {
    event.preventDefault();
    state.watch = { since: 0, kept: 0, running: false };
    uptime();
    tooltip("uptime");
});

/* Levels */
function levels() {
    set("backlight", level(ICONS.light, state.light / 101), `${state.light}%`);
    set("volume", state.muted ? ICONS.mute : level(ICONS.volume, state.volume / 121), `${state.volume}%`);
    $("dim").style.opacity = (100 - state.light) / 100 * .8;
}
const scroll = (id, change) => $(id).addEventListener("wheel", (event) => {
    event.preventDefault();
    change(event.deltaY < 0 ? 5 : -5);
    levels();
    tooltip(id);
}, { passive: false });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
scroll("backlight", (step) => { state.light = clamp(state.light + step, 5, 100); });
scroll("volume", (step) => { state.volume = clamp(state.volume + step, 0, 120); });
// Touch screens have no wheel: a tap steps the brightness down and around
$("backlight").addEventListener("click", () => { state.light = state.light <= 25 ? 100 : state.light - 25; levels(); });
$("volume").addEventListener("click", () => { state.muted = !state.muted; levels(); tooltip("volume"); });

/* The other modules */
const profiles = Object.keys(ICONS.profiles);
const others = () => {
    set("profile", ICONS.profiles[profiles[state.profile]]);
    set("sysinfo", ICONS.cpu);
    set("swaync", state.quiet ? ICONS.quiet : ICONS.bell);
    set("wifi", ICONS.wifi, navigator.onLine ? "on" : "off");
    $("wifi").classList.toggle("disconnected", !navigator.onLine);
};
$("profile").addEventListener("click", () => { state.profile = (state.profile + 1) % profiles.length; others(); tooltip("profile"); });
$("swaync").addEventListener("click", () => { state.quiet = !state.quiet; others(); tooltip("swaync"); });
$("sysinfo").addEventListener("click", () => {
    for (const key of Object.keys(windows)) delete windows[key];
    place();
});
addEventListener("online", others);
addEventListener("offline", others);

const charge = (share, plugged) => {
    set("battery", plugged ? ICONS.charging : level(ICONS.battery, share), `${Math.round(share * 100)}%`);
    $("battery").className = `module battery ${plugged ? "" : share <= .15 ? "critical" : share <= .2 ? "warning" : ""}`;
};
charge(1, false);
navigator.getBattery?.().then((battery) => {
    const show = () => charge(battery.level, battery.charging);
    show();
    battery.addEventListener("levelchange", show);
    battery.addEventListener("chargingchange", show);
}).catch(() => {});

/* Tooltips */
const TIPS = {
    clock: calendar,
    volume: () => `This page has no sound  ·  ${state.volume}%`,
    uptime: () => measured() ? `Stopwatch ${span(measured())}` : "Click to start the stopwatch",
    profile: () => `Power profile: ${profiles[state.profile]}\nClick → switch`,
    sysinfo: () => `${navigator.hardwareConcurrency ?? "?"} processor threads\nClick → close every window`,
    swaync: () => state.quiet ? "Do not disturb" : "No notifications",
    wifi: () => navigator.onLine ? "Connected" : "Disconnected"
};
let hovered;
function tooltip(id) {
    hovered = id;
    const tip = $("tooltip");
    tip.innerHTML = TIPS[id]?.() ?? "";
    tip.hidden = !tip.innerHTML;
    const desktop = $("desktop").getBoundingClientRect(), box = $(id).getBoundingClientRect();
    const at = box.left - desktop.left + box.width / 2 - tip.offsetWidth / 2;
    tip.style.left = `${clamp(at, 4, Math.max(4, desktop.width - tip.offsetWidth - 4))}px`;
}
for (const id of Object.keys(TIPS)) {
    for (const start of ["pointerenter", "focus"]) $(id).addEventListener(start, () => { month = 0; tooltip(id); });
    for (const end of ["pointerleave", "blur"]) $(id).addEventListener(end, () => { hovered = null; $("tooltip").hidden = true; });
}
$("clock").addEventListener("wheel", (event) => {
    event.preventDefault();
    month += event.deltaY > 0 ? 1 : -1;
    tooltip("clock");
}, { passive: false });

place();
levels();
others();
tick();
setInterval(() => { tick(); if (hovered === "uptime") tooltip("uptime"); }, 1000);
