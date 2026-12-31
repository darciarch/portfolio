// The emulated PC of vm.js, in a thread of its own, so that the page never has to wait for Linux.
//
// The page sends { task, detail }, with an id if it wants an answer, and gets back { id, result } or { id, error }.
// Without being asked it hears { progress } while the snapshot comes in, and { line } when the machine says something.
// The page loads this file as vm-worker.js?use-scheduling-api: v86 looks for these words in the address to know whether
// it may use the scheduler of the browser. It takes its time a millisecond at a time, and without the scheduler it
// sends a message to yet another thread and waits for the reply before every one of them.

const MB = 1e6;
const FRAME = 25; // ms between two looks at the screen, a little less than the machine takes to draw a new picture

let emulator, build, files, desktop;
let painting; // the timer that looks at the screen while the machine runs

/** The snapshot, whose pieces are fetched side by side. The browser keeps them, so a second time nothing is downloaded. */
async function fetchSnapshot() {
    const { size } = build.snapshots[desktop];
    const whole = new Uint8Array(size);
    let read = 0, told = -1;
    await Promise.all(Array.from({ length: Math.ceil(size / build.part) }, async (_, i) => {
        const url = `${files}${desktop}-${i}.zst`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        for (let at = i * build.part, reader = response.body.getReader(); ;) {
            const { done, value } = await reader.read();
            if (done) break;
            whole.set(value, at);
            at += value.length;
            read += value.length;
            if (Math.floor(read / MB) !== told) postMessage({ progress: told = Math.floor(read / MB) });
        }
    }));
    return whole.buffer;
}

/** Draws what has changed on the screen of the machine since the last time. */
const paint = () => emulator.v86.cpu.devices.vga.screen_fill_buffer();

const tasks = {
    /** Puts the machine together as the snapshot left it, without starting it. */
    async load({ canvas, ...options }) {
        ({ build, files, desktop } = options);
        const [{ V86 }, buffer] = await Promise.all([import(`${files}libv86.mjs`), fetchSnapshot()]);
        const snapshot = { buffer };
        emulator = new V86({
            wasm_path: `${files}v86.wasm`,
            memory_size: build.memory, vga_memory_size: build.video, uart1: true,
            hda: { url: `${files}disk/.img.zst`, async: true, size: build.disk, use_parts: true, fixed_chunk_size: build.chunk },
            net_device: { type: "virtio", relay_url: "fetch" },
            initial_state: snapshot,
            disable_keyboard: true, disable_mouse: true, disable_speaker: true, autostart: false
        });
        await new Promise((ready, failed) => {
            emulator.add_listener("emulator-loaded", ready);
            emulator.add_listener("download-error", () => failed(new Error("a part of v86 is missing")));
            // This is all that v86 lets out when the browser has no room for the machine's memory
            addEventListener("unhandledrejection", ({ reason }) => failed(reason), { once: true });
        });
        snapshot.buffer = null; // v86 holds on to its options, and they would keep all of it in memory

        // The machine cannot encrypt what it asks the browser to fetch, but the browser can
        emulator.network_adapter.fetch = (url, options) => fetch(url.replace(/^http:/, "https:"), options);

        // Outside of a page v86 has a screen that shows nothing, so the picture goes on the canvas from here
        const screen = canvas.getContext("2d", { alpha: false });
        emulator.screen_adapter.update_buffer = (layers) => {
            for (const { image_data: image, screen_x, screen_y, buffer_x, buffer_y, buffer_width, buffer_height } of layers) {
                screen.putImageData(image, screen_x - buffer_x, screen_y - buffer_y, buffer_x, buffer_y, buffer_width, buffer_height);
            }
        };
        paint();

        let line = "";
        emulator.add_listener("serial1-output-byte", (byte) => {
            if (byte !== 10) { line += String.fromCharCode(byte); return; }
            postMessage({ line: line.trim() });
            line = "";
        });
    },

    /** Puts the machine back to how the snapshot left it. */
    async reload() {
        await emulator.restore_state(await fetchSnapshot());
        paint();
    },

    async run() {
        await emulator.run();
        painting ??= setInterval(paint, FRAME);
    },
    async stop() {
        await emulator.stop();
        clearInterval(painting);
        painting = undefined;
        paint();
    },

    type: (text) => emulator.serial0_send(text),
    keys: (codes) => emulator.keyboard_send_scancodes(codes),
    point([x, y]) {
        emulator.bus.send("mouse-absolute", [x, y, build.width, build.height]);
        emulator.bus.send("mouse-delta", [1, 0]); // the position is only read when the mouse says that it moved
    },
    buttons: (held) => emulator.bus.send("mouse-click", held),
    wheel: (turn) => emulator.bus.send("mouse-wheel", [turn, 0])
};

addEventListener("message", async ({ data: { id, task, detail } }) => {
    try {
        const result = await tasks[task](detail);
        if (id) postMessage({ id, result });
    } catch (error) {
        if (!id) throw error;
        postMessage({ id, error: String(error?.message ?? error) });
    }
});
