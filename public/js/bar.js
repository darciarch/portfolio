import { projects } from "./projects.js";

const make = (tag, props = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
};
const address = ({ slug }) => `/live/${slug}/`;
const here = projects.findIndex((project) => location.pathname.startsWith(address(project)));

/* Navigation: the projects drop down from the bar */
const opener = make("button", { type: "button", className: "opener", textContent: "Projects" });
opener.setAttribute("aria-expanded", "false");
opener.setAttribute("aria-controls", "menu");
if (here >= 0) opener.dataset.here = "";

const entries = projects.map((project, i) => {
    const link = make("a", { href: address(project) },
        make("b", { textContent: project.name }),
        make("span", { textContent: project.about }));
    if (i === here) link.setAttribute("aria-current", "page");
    return make("li", {}, link);
});
entries.push(make("li", {}, make("a", { href: "/#repositories" },
    make("b", { textContent: "Everything else" }),
    make("span", { textContent: "All my public repositories" }))));
const menu = make("ul", { className: "menu", id: "menu", hidden: true }, ...entries);

const nav = make("nav", { ariaLabel: "Main" },
    make("a", { href: "/#about", className: "wide", textContent: "About" }),
    opener,
    menu,
    make("a", { href: "/#cv", textContent: "CV" }),
    make("a", { href: "/#repositories", className: "wide", textContent: "Repositories" }));
document.querySelector(".bar .home").after(nav);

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

const show = (open) => {
    menu.hidden = !open;
    opener.setAttribute("aria-expanded", open);
};
opener.addEventListener("click", () => show(menu.hidden));
nav.addEventListener("click", (event) => { if (event.target.closest("a")) show(false); });
nav.addEventListener("focusout", ({ relatedTarget }) => {
    if (relatedTarget && !nav.contains(relatedTarget)) show(false);
});
nav.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || menu.hidden) return;
    event.stopPropagation();
    show(false);
    opener.focus();
});
document.addEventListener("pointerdown", (event) => { if (!nav.contains(event.target)) show(false); }, true);
addEventListener("blur", () => show(false)); // a click into Raptor's frame only shows up as this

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
        make("a", { href: "/#projects", textContent: "All projects" }),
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
