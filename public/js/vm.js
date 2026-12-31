// A PC in the page. v86 emulates it, Linux runs on it, and on that runs a project as it is on GitHub. vm/build.sh makes
// what it needs: the disk, cut into pieces of which only the ones in use are fetched, and a snapshot of the machine
// with its desktop already open, so that nobody has to wait for Linux to start. The PC itself runs in vm-worker.js.

import { t, write } from "./lang.js";

const BUILD = "/vm/current.json";
const MB = 1e6;
const LOADING = "Starting Linux: {done} of {size} MB";
const IDLE = 120000; // ms without the visitor doing anything, after which the machine rests
const MOUSE = 30; // ms between two positions of the mouse, as the machine draws no faster than that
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

/** The thread that emulates the PC. Whatever it says without being asked goes to hear(). */
function startWorker(hear) {
    const worker = new Worker("/js/vm-worker.js?use-scheduling-api", { type: "module" });
    const waiting = new Map(); // id -> what to do with the answer
    let last = 0;
    worker.onmessage = ({ data }) => {
        if (!data.id) return hear(data);
        const { done, failed } = waiting.get(data.id);
        waiting.delete(data.id);
        if ("error" in data) failed(new Error(data.error));
        else done(data.result);
    };
    worker.onerror = ({ message }) => {
        for (const { failed } of waiting.values()) failed(new Error(message || "vm-worker.js could not be loaded"));
        waiting.clear();
    };
    return {
        tell: (task, detail) => worker.postMessage({ task, detail }),
        ask: (task, detail, transfer = []) => new Promise((done, failed) => {
            waiting.set(++last, { done, failed });
            worker.postMessage({ id: last, task, detail }, transfer);
        }),
        end: () => worker.terminate()
    };
}

/** Turns <section class="machine" data-desktop="shell"> into the machine whose desktop has that name. */
export async function machine(section) {
    const { desktop } = section.dataset;
    const monitor = section.querySelector(".monitor");
    const note = make("p", { className: "status", role: "status" });
    const button = make("button", { className: "button", hidden: true });
    const cover = make("div", { className: "cover" }, note, button);
    const canvas = make("canvas");
    const tube = make("div", { className: "tube" }, canvas);
    monitor.append(tube, cover);

    /** Shows a message over the screen, or none. A label puts a button under it, and the promise waits for its click.
        Both are in English here, and anything else given fills in the {blanks} of the message. */
    function say(text = "", { busy = false, label = "", ...values } = {}) {
        cover.hidden = !text;
        write(note, () => t(text, values));
        note.toggleAttribute("data-busy", busy);
        button.hidden = !label;
        write(button, () => t(label));
        return label && new Promise((pressed) => { button.onclick = pressed; });
    }

    let build;
    try {
        const response = await fetch(BUILD, { cache: "no-cache" });
        if (!response.ok) throw new Error(`${BUILD} answered ${response.status}`);
        build = await response.json();
        if (typeof WebAssembly !== "object" || !canvas.transferControlToOffscreen) throw new Error("the browser is too old");
    } catch (error) {
        console.warn("The machine cannot start:", error);
        section.classList.add("still");
        say(section.dataset.still);
        return;
    }

    const files = `/vm/${build.id}/`, { width, height, snapshots: { [desktop]: snapshot } } = build;
    const megabytes = Math.floor(snapshot.size / MB);
    // Not without asking where data costs money, or where the screen is too small to read much of it
    if (navigator.connection?.saveData || matchMedia("(max-width: 700px), (max-height: 500px)").matches) {
        await say("Linux in your browser is a download of {size} MB.", { label: "Start it", size: megabytes });
    }

    let pc, running = false;
    const type = (command) => pc.tell("type", `${command}\n`);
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
    const halt = () => {
        off = true;
        running = false;
        return pc.ask("stop");
    };
    const lines = {
        brightness: (value) => { tube.style.filter = `brightness(${(.25 + .75 * value / 1000).toFixed(3)})`; },
        cursor: (name) => { monitor.style.cursor = name; },
        async suspend() {
            await halt();
            await say("The machine is asleep.", { label: "Wake it up" });
            off = false;
            say();
            await rest();
            monitor.focus({ preventScroll: true });
        },
        async poweroff() {
            await halt();
            await say("The machine is off.", { label: "Turn it on" });
            await restart();
            monitor.focus({ preventScroll: true });
        },
        reboot: () => restart(),
        locked() {
            say("The screen is locked. There is no password.", { label: "Unlock it" });
            button.onclick = () => {
                pc.tell("keys", [0x1c, 0x9c]); // Enter, down and up
                monitor.focus({ preventScroll: true });
            };
        },
        unlocked: () => say()
    };
    function hear({ progress, line }) {
        // Once everything is here, it still has to be unpacked
        if (progress !== undefined) say(progress < megabytes ? LOADING : "Starting Linux", { busy: true, done: progress, size: megabytes });
        if (line === undefined) return;
        const [word, ...details] = line.split(" ");
        if (Object.hasOwn(lines, word)) lines[word](...details);
    }

    /* The machine only runs while somebody is there to see it */
    let onScreen = true, idle = false, touched;
    let resting = Promise.resolve();
    /** Stops the machine or lets it go on, whichever is right at the moment. */
    function rest() {
        return resting = resting.then(async () => {
            const wanted = !outOfSight() && onScreen && !idle;
            if (off || wanted === running) return;
            running = wanted;
            await pc.ask(wanted ? "run" : "stop");
            if (wanted) setClock();
        });
    }
    function watch() {
        touched = performance.now();
        document.addEventListener("visibilitychange", rest);
        if (frame) new MutationObserver(rest).observe(frame, { attributeFilter: ["class"] });
        new IntersectionObserver((changes) => {
            onScreen = changes.at(-1).isIntersecting;
            rest();
        }).observe(monitor);
        const touch = () => {
            touched = performance.now();
            if (!idle) return;
            idle = false;
            rest();
        };
        for (const sign of ["pointermove", "pointerdown", "wheel", "keydown", "scroll"]) addEventListener(sign, touch, { capture: true, passive: true });
        setInterval(() => {
            if (idle || performance.now() - touched < IDLE) return;
            idle = true;
            rest();
        }, 10000);
    }

    const giveUp = (error) => {
        console.error(error);
        section.classList.remove("on");
        section.classList.add("still");
        off = true;
        pc.end();
        say("Linux could not be started in this browser. A reload may help.");
    };

    async function restart() {
        await halt();
        try {
            await pc.ask("reload");
        } catch (error) {
            return giveUp(error);
        }
        off = false;
        say();
        tube.style.filter = "";
        await rest();
        await setKeys();
    }

    say(LOADING, { busy: true, done: 0, size: megabytes });
    pc = startWorker(hear);
    try {
        Object.assign(canvas, { width, height });
        const picture = canvas.transferControlToOffscreen();
        await pc.ask("load", { canvas: picture, build, files, desktop }, [picture]);
    } catch (error) {
        return giveUp(error);
    }

    connect(monitor, canvas, pc, width, height);
    await rest();
    say();
    section.classList.add("on");
    setKeys();
    watch();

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

// The numbers a PC keyboard sends: each row counts up from the number in front of it
const ROWS = {
    0x01: "Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab",
    0x10: "KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft",
    0x1e: "KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash",
    0x2c: "KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock",
    0x3b: "F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 NumLock ScrollLock",
    0x47: "Numpad7 Numpad8 Numpad9 NumpadSubtract Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal",
    0x56: "IntlBackslash F11 F12"
};
// These came with a later keyboard, and send 0xe0 first
const LATER = {
    NumpadEnter: 0x1c, ControlRight: 0x1d, NumpadDivide: 0x35, AltRight: 0x38, Home: 0x47, ArrowUp: 0x48, PageUp: 0x49, ArrowLeft: 0x4b,
    ArrowRight: 0x4d, End: 0x4f, ArrowDown: 0x50, PageDown: 0x51, Insert: 0x52, Delete: 0x53, MetaLeft: 0x5b, MetaRight: 0x5c, ContextMenu: 0x5d
};
const SCANCODES = new Map([
    ...Object.entries(ROWS).flatMap(([first, keys]) => keys.split(" ").map((key, i) => [key, [Number(first) + i]])),
    ...Object.entries(LATER).map(([key, code]) => [key, [0xe0, code]])
]);

/** The visitor's mouse and keyboard, plugged into the machine */
function connect(monitor, canvas, pc, width, height) {
    /* The mouse */
    const held = [false, false, false];
    let at, moving = 0;
    const point = () => {
        clearTimeout(moving);
        moving = 0;
        pc.tell("point", at);
    };
    const move = ({ clientX, clientY }) => {
        const { left, top, width: w, height: h } = canvas.getBoundingClientRect();
        const within = (value, size) => Math.max(0, Math.min(size - 1, Math.round(value * size)));
        at = [within((clientX - left) / w, width), within((clientY - top) / h, height)];
    };
    const press = (event, down) => {
        if (event.button > 2) return;
        event.preventDefault();
        move(event);
        point();
        held[event.button] = down;
        pc.tell("buttons", held);
    };
    canvas.addEventListener("pointermove", (event) => {
        move(event);
        moving ||= setTimeout(point, MOUSE);
    });
    canvas.addEventListener("pointerdown", (event) => {
        canvas.setPointerCapture(event.pointerId);
        monitor.focus({ preventScroll: true });
        press(event, true);
    });
    canvas.addEventListener("pointerup", (event) => press(event, false));
    canvas.addEventListener("pointercancel", () => pc.tell("buttons", held.fill(false)));
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    // The wheel turns the page until the machine has been clicked
    canvas.addEventListener("wheel", (event) => {
        if (document.activeElement !== monitor) return;
        event.preventDefault();
        pc.tell("wheel", -Math.sign(event.deltaY));
    }, { passive: false });

    /* The keyboard, which belongs to the machine while its screen has the focus */
    const down = new Set();
    const send = (key, up) => {
        if (up && !down.delete(key)) return;
        if (!up) down.add(key);
        const code = [...SCANCODES.get(key)];
        if (up) code[code.length - 1] |= 0x80;
        pc.tell("keys", code);
    };
    const onKey = (event) => {
        if (event.target !== monitor) return; // a button over the screen has the focus
        const { type, code, altKey, ctrlKey, shiftKey } = event, up = type === "keyup";
        // Even Tab goes to the machine, so there has to be a way out
        if (code === "Escape" && shiftKey && !up) {
            event.preventDefault();
            monitor.blur();
            return;
        }
        // The tools of the browser stay within reach, and what is not on a PC keyboard is left alone
        if (!SCANCODES.has(code) || (ctrlKey && shiftKey && ["KeyI", "KeyJ", "KeyK"].includes(code))) return;
        event.preventDefault();
        if (!altKey) send("AltLeft", true); // some browsers do not say when it is let go
        if (code === "AltRight" && event.getModifierState("AltGraph")) send("ControlLeft", true); // Windows presses it along with AltGr
        send(code, up);
    };
    monitor.addEventListener("keydown", onKey);
    monitor.addEventListener("keyup", onKey);
    monitor.addEventListener("blur", () => { for (const key of [...down]) send(key, true); });
}

for (const section of document.querySelectorAll(".machine")) machine(section);
