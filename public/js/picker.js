// The panel for a colour of your own. Browsers bring a colour picker along, but it looks different in each of them,
// often dated, and no style reaches it.
import { clamp } from "./scrolly.js";
import { t } from "./lang.js";

const GAP = 12; // between the panel, the button and the edges of the screen

/* Colours are kept as hue (0 to 360), saturation and brightness (0 to 1), so that black or grey does not forget its hue */
const toHex = ({ hue, saturation, brightness }) => "#" + [5, 3, 1].map((n) => {
    const k = (n + hue / 60) % 6;
    const part = brightness * (1 - saturation * clamp(Math.min(k, 4 - k)));
    return Math.round(part * 255).toString(16).padStart(2, "0");
}).join("");

const fromHex = (hex, hue = 0) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const most = Math.max(r, g, b), spread = most - Math.min(r, g, b);
    if (spread) hue = 60 * (most === r ? (g - b) / spread + 6 : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4) % 360;
    return { hue, saturation: most && spread / most, brightness: most };
};

/** Lets button open and close panel, which stands next to it in a positioned parent. The colour it starts with is the
    --c of the button, and every new one goes to changed as #rrggbb. */
export function colourPicker(button, panel, changed) {
    const field = panel.querySelector(".shades");
    const slider = panel.querySelector(".hue");
    const code = panel.querySelector(".code");
    let colour = fromHex(button.style.getPropertyValue("--c"));

    const paint = () => {
        const hex = toHex(colour);
        const strength = Math.round(colour.saturation * 100), brightness = Math.round(colour.brightness * 100);
        panel.style.setProperty("--c", hex);
        panel.style.setProperty("--hue", colour.hue);
        field.style.setProperty("--x", colour.saturation);
        field.style.setProperty("--y", 1 - colour.brightness);
        field.setAttribute("aria-valuenow", strength);
        field.setAttribute("aria-valuetext", t("Strength {strength}%, brightness {brightness}%", { strength, brightness }));
        slider.value = colour.hue;
        if (document.activeElement !== code) code.value = hex.slice(1); // never rewrites what is being typed
        return hex;
    };
    const mix = (parts) => {
        colour = { ...colour, ...parts };
        changed(paint());
    };
    paint();

    /* Strength from left to right, brightness from bottom to top */
    const point = ({ clientX, clientY }) => {
        const box = field.getBoundingClientRect();
        mix({ saturation: clamp((clientX - box.left) / box.width), brightness: clamp(1 - (clientY - box.top) / box.height) });
    };
    field.addEventListener("pointerdown", (event) => {
        field.setPointerCapture(event.pointerId);
        point(event);
    });
    field.addEventListener("pointermove", (event) => { if (field.hasPointerCapture(event.pointerId)) point(event); });
    field.addEventListener("keydown", (event) => {
        const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [];
        if (x === undefined) return;
        event.preventDefault(); // the arrows would scroll the page as well
        const step = event.shiftKey ? .1 : .01;
        mix({ saturation: clamp(colour.saturation + x * step), brightness: clamp(colour.brightness + y * step) });
    });
    slider.addEventListener("input", () => mix({ hue: Number(slider.value) }));

    /* The code takes effect as soon as it is whole. The short form, three digits, waits until the field is left, because
       it is also the first half of a long one. */
    const read = (lengths) => {
        const digits = code.value.trim().replace(/^#/, "");
        if (!/^[\da-f]+$/i.test(digits) || !lengths.includes(digits.length)) return;
        mix(fromHex("#" + (digits.length === 3 ? digits.replace(/./g, "$&$&") : digits), colour.hue));
    };
    code.addEventListener("input", () => read([6]));
    code.addEventListener("blur", () => { read([3, 6]); paint(); });
    code.addEventListener("focus", () => code.select());

    /* Opening under the button, or over it where there is no room below, and never past the sides of the screen */
    const place = () => {
        const at = panel.parentElement.getBoundingClientRect();
        const { offsetWidth: width, offsetHeight: height } = panel;
        const middle = at.left + at.width / 2;
        const left = clamp(middle - width / 2, GAP, document.documentElement.clientWidth - width - GAP);
        panel.style.left = `${left - at.left}px`;
        panel.style.setProperty("--from", `${middle - left}px`);
        const bar = document.querySelector(".bar").getBoundingClientRect().bottom;
        panel.classList.toggle("above", at.bottom + height + 2 * GAP > innerHeight && at.top - height - 2 * GAP > bar);
    };
    const show = (open) => {
        panel.hidden = !open;
        button.setAttribute("aria-expanded", open);
        if (open) place();
    };
    button.addEventListener("click", () => show(panel.hidden));
    addEventListener("resize", () => { if (!panel.hidden) place(); });
    const outside = (target) => !panel.contains(target) && !button.contains(target);
    document.addEventListener("pointerdown", ({ target }) => { if (!panel.hidden && outside(target)) show(false); }, true);
    panel.parentElement.addEventListener("focusout", ({ relatedTarget }) => { if (relatedTarget && outside(relatedTarget)) show(false); });
    panel.parentElement.addEventListener("keydown", (event) => {
        if (panel.hidden || !(event.key === "Escape" || (event.key === "Enter" && event.target === code))) return;
        event.preventDefault();
        button.focus();
        show(false);
    });
}
