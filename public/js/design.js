// A flat carpet design, 2:3, drawn with smooth curves: the kind of image KnotVision turns
// into loom points. Used as the sample on the live page and for the sketch on the home page.

export const SAMPLE_YARNS = { field: "#8e1b34", deep: "#2b0f2e", cream: "#ffe7d6", teal: "#2fa7a8", gold: "#efa23a" };

export function drawDesign(canvas, yarns = SAMPLE_YARNS) {
    const c = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    const k = w / 120;
    const cx = w / 2, cy = h / 2;
    const { field, deep, cream, teal, gold } = yarns;

    const closed = (n, point, colour) => {
        c.beginPath();
        for (let i = 0; i < n; i++) c.lineTo(...point(i / n * 2 * Math.PI));
        c.closePath();
        c.fillStyle = colour;
        c.fill();
    };
    const frame = (margin, colour) => {
        c.fillStyle = colour;
        c.fillRect(margin * k, margin * k, w - 2 * margin * k, h - 2 * margin * k);
    };
    const flower = (x, y, r, petals, outer, inner, turn = 0) => {
        closed(petals * 24, (a) => {
            const q = r * k * (.74 + .26 * Math.cos(petals * a));
            return [x + q * Math.cos(a + turn), y + q * Math.sin(a + turn)];
        }, outer);
        closed(48, (a) => [x + r * k * .42 * Math.cos(a), y + r * k * .42 * Math.sin(a)], inner);
    };
    const scallop = (rx, ry, lobes, depth, colour) => closed(1440, (a) => {
        const q = 1 - depth + depth * Math.abs(Math.cos(lobes * a / 2));
        return [cx + rx * k * q * Math.cos(a), cy + ry * k * q * Math.sin(a)];
    }, colour);

    // Border
    [[0, deep], [5, cream], [6.5, teal], [16.5, cream], [18, field]].forEach(([m, colour]) => frame(m, colour));
    const m = 11.5 * k;
    const along = 8, down = 13;
    for (let i = 0; i <= along; i++) {
        const x = m + (w - 2 * m) * i / along;
        for (const y of [m, h - m]) flower(x, y, 3.6, 8, i % 2 ? cream : gold, field);
    }
    for (let j = 1; j < down; j++) {
        // Counted from the nearer end, so both halves match
        const y = m + (h - 2 * m) * j / down;
        for (const x of [m, w - m]) flower(x, y, 3.6, 8, Math.min(j, down - j) % 2 ? cream : gold, field);
    }

    // Corners
    for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
            const x = cx + sx * (w / 2 - 18 * k), y = cy + sy * (h / 2 - 18 * k);
            for (const [r, colour] of [[27, cream], [25.6, teal], [18, cream], [16.6, deep]]) {
                c.beginPath();
                c.moveTo(x, y);
                for (let i = 0; i <= 90; i++) {
                    const a = i / 90 * Math.PI / 2;
                    const q = r * k * (.92 + .08 * Math.cos(12 * a));
                    c.lineTo(x - sx * q * Math.sin(a), y - sy * q * Math.cos(a));
                }
                c.closePath();
                c.fillStyle = colour;
                c.fill();
            }
            flower(x - sx * 7 * k, y - sy * 7 * k, 4.6, 8, gold, field);
        }
    }

    // Medallion
    scallop(39, 60, 16, .12, cream);
    scallop(37.6, 58.6, 16, .12, deep);
    scallop(28, 43, 12, .16, gold);
    scallop(26.4, 41.4, 12, .16, field);
    for (let i = 0; i < 16; i++) {
        const a = (i + .5) / 16 * 2 * Math.PI;
        flower(cx + 31 * k * Math.cos(a), cy + 48.5 * k * Math.sin(a), 2.5, 6, teal, cream);
    }
    c.strokeStyle = cream;
    c.lineWidth = 1.2 * k;
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * 2 * Math.PI;
        const x = cx + 20 * k * Math.cos(a), y = cy + 31 * k * Math.sin(a);
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(x, y);
        c.stroke();
        flower(x, y, 2.8, 6, cream, gold);
    }
    scallop(14, 20, 8, .2, cream);
    scallop(12.5, 18.4, 8, .2, teal);
    flower(cx, cy, 8, 8, cream, field);
    flower(cx, cy, 2.6, 8, gold, deep);
}
