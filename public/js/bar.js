import { projects } from "./projects.js";

const make = (tag, props = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
};
const address = ({ slug }) => `/live/${slug}/`;
const here = projects.findIndex((project) => location.pathname.startsWith(address(project)));

/* Navigation: two menus that drop down from the bar. The name opens the parts of the home page, the places on that
   page, each with a # in front as in-page links; the projects are pages of their own, so they open from the word
   next to it. The parts follow the sections of home.html, by their ids. */
const PLACES = [
    ["top", "The carpet", "Weave into it, at the top"],
    ["about", "About me", "A few words and the short facts"],
    ["projects", "Projects", "All seven at a glance"],
    ["shell", "Linux desktop", "The Quickshell dotfiles", "01"],
    ["knotvision", "Carpet weaving", "KnotVision, from design to loom", "02"],
    ["traffic", "Traffic", "A simulation in C++17", "03"],
    ["more", "Markets and more", "Raptor, DCA, crypto and Waybar", "04"],
    ["cv", "CV", "Education, work and skills", "05"],
    ["repositories", "Repositories", "Everything else on GitHub", "06"]
];
const onHome = PLACES.every(([id]) => document.getElementById(id));
const toPart = (id) => onHome ? `#${id}` : id === "top" ? "/home" : `/home#${id}`;

// A plain word in the bar, in the same type as the name, with a small arrow to show that a menu opens from it
const dropper = (className, label, controls) => {
    const button = make("button", { type: "button", className: `drop ${className}` }, label);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", controls);
    return button;
};
const homeLink = document.querySelector(".bar .home");
const opensPlaces = dropper("home", homeLink.textContent, "places");
opensPlaces.append(make("span", { className: "sr", textContent: onHome ? ", parts of this page" : ", parts of the home page" }));
const opensProjects = dropper("projects-opener", "Projects", "menu");
if (here >= 0) opensProjects.dataset.here = "";

const placeLinks = PLACES.map(([id, title, about, number]) => make("a", { href: toPart(id) },
    make("b", { textContent: title }),
    make("span", { textContent: about }),
    make("i", { textContent: number ?? "" })));
const places = make("ul", { className: "menu places", id: "places", hidden: true }, ...placeLinks.map((link) => make("li", {}, link)));
places.setAttribute("aria-label", onHome ? "Parts of this page" : "Parts of the home page");

const entries = projects.map((project, i) => {
    const link = make("a", { href: address(project) },
        make("i", { textContent: String(i + 1).padStart(2, "0") }),
        make("b", { textContent: project.name }),
        make("span", { textContent: project.about }));
    if (i === here) link.setAttribute("aria-current", "page");
    return make("li", {}, link);
});
entries.push(make("li", { className: "rest" }, make("a", { href: toPart("repositories") },
    make("b", { textContent: "Everything else" }),
    make("span", { textContent: "All my public repositories" }))));
const menu = make("ul", { className: "menu projects", id: "menu", hidden: true }, ...entries);
menu.setAttribute("aria-label", "Projects");

// Each entry settles into place a moment after the one before it, as the menu slides down
for (const list of [places, menu]) [...list.children].forEach((item, n) => item.style.setProperty("--n", n));

const nav = make("nav", { ariaLabel: "Main" }, opensPlaces, places, opensProjects, menu);
homeLink.replaceWith(nav);

// On the home page, the part under the middle of the screen is the one lit in the menu
if (onHome) {
    const middle = new IntersectionObserver((seen) => {
        for (const { target, isIntersecting } of seen) {
            if (!isIntersecting) continue;
            const at = PLACES.findIndex(([id]) => id === target.id);
            placeLinks.forEach((link, i) => i === at ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current"));
        }
    }, { rootMargin: "-45% 0px -54% 0px" });
    PLACES.forEach(([id]) => middle.observe(document.getElementById(id)));
}

/* Colours: every page takes its five yarns from one carpet, and the bar can dye it again */
const DYES = [
    { value: "madder", name: "Madder", a: "#9a1b38", b: "#45d0cf" },
    { value: "indigo", name: "Indigo", a: "#1f2f86", b: "#ff7d6e" },
    { value: "weld", name: "Weld", a: "#f4b928", b: "#a01038" },
    { value: "cochineal", name: "Cochineal", a: "#f6b6c4", b: "#1b4fa8" }
];
const root = document.documentElement;
const compact = matchMedia("(max-width: 640px)"); // only the current dye fits: each tap moves on to the next
const swatches = DYES.map(({ value, name, a, b }) => {
    const button = make("button", { type: "button", className: "dye", value, title: name }, make("span", { className: "sr", textContent: name }));
    button.style.setProperty("--a", a);
    button.style.setProperty("--b", b);
    return button;
});
const dyes = make("div", { className: "dyes" }, ...swatches);
dyes.setAttribute("role", "group");
dyes.setAttribute("aria-label", "Colours of the site");
const dyed = () => root.dataset.carpet || DYES[0].value;
const markDye = () => swatches.forEach((button) => button.setAttribute("aria-pressed", button.value === dyed()));
let dyeing;
dyes.addEventListener("click", ({ target }) => {
    let { value } = target.closest(".dye") ?? {};
    if (!value) return;
    if (compact.matches && value === dyed()) value = DYES[(DYES.findIndex((dye) => dye.value === value) + 1) % DYES.length].value;
    root.dataset.carpet = value;
    try { localStorage.setItem("carpet", value); } catch { /* not remembered, still applied */ }
    root.classList.add("dyeing");
    clearTimeout(dyeing);
    dyeing = setTimeout(() => root.classList.remove("dyeing"), 700);
    markDye();
    if (compact.matches) swatches.find((button) => button.value === value).focus();
    document.dispatchEvent(new CustomEvent("dye", { detail: value }));
});
markDye();
const out = document.querySelector(".bar .out");
const ends = make("div", { className: "ends" }, dyes);
if (out) out.replaceWith(ends);
else document.querySelector(".bar").append(ends);
if (out) ends.append(out);

// One menu open at a time: opening one closes the other, and show(null) closes both
const menus = [[opensPlaces, places], [opensProjects, menu]];
const show = (open) => menus.forEach(([button, list]) => {
    list.hidden = list !== open;
    button.setAttribute("aria-expanded", list === open);
});
menus.forEach(([button, list]) => button.addEventListener("click", () => show(list.hidden ? list : null)));
nav.addEventListener("click", (event) => { if (event.target.closest("a")) show(null); });
nav.addEventListener("focusout", ({ relatedTarget }) => {
    if (relatedTarget && !nav.contains(relatedTarget)) show(null);
});
nav.addEventListener("keydown", (event) => {
    const open = menus.find(([, list]) => !list.hidden);
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    show(null);
    open[0].focus();
});
document.addEventListener("pointerdown", (event) => { if (!nav.contains(event.target)) show(null); }, true);
addEventListener("blur", () => show(null)); // a click into Raptor's frame only shows up as this

/* Project pages: the end of the carpet under the bar, and the neighbouring projects at the bottom */
const edge = document.querySelector(".edge");
if (edge) {
    import("./loom.js").then(({ Edge }) => {
        const carpet = new Edge(edge);
        document.addEventListener("dye", () => { carpet.dye(); carpet.draw(); });
    });

    const neighbour = (step, label, className) => {
        const project = projects[(here + step + projects.length) % projects.length];
        return make("a", { href: address(project), className },
            make("span", { className: "sr", textContent: `${label}: ` }),
            make("b", { textContent: project.name }),
            make("span", { textContent: project.about }));
    };
    document.body.append(make("nav", { className: "more", ariaLabel: "More projects" },
        neighbour(-1, "Previous project", "back"),
        make("a", { href: "/home#projects", textContent: "All projects" }),
        neighbour(1, "Next project", "on")));
}

/* Raptor is the one project with a long download: resting on a link to it already starts that */
if (!location.pathname.startsWith("/live/raptor/") && !navigator.connection?.saveData) {
    let timer, warmed = false;
    const aim = ({ target }) => {
        clearTimeout(timer);
        if (warmed || !target.closest?.('a[href="/live/raptor/"]')) return;
        timer = setTimeout(() => {
            warmed = true;
            import("./pyodide.js").then(({ warmRaptor }) => warmRaptor());
        }, 120);
    };
    document.addEventListener("pointerover", aim);
    document.addEventListener("focusin", aim);
}
