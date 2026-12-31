// A PC in the page. v86 emulates it, Linux runs on it, and on that runs a project as it is on GitHub. vm/build.sh makes
// what it needs: the disk, cut into pieces of which only the ones in use are fetched, and a snapshot of the machine
// with its desktop already open, so that nobody has to wait for Linux to start.

const BUILD = "/vm/current.json";
const MB = 1e6;
// Languages whose keyboards differ from the American one, with the names that Linux has for them
const LAYOUTS = { tr: "tr", de: "de", fr: "fr", es: "es", it: "it", sv: "se", nb: "no", da: "dk", fi: "fi", hu: "hu" };
const make = (tag, properties = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...children);
    return element;
};

// A page that was left but kept lies hidden in its frame, see pages.js
const frame = window.frameElement?.matches(".page-frame") ? window.frameElement : null;
const outOfSight = () => document.hidden || Boolean(frame && !frame.classList.contains("shown"));

/** Fetches the pieces of a file side by side and puts them together. */
async function fetchParts(urls, size, progress) {
    const whole = new Uint8Array(size);
    let read = 0;
    await Promise.all(urls.map(async ([url, start]) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        for (let at = start, reader = response.body.getReader(); ;) {
            const { done, value } = await reader.read();
            if (done) break;
            whole.set(value, at);
            at += value.length;
            progress(read += value.length);
        }
    }));
    return whole.buffer;
}

/** Turns <section class="machine" data-desktop="shell"> into the machine whose desktop has that name. */
export async function machine(section) {
    const { desktop } = section.dataset;
    const monitor = section.querySelector(".monitor");
    const note = make("p", { className: "status", role: "status" });
    const button = make("button", { className: "button", hidden: true });
    const cover = make("div", { className: "cover" }, note, button);
    // v86 wants an element for its text screen and a canvas, in this order
    const canvas = make("canvas");
    const tube = make("div", { className: "tube" }, make("div"), canvas);
    monitor.append(tube, cover);

    /** Shows a message over the screen, or none. A label puts a button under it, and the promise waits for its click. */
    function say(text, { busy = false, label } = {}) {
        cover.hidden = !text;
        note.textContent = text ?? "";
        note.toggleAttribute("data-busy", busy);
        button.hidden = !label;
        button.textContent = label ?? "";
        return label && new Promise((pressed) => { button.onclick = pressed; });
    }

    let build;
    try {
        const response = await fetch(BUILD, { cache: "no-cache" });
        if (!response.ok) throw new Error(`${BUILD} answered ${response.status}`);
        build = await response.json();
        if (typeof WebAssembly !== "object") throw new Error("no WebAssembly");
    } catch (error) {
        console.warn("The machine cannot start:", error);
        section.classList.add("still");
        say(section.dataset.still);
        return;
    }

    const files = `/vm/${build.id}/`, { width, height, snapshots: { [desktop]: snapshot } } = build;
    const megabytes = Math.round(snapshot.size / MB);
    // Not without asking where data costs money, or where the screen is too small to read much of it
    if (navigator.connection?.saveData || matchMedia("(max-width: 700px), (max-height: 500px)").matches) {
        await say(`Linux in your browser is a download of ${megabytes} MB.`, { label: "Start it" });
    }

    let emulator;
    const type = (command) => emulator.serial0_send(`${command}\n`);
    const setClock = () => {
        const now = new Date();
        type(`page time ${(now / 1000 - now.getTimezoneOffset() * 60).toFixed(2)} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
    };

    // v86 passes on which key was pressed, not which letter, so the machine has to know the layout. Browsers do not tell
    // it, but the language is a good guess, and some say at least what a few of the keys are.
    async function setKeys() {
        const layout = LAYOUTS[navigator.language.slice(0, 2)];
        const keys = await navigator.keyboard?.getLayoutMap?.().catch(() => {});
        if (layout && keys?.get("Semicolon") !== ";") type(`page keys ${layout}`);
    }

    /* What the machine says, a line at a time */
    let off = false; // asleep or shut down from inside
    const lines = {
        brightness: (value) => { tube.style.filter = `brightness(${(.25 + .75 * value / 1000).toFixed(3)})`; },
        cursor: (name) => { monitor.style.cursor = name; },
        async suspend() {
            off = true;
            await emulator.stop();
            await say("The machine is asleep.", { label: "Wake it up" });
            off = false;
            say();
            await rest();
            monitor.focus({ preventScroll: true });
        },
        async poweroff() {
            off = true;
            await emulator.stop();
            await say("The machine is off.", { label: "Turn it on" });
            await restart();
            monitor.focus({ preventScroll: true });
        },
        reboot: () => restart(),
        locked() {
            say("The screen is locked. There is no password.", { label: "Unlock it" });
            button.onclick = () => {
                emulator.keyboard_send_scancodes([0x1c, 0x9c]); // Enter, down and up
                monitor.focus({ preventScroll: true });
            };
        },
        unlocked: () => say()
    };
    let line = "";
    function hear(byte) {
        if (byte !== 10) { line += String.fromCharCode(byte); return; }
        const [word, ...details] = line.trim().split(" ");
        line = "";
        if (Object.hasOwn(lines, word)) lines[word](...details);
    }

    let resting = Promise.resolve();
    /** Stops the machine while nobody can see it and lets it go on afterwards. */
    function rest() {
        return resting = resting.then(async () => {
            if (off || !emulator) return;
            if (outOfSight()) return emulator.stop();
            if (emulator.is_running()) return;
            await emulator.run();
            setClock();
        });
    }

    /** The snapshot. The browser keeps it, so a second time it does not come over the network. */
    const fetchSnapshot = () => {
        const progress = (read) => say(`Starting Linux: ${Math.floor(read / MB)} of ${megabytes} MB`, { busy: true });
        progress(0);
        const parts = Array.from({ length: Math.ceil(snapshot.size / build.part) }, (_, i) => [`${files}${desktop}-${i}.zst`, i * build.part]);
        return fetchParts(parts, snapshot.size, progress);
    };

    const giveUp = (error) => {
        console.error(error);
        section.classList.remove("on");
        section.classList.add("still");
        say("Linux could not be started in this browser. A reload may help.");
    };

    async function restart() {
        off = true;
        await emulator.stop();
        try {
            await emulator.restore_state(await fetchSnapshot());
        } catch (error) {
            return giveUp(error);
        }
        off = false;
        say();
        tube.style.filter = "";
        await rest();
        await setKeys();
    }

    try {
        const [{ V86 }, buffer] = await Promise.all([import(`${files}libv86.mjs`), fetchSnapshot()]);
        say("Starting Linux", { busy: true });
        emulator = new V86({
            wasm_path: `${files}v86.wasm`,
            memory_size: build.memory, vga_memory_size: build.video, uart1: true,
            hda: { url: `${files}disk/.img.zst`, async: true, size: build.disk, use_parts: true, fixed_chunk_size: build.chunk },
            net_device: { type: "virtio", relay_url: "fetch" },
            initial_state: { buffer },
            screen_container: tube, disable_mouse: true, disable_speaker: true, autostart: false
        });
        await new Promise((ready, failed) => {
            emulator.add_listener("emulator-ready", ready);
            emulator.add_listener("download-error", failed);
            // This is all that v86 lets out when the browser has no room for the machine's memory
            addEventListener("unhandledrejection", ({ reason }) => failed(reason), { once: true });
        });
        // The machine cannot encrypt what it asks the browser to fetch, but the browser can
        const { network_adapter: network } = emulator;
        network.fetch = (url, options) => fetch(url.replace(/^http:/, "https:"), options);
        emulator.add_listener("serial1-output-byte", hear);
    } catch (error) {
        return giveUp(error);
    }

    emulator.keyboard_set_enabled(false);
    connect(monitor, canvas, emulator, width, height);
    await rest();
    say();
    section.classList.add("on");
    setKeys();
    document.addEventListener("visibilitychange", rest);
    if (frame) new MutationObserver(rest).observe(frame, { attributeFilter: ["class"] });

    for (const key of section.querySelectorAll("[data-type]")) {
        key.addEventListener("click", () => { type(key.dataset.type); monitor.focus({ preventScroll: true }); });
    }
    section.querySelector("[data-full]")?.addEventListener("click", async () => {
        await monitor.requestFullscreen();
        monitor.focus();
        // Only in full screen can a page have Escape and the Super key, and turn a phone on its side. A page in a frame
        // has to ask for the keys through the page around it.
        (frame ? parent : window).navigator.keyboard?.lock?.(["Escape", "MetaLeft", "MetaRight"]).catch(() => {});
        screen.orientation?.lock?.("landscape").catch(() => {});
    });
}

/** The visitor's mouse and keyboard, plugged into the machine */
function connect(monitor, canvas, emulator, width, height) {
    const { bus } = emulator;
    const held = [false, false, false];
    const move = ({ clientX, clientY }) => {
        const { left, top, width: w, height: h } = canvas.getBoundingClientRect();
        const within = (value, size) => Math.max(0, Math.min(size - 1, Math.round(value * size)));
        bus.send("mouse-absolute", [within((clientX - left) / w, width), within((clientY - top) / h, height), width, height]);
        bus.send("mouse-delta", [1, 0]); // the position is only read when the mouse says that it moved
    };
    const press = (event, down) => {
        if (event.button > 2) return;
        event.preventDefault();
        move(event);
        held[event.button] = down;
        bus.send("mouse-click", [...held]);
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", (event) => {
        canvas.setPointerCapture(event.pointerId);
        monitor.focus({ preventScroll: true });
        press(event, true);
    });
    canvas.addEventListener("pointerup", (event) => press(event, false));
    canvas.addEventListener("pointercancel", () => bus.send("mouse-click", held.fill(false)));
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    // The wheel turns the page until the machine has been clicked
    canvas.addEventListener("wheel", (event) => {
        if (document.activeElement !== monitor) return;
        event.preventDefault();
        bus.send("mouse-wheel", [-Math.sign(event.deltaY), 0]);
    }, { passive: false });

    monitor.addEventListener("focus", () => emulator.keyboard_set_enabled(true));
    monitor.addEventListener("blur", () => {
        emulator.keyboard_set_enabled(false);
        dispatchEvent(new Event("blur")); // v86 lets go of the keys that are down when the window loses the focus
    });
    // While the machine has the keyboard even Tab belongs to it, so there has to be a way out
    monitor.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !event.shiftKey) return;
        event.stopPropagation();
        event.preventDefault();
        monitor.blur();
    });
}

for (const section of document.querySelectorAll(".machine")) machine(section);
