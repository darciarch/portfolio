import "./pages.js"; // before anything on the page asks for a frame to draw in
import { projects } from "./projects.js";
import { track, pinned } from "./scrolly.js";
import { choose, language, translate } from "./lang.js";

const make = (tag, props = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
};
/* The name in the bar: every letter is a yarn of its own, so that site.css can weave them past each other under the
   pointer. Screen readers get the word in one piece, as they would otherwise spell it out. */
const weave = (word) => [
    make("span", { className: "sr", textContent: word }),
    make("span", { className: "woven", ariaHidden: "true" }, ...[...word].map((letter, n) => {
        const yarn = make("i", { textContent: letter });
        yarn.dataset.letter = letter;
        yarn.style.setProperty("--n", n);
        return yarn;
    }))
];
const address = ({ slug }) => `/live/${slug}/`;
const here = projects.findIndex((project) => location.pathname.startsWith(address(project)));

/* Navigation. The projects are pages of their own, and drop down from the word Projects. The name stands before it: on
   the home page it opens the parts of that page, each with a # in front as in-page links, and on every other page it is
   a plain link home. There are four parts, each covering one or more sections of home.html, by their ids. */
const PLACES = [
    ["top", "About me", "The carpet, and a few words about me", ["top", "about"]],
    ["projects", "Projects", "Seven of them, all live in the browser", ["projects", "shell", "knotvision", "traffic", "more"]],
    ["cv", "CV", "Education, work and skills", ["cv"]],
    ["repositories", "Repositories", "Everything else on GitHub", ["repositories"]]
];
const onHome = PLACES.every(([, , , sections]) => sections.every((id) => document.getElementById(id)));

// A plain word in the bar, in the same type as the name, with a small arrow to show that a menu opens from it
const dropper = (className, controls, ...label) => {
    const button = make("button", { type: "button", className: `drop ${className}` }, ...label);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", controls);
    return button;
};
const opensProjects = dropper("projects-opener", "menu", make("span", { className: "sewn", textContent: "Projects" }));
if (here >= 0) opensProjects.dataset.here = "";

const entries = projects.map((project, i) => {
    const link = make("a", { href: address(project) },
        make("i", { textContent: String(i + 1).padStart(2, "0") }),
        make("b", { textContent: project.name }),
        make("span", { textContent: project.about }));
    if (i === here) link.setAttribute("aria-current", "page");
    return make("li", {}, link);
});
entries.push(make("li", { className: "rest" }, make("a", { href: onHome ? "#repositories" : "/home#repositories" },
    make("b", { textContent: "Everything else" }),
    make("span", { textContent: "All my public repositories" }))));
const menu = make("ul", { className: "menu projects", id: "menu", hidden: true }, ...entries);
menu.setAttribute("aria-label", "Projects");

const menus = [[opensProjects, menu]]; // each button with the list it opens
const homeLink = document.querySelector(".bar .home");
const name = homeLink.textContent;
const nav = make("nav", { ariaLabel: "Main" });
homeLink.replaceWith(nav);

if (onHome) {
    const opensPlaces = dropper("home", "places", ...weave(name), make("span", { className: "sr", textContent: ", parts of this page" }));
    const placeLinks = PLACES.map(([id, title, about]) => make("a", { href: `#${id}` },
        make("b", { textContent: title }),
        make("span", { textContent: about })));
    const places = make("ul", { className: "menu places", id: "places", hidden: true }, ...placeLinks.map((link) => make("li", {}, link)));
    places.setAttribute("aria-label", "Parts of this page");
    menus.unshift([opensPlaces, places]);

    // The part whose section is under the middle of the screen is the one lit in the menu
    const middle = new IntersectionObserver((seen) => {
        for (const { target, isIntersecting } of seen) {
            if (!isIntersecting) continue;
            const at = PLACES.findIndex(([, , , sections]) => sections.includes(target.id));
            placeLinks.forEach((link, i) => i === at ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current"));
        }
    }, { rootMargin: "-45% 0px -54% 0px" });
    PLACES.flatMap(([, , , sections]) => sections).forEach((id) => middle.observe(document.getElementById(id)));
} else {
    homeLink.replaceChildren(...weave(name), make("span", { className: "sr", textContent: ", home page" }));
    nav.append(homeLink);
}
nav.append(...menus.flat());

// Each entry settles into place a moment after the one before it, as the menu slides down
for (const [, list] of menus) [...list.children].forEach((item, n) => item.style.setProperty("--n", n));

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
const wear = (value) => {
    root.dataset.carpet = value;
    root.classList.add("dyeing");
    clearTimeout(dyeing);
    dyeing = setTimeout(() => root.classList.remove("dyeing"), 700);
    markDye();
    document.dispatchEvent(new CustomEvent("dye", { detail: value }));
};
dyes.addEventListener("click", ({ target }) => {
    let { value } = target.closest(".dye") ?? {};
    if (!value) return;
    if (compact.matches && value === dyed()) value = DYES[(DYES.findIndex((dye) => dye.value === value) + 1) % DYES.length].value;
    try { localStorage.setItem("carpet", value); } catch { /* not remembered, still applied */ }
    wear(value);
    if (compact.matches) swatches.find((button) => button.value === value).focus();
});
// Pages that are open out of sight, and other tabs, take on the colours chosen in this one
addEventListener("storage", ({ key, newValue }) => { if (key === "carpet" && newValue) wear(newValue); });
markDye();

/* Languages: the one the page is in is lit. A small screen has room for one button, which is the other language. */
const tongues = [["de", "Deutsch"], ["en", "English"]].map(([value, name]) => {
    const button = make("button", { type: "button", className: "tongue", value, lang: value, title: name, ariaLabel: name, textContent: value.toUpperCase() });
    button.addEventListener("click", () => {
        choose(value);
        if (compact.matches) tongues.find((other) => other !== button).focus(); // this one has just made way for it
    });
    return button;
});
const languages = make("div", { className: "tongues", ariaLabel: "Language" }, ...tongues);
languages.setAttribute("role", "group");
const markLanguage = () => tongues.forEach((button) => button.setAttribute("aria-pressed", button.value === language()));
document.addEventListener("language", markLanguage);
markLanguage();

const out = document.querySelector(".bar .out");
const ends = make("div", { className: "ends" }, languages, dyes);
if (out) out.replaceWith(ends);
else document.querySelector(".bar").append(ends);
if (out) ends.append(out);

// One menu open at a time: opening one closes the other, and show(null) closes both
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

/* A thread along the bottom of the bar: how much of the page is behind you.
   The bar steps out of the way only once you have read on down the page for a while, more than half a screen
   without turning back, so a short scroll leaves it where it is. It comes back as soon as you scroll up. */
const bar = document.querySelector(".bar");
const thread = make("span", { className: "read" });
bar.append(thread);
translate(bar); // everything above is written in English
const TUCK_AFTER = .6; // of the screen's height, scrolled down in one go
let lastY = scrollY, downFrom = scrollY, nudged = false;
/** Says that the page is about to move itself, which is no reason to show or hide the bar. */
export const nudge = () => { nudged = true; };
track(document.body, (rect, height) => {
    thread.style.setProperty("--progress", pinned(rect, height).toFixed(4));
    const y = scrollY;
    if (nudged) {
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
    } else if (y - downFrom > height * TUCK_AFTER && menus.every(([, list]) => list.hidden)) {
        bar.classList.add("tucked");
    }
});

/* Project pages: the end of the carpet under the bar, and a slim bar at the bottom that leads on to the other projects */
const edge = document.querySelector(".edge");
if (edge) {
    import("./loom.js").then(({ Edge }) => {
        const carpet = new Edge(edge, { above: 18 }); // the bar floats over these rows
        document.addEventListener("dye", () => { carpet.dye(); carpet.draw(); });
    });

    const neighbour = (step, way, className) => {
        const project = projects[(here + step + projects.length) % projects.length];
        return make("a", { href: address(project), className },
            make("i", { ariaHidden: "true" }),
            make("span", {}, make("small", { textContent: way }), " ", make("b", { textContent: project.name })));
    };
    // It lies on the same surface as the page above it
    const surface = document.querySelector(".project").classList.contains("light") ? "light" : "deep";
    const ending = make("footer", { className: `ending ${surface}` },
        make("nav", { ariaLabel: "More projects" },
            neighbour(-1, "Previous", "back"),
            make("a", { href: "/home#projects", className: "all" },
                make("i", { ariaHidden: "true" }),
                make("span", { textContent: "All projects" })),
            neighbour(1, "Next", "on")));
    translate(ending);
    document.body.append(ending);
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
