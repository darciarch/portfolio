import { Python, reporter } from "/js/python.js";
import { drawDesign } from "/js/design.js";
import { language, t } from "/js/lang.js";

const $ = (id) => document.getElementById(id);
const LONGEST = 3000; // px; larger photos would not fit into the browser's memory

const report = reporter($("status"), $("log"));
const python = new Python(
    { repo: "KnotVision_v3", packages: ["numpy", "scipy", "pillow"], harness: "harness.py" },
    { onProgress: (...step) => report.onProgress(...step), onLog: (line) => report.onLog(line) }
);

let design; // PNG blob
let result;

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

function show(blob) {
    design = blob;
    URL.revokeObjectURL($("design").src);
    $("design").src = URL.createObjectURL(blob);
}

const sample = Object.assign(document.createElement("canvas"), { width: 1200, height: 1800 });
drawDesign(sample);
const loaded = toBlob(sample).then(show);

$("file").addEventListener("change", async () => {
    const [file] = $("file").files;
    if (!file) return;
    try {
        const image = await createImageBitmap(file);
        const scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
        const canvas = Object.assign(document.createElement("canvas"), {
            width: Math.round(image.width * scale), height: Math.round(image.height * scale)
        });
        const pen = canvas.getContext("2d");
        pen.fillStyle = "#fff";
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(image, 0, 0, canvas.width, canvas.height);
        show(await toBlob(canvas));
        // The converter wants a carpet with the ratio of the image
        const { width, height } = $("form").elements;
        height.value = Math.round(width.value * canvas.height / canvas.width * 10) / 10;
        report.say(() => t("{file}, {width} × {height} px. The height was set to match it.", { file: file.name, width: canvas.width, height: canvas.height }));
    } catch {
        report.say("This file could not be read as an image.");
    }
});

$("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await loaded;
    const options = Object.fromEntries(new FormData($("form")));
    options.stretch = $("form").elements.stretch.checked;
    $("run").disabled = true;
    $("log").textContent = "";
    try {
        report.say("Starting …", true);
        await python.start();
        report.say("Converting …", true);
        const before = performance.now();
        result = await python.call("weave", new Uint8Array(await design.arrayBuffer()), options);
        draw();
        const { columns, rows, palette } = result, seconds = (performance.now() - before) / 1000;
        report.say(() => t("{columns} × {rows} points, {yarns} yarns, converted in {seconds} s.", {
            columns, rows, yarns: palette.length,
            seconds: seconds.toLocaleString(language(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
        }));
    } catch (error) {
        report.say(error.message);
    } finally {
        $("run").disabled = false;
    }
});

function draw() {
    const { columns, rows, labels, palette } = result;
    const canvas = $("woven");
    canvas.width = columns;
    canvas.height = rows;
    const picture = new ImageData(columns, rows);
    for (let i = 0; i < labels.length; i++) {
        const [r, g, b] = palette[labels[i]];
        picture.data.set([r, g, b, 255], i * 4);
    }
    canvas.getContext("2d").putImageData(picture, 0, 0);

    // A point is not square: 10 cm hold `reed` of them across and `density` along
    const { reed, density } = $("form").elements;
    canvas.style.aspectRatio = `${columns / reed.value} / ${rows / density.value}`;
    zoom();
    $("empty").hidden = true;
    $("scroll").hidden = $("result").hidden = false;
    listYarns();
}

function listYarns() {
    const { palette, shares } = result;
    $("yarns").replaceChildren(...palette.map((rgb, i) => {
        const item = document.createElement("li");
        const swatch = document.createElement("i");
        swatch.style.background = `rgb(${rgb.join(" ")})`;
        const hex = rgb.map((value) => value.toString(16).padStart(2, "0")).join("").toUpperCase();
        item.append(swatch, `#${hex}, ${shares[i].toLocaleString(language(), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);
        return item;
    }));
}
document.addEventListener("language", () => { if (result) listYarns(); });

function zoom() {
    const box = $("scroll");
    const x = (box.scrollLeft + box.clientWidth / 2) / (box.scrollWidth || 1);
    const y = (box.scrollTop + box.clientHeight / 2) / (box.scrollHeight || 1);
    $("woven").style.width = `${$("zoom").value * 100}%`;
    box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2;
    box.scrollTop = y * box.scrollHeight - box.clientHeight / 2;
}
$("zoom").addEventListener("input", zoom);

function save(data, name, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$("bmp").addEventListener("click", () => save(result.bmp, `design-${result.columns}x${result.rows}.bmp`, "image/bmp"));
$("palette").addEventListener("click", () => save(result.text, "design_palette.txt", "text/plain"));
