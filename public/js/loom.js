// The carpet at the top of the home page: a grid of knots, mirrored on both axes,
// with the name woven into the middle. Visitors can weave into it.

const YARNS = ["field", "deep", "light", "accent", "second"];
const [FIELD, DEEP, LIGHT, ACCENT, SECOND] = YARNS.keys();
const NAME = "darciarch";
const BORDER = 15;
const FRINGE = 6;

/* Letters: three knots thick, eleven high, with five more for ascenders */

const octagon = (x, y, w, h, cut) =>
    x >= 0 && y >= 0 && x < w && y < h && Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) >= cut;
const ring = (x, y) => octagon(x, y, 10, 11, 3) && !octagon(x - 3, y - 3, 4, 5, 1);
const GLYPHS = {
    a: [10, (x, y) => y >= 0 && (x >= 7 || ring(x, y))],
    c: [10, (x, y) => ring(x, y) && !(x >= 7 && y >= 4 && y <= 6)],
    d: [10, (x, y) => x >= 7 || ring(x, y)],
    h: [10, (x, y) => x < 3 || (x >= 7 && y >= 3) || (y < 4 && ring(x, y))],
    i: [3, (x, y) => y >= 0 || y <= -3],
    r: [8, (x, y) => y >= 0 && (x < 3 || (y < 4 && ring(x, y)))]
};

const letters = new Set();
let nameWidth = 0;
for (const letter of NAME) {
    const [width, inside] = GLYPHS[letter];
    for (let y = -5; y < 11; y++) {
        for (let x = 0; x < width; x++) if (inside(x, y)) letters.add(`${nameWidth + x},${y + 5}`);
    }
    nameWidth += width + 3;
}
nameWidth -= 3;

const mod = (a, n) => ((a % n) + n) % n;
const noise = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
};

/** A few shades of one colour, written as #rrggbb, from dark to light */
const spin = (hex) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return [-.09, -.045, 0, .04, .075].map((shift) =>
        `rgb(${rgb.map((v) => Math.round(shift < 0 ? v * (1 + shift) : v + (255 - v) * shift)).join(" ")})`);
};

export class Loom {
    /** With fill, the carpet covers whatever height the page gives the canvas, centred both ways.
        An Edge shows as many rows of the field above its border as above says. */
    constructor(canvas, { fill = false, above = 0 } = {}) {
        this.canvas = canvas;
        this.fill = fill;
        this.above = above;
        this.top = 0;
        this.context = canvas.getContext("2d");
        this.yarn = null; // what visitors tie with: a colour of its own, as #rrggbb, that no change of carpet dyes over
        this.edits = new Map(); // "distance from centre x,y" -> that colour, so mirroring is free
        this.shades = new Map(); // of the five yarns, by number, and of every colour tied by hand
        this.dye();
        this.measure();
        this.weave();

        new ResizeObserver(() => {
            if (canvas.clientWidth !== this.width || (this.fill && canvas.clientHeight !== this.height)) {
                this.measure();
                this.draw();
            }
        }).observe(canvas);
        canvas.addEventListener("pointerdown", (event) => {
            this.last = this.knotAt(event);
            this.tie(this.last);
            canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener("pointermove", (event) => {
            if (!this.last || !event.buttons) return;
            const next = this.knotAt(event);
            const steps = Math.max(Math.abs(next.x - this.last.x), Math.abs(next.y - this.last.y));
            for (let i = 1; i <= steps; i++) {
                this.tie({
                    x: Math.round(this.last.x + (next.x - this.last.x) * i / steps),
                    y: Math.round(this.last.y + (next.y - this.last.y) * i / steps)
                });
            }
            this.last = next;
        });
        for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, () => { this.last = null; });
    }

    /** Reads the five yarns of the current carpet and spins a few shades of each. */
    dye() {
        const style = getComputedStyle(document.documentElement);
        this.colours = YARNS.map((name) => style.getPropertyValue(`--${name}`).trim());
        this.colours.forEach((hex, yarn) => this.shades.set(yarn, spin(hex)));
    }

    measure() {
        const ratio = Math.min(window.devicePixelRatio || 1, 3);
        this.width = this.canvas.clientWidth;
        const pixels = Math.round(this.width * ratio);
        const wanted = Math.max(nameWidth + 8, Math.min(190, this.width / 7.5));
        this.size = Math.max(2, Math.floor(pixels / wanted));
        this.columns = Math.ceil(pixels / this.size) | 1;
        const height = Math.min(620, innerHeight * .52) * ratio;
        this.rows = Math.max(63, Math.round(height / this.size)) | 1;
        this.left = Math.floor((pixels - this.columns * this.size) / 2);
        this.canvas.width = pixels;
        if (this.fill) {
            this.height = this.canvas.clientHeight;
            const tall = Math.round(this.height * ratio);
            this.rows = Math.max(63, Math.ceil(tall / this.size)) | 1;
            this.top = Math.floor((tall - this.rows * this.size) / 2);
            this.canvas.height = tall;
            return;
        }
        this.canvas.height = this.rows * this.size;
        this.canvas.style.aspectRatio = `${this.canvas.width} / ${this.canvas.height}`;
    }

    isLetter(x, y) {
        const left = (this.columns - 1) / 2 - Math.floor(nameWidth / 2);
        return letters.has(`${x - left},${y - (this.rows - 1) / 2 + 8}`);
    }

    yarnAt(x, y) {
        if (this.isLetter(x, y)) return LIGHT;
        const dx = Math.abs(x - (this.columns - 1) / 2);
        const dy = Math.abs(y - (this.rows - 1) / 2);
        return this.edits.get(`${dx},${dy}`) ?? this.pattern(dx, dy);
    }

    pattern(dx, dy) {
        const edge = (this.rows - 1) / 2 - dy;
        if (edge < BORDER) return this.border(dx, edge);

        // The cartouche around the name
        const out = Math.max(dx + Math.max(0, dy - 6) - Math.floor(nameWidth / 2) - 6, dy - 11);
        if (out <= 0 || out === 2) return DEEP;
        if (out === 1) return SECOND;
        if (out === 3) return FIELD;

        return this.diamonds(dx, dy);
    }

    /** Two kinds of stepped diamonds, set like bricks */
    diamonds(dx, dy) {
        const big = Math.abs(mod(dx + 13, 26) - 13) + Math.abs(mod(dy + 13, 26) - 13);
        const small = Math.abs(mod(dx, 26) - 13) + Math.abs(mod(dy, 26) - 13);
        if (big <= 1) return SECOND;
        if (big <= 3) return DEEP;
        if (big <= 5) return LIGHT;
        if (big <= 7) return ACCENT;
        if (big === 8 || big === 11) return DEEP;
        if (small <= 1) return LIGHT;
        if (small <= 3) return SECOND;
        if (small === 5) return DEEP;
        return FIELD;
    }

    border(dx, edge) {
        if (edge < 2 || edge === 12 || edge === 14) return DEEP;
        if (edge === 2 || edge === 13) return SECOND;
        const across = mod(dx, 18);
        const tooth = Math.abs(across - 9);
        const row = edge - 3;
        if (tooth + Math.abs(row - 3) <= 1) return SECOND;
        if (9 - tooth + Math.abs(row - 6) <= 1) return ACCENT;
        return tooth + row <= 8 ? FIELD : LIGHT;
    }

    /* Drawing */

    knot(x, y) {
        const { context, size, left, top } = this;
        // Hand-dyed wool changes a little from row to row (abrash) and from knot to knot
        const abrash = Math.sin(y * .21) * .9 + Math.sin(y * .077 + 2) * .8;
        const shade = Math.max(0, Math.min(4, Math.round(2 + abrash + (noise(x, y) - .5) * 1.8)));
        const gap = size >= 8 ? Math.max(1, Math.round(size / 11)) : 0;
        context.fillStyle = this.shades.get(this.yarnAt(x, y))[shade];
        context.fillRect(left + x * size, top + y * size, size - gap, size - gap);
        if (size >= 14) {
            context.fillStyle = "rgb(0 0 0 / .13)";
            context.fillRect(left + x * size + Math.floor((size - gap) / 2), top + y * size + gap, 1, size - gap * 2);
        }
    }

    row(y) {
        this.context.fillStyle = "#1a0a14";
        this.context.fillRect(0, this.top + y * this.size, this.canvas.width, this.size);
        for (let x = 0; x < this.columns; x++) this.knot(x, y);
    }

    draw() {
        cancelAnimationFrame(this.frame);
        for (let y = 0; y < this.rows; y++) this.row(y);
    }

    /** Weaves the carpet row by row from the bottom, like on a loom. */
    weave() {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return this.draw();
        cancelAnimationFrame(this.frame);
        const start = performance.now();
        let done = 0;
        const step = (now) => {
            const target = Math.min(this.rows, Math.ceil((now - start) / 1100 * this.rows));
            for (; done < target; done++) this.row(this.rows - 1 - done);
            if (done < this.rows) this.frame = requestAnimationFrame(step);
        };
        this.frame = requestAnimationFrame(step);
    }

    /* Weaving by hand */

    knotAt(event) {
        const box = this.canvas.getBoundingClientRect();
        const scale = this.canvas.width / box.width;
        return {
            x: Math.floor(((event.clientX - box.left) * scale - this.left) / this.size),
            y: Math.floor(((event.clientY - box.top) * scale - this.top) / this.size)
        };
    }

    tie({ x, y }) {
        if (x < 0 || y < 0 || x >= this.columns || y >= this.rows) return;
        const dx = Math.abs(x - (this.columns - 1) / 2);
        const dy = Math.abs(y - (this.rows - 1) / 2);
        if (!this.shades.has(this.yarn)) this.shades.set(this.yarn, spin(this.yarn));
        this.edits.set(`${dx},${dy}`, this.yarn);
        for (const column of new Set([x, this.columns - 1 - x])) {
            for (const row of new Set([y, this.rows - 1 - y])) this.knot(column, row);
        }
    }

    unpick() {
        this.edits.clear();
        this.draw();
    }

    /** The carpet as KnotVision writes it: an 8-bit indexed BMP, index 0 black and unused,
        the yarns from 1 with the colours tied by hand after them, reed 40 and density 50 as points per metre. */
    bmp() {
        const yarns = [...YARNS.keys(), ...new Set(this.edits.values())];
        const numbers = new Map(yarns.map((yarn, i) => [yarn, i + 1]));
        const stride = Math.ceil(this.columns / 4) * 4;
        const offset = 14 + 40 + 1024;
        const bytes = new Uint8Array(offset + stride * this.rows);
        const view = new DataView(bytes.buffer);
        bytes.set([0x42, 0x4d]);
        view.setUint32(2, bytes.length, true);
        view.setUint32(10, offset, true);
        view.setUint32(14, 40, true);
        view.setInt32(18, this.columns, true);
        view.setInt32(22, this.rows, true);
        view.setUint16(26, 1, true);
        view.setUint16(28, 8, true);
        view.setUint32(34, stride * this.rows, true);
        view.setInt32(38, 400, true);
        view.setInt32(42, 500, true);
        yarns.forEach((yarn, i) => {
            const value = parseInt((this.colours[yarn] ?? yarn).slice(1), 16);
            view.setUint32(14 + 40 + (i + 1) * 4, value, true); // little endian: blue, green, red, 0
        });
        for (let y = 0; y < this.rows; y++) {
            const line = offset + (this.rows - 1 - y) * stride;
            for (let x = 0; x < this.columns; x++) bytes[line + x] = numbers.get(this.yarnAt(x, y));
        }
        return new Blob([bytes], { type: "image/bmp" });
    }
}

/** The end of the same carpet, hanging from the bar on the project pages: border and fringe only. */
export class Edge extends Loom {
    dye() {
        super.dye();
        // The fringe lies on the page, so it takes the page's text colour to stay visible
        this.colours[LIGHT] = getComputedStyle(this.canvas).color;
    }

    measure() {
        const ratio = Math.min(window.devicePixelRatio || 1, 3);
        this.width = this.canvas.clientWidth;
        const pixels = Math.round(this.width * ratio);
        this.size = Math.max(2, Math.round(4 * ratio));
        this.columns = Math.ceil(pixels / this.size) | 1;
        this.rows = this.above + BORDER;
        this.left = Math.floor((pixels - this.columns * this.size) / 2);
        this.canvas.width = pixels;
        this.canvas.height = (this.rows + FRINGE) * this.size;
        this.canvas.style.height = `${this.canvas.height / ratio}px`;
    }

    yarnAt(x, y) {
        const dx = Math.abs(x - (this.columns - 1) / 2);
        const edge = this.rows - 1 - y;
        return edge < BORDER ? this.border(dx, edge) : this.diamonds(dx, edge - BORDER);
    }

    fringe() {
        const { context, size, left, rows } = this;
        context.clearRect(0, rows * size, this.canvas.width, FRINGE * size);
        context.strokeStyle = this.colours[LIGHT];
        context.lineWidth = Math.max(1, size * .22);
        context.lineCap = "round";
        context.beginPath();
        for (let x = 0; x < this.columns; x++) {
            const from = left + (x + .5) * size;
            const tied = left + (Math.floor(x / 4) * 4 + 2 + (mod(x, 4) - 1.5) * .25) * size;
            const end = tied + (mod(x, 4) - 1.5) * size * .55 + (noise(x, 7) - .5) * size;
            context.moveTo(from, rows * size);
            context.lineTo(tied, (rows + 1.4) * size);
            context.lineTo(end, (rows + 4 + noise(x, 3) * 1.7) * size);
        }
        context.stroke();
    }

    draw() {
        super.draw();
        this.fringe();
    }

    weave() { this.draw(); }

    tie() { /* only the carpet on the home page can be woven into */ }
}
