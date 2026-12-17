// Wallpapers drawn in code, and the palette the shell takes from one.

const noise = (seed) => (n) => {
    const value = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return value - Math.floor(value);
};

/** A mountain line between 0 and 1: straight slopes, broken up by smaller ones */
function ridge(seed, peaks) {
    const random = noise(seed);
    return (x) => {
        let height = 0, strength = .55, scale = peaks;
        for (let octave = 0; octave < 5; octave++) {
            const at = x * scale, n = Math.floor(at), part = at - n;
            height += strength * (random(n + octave * 57) * (1 - part) + random(n + 1 + octave * 57) * part);
            strength *= .46;
            scale *= 2.3;
        }
        return height;
    };
}

export const scenes = [
    { name: "Dusk ridge", sky: ["#150a45", "#7b1d86", "#ff6a7d"], stars: true, sun: ["#ffd2ae", .7, .42, .05],
        ridges: [["#ff6a6f", "#a52a6a", .42, .34, 3], ["#8a2a9c", "#4a2090", .6, .2, 5], ["#3a2a94", "#1d1560", .72, .16, 7]], ground: "#0b0629", trees: true },
    { name: "Cold fjord", sky: ["#0c3350", "#4b97ad", "#ffdcae"], sun: ["#fff3d4", .3, .4, .045],
        ridges: [["#8fbcc4", "#4f8fa3", .44, .3, 3], ["#3f7f96", "#245f7a", .56, .24, 4], ["#1f566e", "#113c53", .68, .2, 6]], water: ["#2f8aa6", "#0d3347"], ground: "#08222f", trees: true },
    { name: "Red dunes", sky: ["#ff9b4a", "#ffc06b", "#ffe0a0"], sun: ["#fff6da", .62, .34, .075],
        ridges: [["#f0884a", "#d55a38", .55, .13, 1.6], ["#c94f35", "#9c3431", .66, .16, 1.3], ["#8a2c33", "#5a1a2b", .8, .15, 1.1]], ground: "#3a0f1f" },
    { name: "Moss valley", sky: ["#8fc9b5", "#cfe8c6", "#f5f2cf"], sun: ["#fffbe2", .45, .3, .05],
        ridges: [["#8fc09a", "#5f9f7e", .42, .28, 3], ["#4f9170", "#2f7058", .56, .24, 4], ["#2a6a50", "#164a3a", .7, .2, 5]], ground: "#0b2c24", trees: true }
];

export function paint(canvas, scene) {
    const c = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    const down = (from, to, colours) => {
        const gradient = c.createLinearGradient(0, from, 0, to);
        colours.forEach((colour, i) => gradient.addColorStop(i / (colours.length - 1), colour));
        return gradient;
    };
    c.fillStyle = down(0, h * .72, scene.sky);
    c.fillRect(0, 0, w, h);

    if (scene.stars) {
        const random = noise(9);
        c.fillStyle = "#fff";
        for (let i = 0; i < 170; i++) {
            c.globalAlpha = .25 + random(i * 3 + 2) * .7;
            c.beginPath();
            c.arc(random(i * 3) * w, random(i * 3 + 1) ** 1.4 * h * .46, (.4 + random(i) * .9) * h / 900, 0, 7);
            c.fill();
        }
        c.globalAlpha = 1;
    }
    const [glow, sx, sy, size] = scene.sun;
    c.fillStyle = glow;
    c.beginPath();
    c.arc(sx * w, sy * h, size * h * 1.2, 0, 7);
    c.fill();

    scene.ridges.forEach(([top, bottom, level, rise, peaks], i) => {
        const line = ridge(i * 13 + scene.name.length, peaks * Math.max(1, w / h / 1.6));
        const y = (x) => h * (level + rise * (.5 - line(x / w)));
        c.beginPath();
        c.moveTo(0, h);
        for (let x = 0; x <= w; x += 2) c.lineTo(x, y(x));
        c.lineTo(w, h);
        c.closePath();
        c.fillStyle = down(h * (level - rise * .4), h * (level + rise), [top, bottom]);
        c.fill();
    });

    if (scene.water) {
        c.fillStyle = down(h * .8, h, scene.water);
        c.fillRect(0, h * .8, w, h * .2);
        const random = noise(4);
        c.fillStyle = scene.sky[2];
        for (let i = 0; i < 46; i++) {
            const depth = random(i + 80);
            c.globalAlpha = .1 + random(i) * .25;
            c.fillRect(sx * w + (random(i + 40) - .5) * w * .34 * (.3 + depth), h * (.8 + depth * .18), w * .05 * (.4 + depth), Math.max(1, h * .0022));
        }
        c.globalAlpha = 1;
    }

    const ground = ridge(31, 3);
    const floor = (x) => h * (.97 - .07 * ground(x / w));
    c.fillStyle = scene.ground;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) c.lineTo(x, floor(x));
    c.lineTo(w, h);
    c.fill();
    if (scene.trees) {
        const random = noise(17);
        for (let i = 0; i < 26; i++) {
            // Dense at both sides, open in the middle
            const side = random(i) ** 1.7 * .34;
            const x = (i % 2 ? side : 1 - side) * w;
            const tall = h * (.14 + random(i + 50) * .3 * (1 - side * 2));
            const base = floor(x) + h * .02;
            c.beginPath();
            c.moveTo(x, base - tall);
            const steps = 9;
            for (let s = 1; s <= steps; s++) {
                const reach = tall * .19 * s / steps, level = base - tall + tall * .92 * s / steps;
                c.lineTo(x + reach, level);
                c.lineTo(x + reach * .45, level - tall * .02);
            }
            for (let s = steps; s >= 1; s--) {
                const reach = tall * .19 * s / steps, level = base - tall + tall * .92 * s / steps;
                c.lineTo(x - reach * .45, level - tall * .02);
                c.lineTo(x - reach, level);
            }
            c.fill();
            c.fillRect(x - tall * .012, base - tall * .1, tall * .024, tall * .14);
        }
    }
}

/* The palette: scripts/wallpapers.py from the repository, in JavaScript */

const colour = (hue, lightness, saturation) =>
    `hsl(${(((hue % 1) + 1) % 1 * 360).toFixed(1)} ${(saturation * 100).toFixed(1)}% ${(lightness * 100).toFixed(1)}%)`;

/** Centre of the fullest 30 degree stretch of the colour wheel */
function strongestHue(hues, weight) {
    const counts = new Float64Array(36);
    hues.forEach((hue, i) => { counts[Math.min(35, Math.floor(hue * 36))] += weight(i); });
    let best = 0, most = -1;
    for (let i = 0; i < 36; i++) {
        const sum = counts[i] + counts[(i + 35) % 36] + counts[(i + 1) % 36];
        if (sum > most) { most = sum; best = i; }
    }
    return (best + .5) / 36;
}

export function palette(image) {
    const small = Object.assign(document.createElement("canvas"), { width: 96, height: 54 });
    const c = small.getContext("2d", { willReadFrequently: true });
    c.drawImage(image, 0, 0, 96, 54);
    const { data } = c.getImageData(0, 0, 96, 54);
    const hue = [], saturation = [], value = [], vivid = [];
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
        const high = Math.max(r, g, b), span = high - Math.min(r, g, b);
        const h = !span ? 0 : high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
        hue.push(h / 6);
        saturation.push(high ? span / high : 0);
        value.push(high);
        vivid.push(span);
    }
    const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
    const distance = (a, b) => Math.abs(((a - b + 1.5) % 1) - .5);

    const gray = mean(vivid) < .12;
    const base = strongestHue(hue, (i) => saturation[i] * (1 - value[i]) + .02 * vivid[i]);
    const accent = strongestHue(hue, (i) => vivid[i] ** 3);
    const far = hue.map((h) => distance(h, accent) > 1 / 6);
    const enough = far.filter((is, i) => is && vivid[i] > .25).length > .01 * hue.length;
    const second = enough ? strongestHue(hue, (i) => far[i] ? vivid[i] ** 3 : 0) : accent + .42;
    const soft = Math.min(1, mean(saturation) * 1.6);
    const rich = gray ? .3 : .35 + .65 * Math.min(1, Math.max(...vivid) * 1.2);

    return {
        ink: colour(base, .075, .7 * soft), tint: colour(base, .83, .95 * soft),
        text: colour(base, .965, .9 * soft), dim: colour(base, .76, .42 * soft), faint: colour(base, .57, .32 * soft),
        coral: colour(accent, .67, rich), peak: colour(accent, .84, rich), water: colour(second, .66, rich),
        violet: colour(base, .45, .54 * soft), violetDark: colour(base, .33, .6 * soft)
    };
}
