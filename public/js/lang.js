// The site in two languages. Pages and scripts are written in English, and de.js has the German for each of their texts,
// looked up by the English one. A text without a translation stays in English. Changing the language does not load the
// page again, which would throw away the carpet a visitor drew, or a Python or a Linux that is running.
import { german } from "./de.js";

const root = document.documentElement;
const NAMED = ["aria-label", "title", "placeholder", "alt"]; // the attributes that hold text

/** The language of the page, "de" or "en", which is also how to write its numbers and dates. carpets.js sets it. */
export const language = () => root.lang === "de" ? "de" : "en";

/** A text in the language of the page. Each {name} in it is filled in from values. */
export const t = (english, values = {}) =>
    (language() === "de" && Object.hasOwn(german, english) ? german[english] : english)
        .replace(/\{(\w+)\}/g, (blank, name) => values[name] ?? blank);

/* Texts that stand in the page. What was there in English is kept, as the way back. */
const texts = new WeakMap(); // text node -> its English
const attributes = new WeakMap(); // element -> { attribute: its English }

/** Puts everything inside an element into the language of the page. */
export function translate(part) {
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const english = texts.get(node) ?? node.data;
        const words = english.trim();
        const key = words.replace(/\s+/g, " ");
        if (!Object.hasOwn(german, key)) continue;
        texts.set(node, english);
        // The spaces around it stay, because they keep it apart from its neighbours
        node.data = language() === "de" ? english.replace(words, () => german[key]) : english;
    }
    for (const element of [part, ...part.querySelectorAll(NAMED.map((name) => `[${name}]`).join())]) {
        const known = attributes.get(element) ?? {};
        for (const name of NAMED) {
            const english = known[name] ?? element.getAttribute(name);
            if (!Object.hasOwn(german, english ?? "")) continue;
            known[name] = english;
            attributes.set(element, known);
            element.setAttribute(name, t(english));
        }
    }
}

/** The English of an element that holds nothing but text. */
export const original = (element) => (texts.get(element.firstChild) ?? element.textContent).trim();

/* Texts that a script writes */
const written = new Map(); // element -> what makes its text

/** Writes the text that make() returns into an element, now and again whenever the language changes. */
export function write(element, make) {
    written.set(element, make);
    element.textContent = make();
}

const englishTitle = document.title;
/** The title of this page. While another page lies on top of it, document.title is the one of that page (pages.js). */
export const title = () => t(englishTitle);

function speak(value) {
    if (value === language()) return;
    root.lang = value;
    translate(document.body);
    document.title = title();
    for (const [element, make] of written) element.textContent = make();
    document.dispatchEvent(new Event("language")); // for whatever is drawn, or takes more than a text
}

/** Changes the language of the site, "de" or "en", and remembers it. */
export function choose(value) {
    try { localStorage.setItem("language", value); } catch { /* not remembered, still applied */ }
    speak(value);
}
// Pages that are open out of sight, and other tabs, change along with this one
addEventListener("storage", ({ key, newValue }) => { if (key === "language" && newValue) speak(newValue); });

if (language() === "de") {
    translate(document.body);
    document.title = title();
}
root.classList.remove("translating");
