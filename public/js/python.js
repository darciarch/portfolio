import { t, write } from "./lang.js";

/** A project's Python code in a background worker: `await python.start()`, then
    `await python.call("function in the harness", ...arguments)`. */
export class Python {
    constructor(options, { onProgress, onLog, onLoaded } = {}) {
        this.options = { ...options, harness: new URL(options.harness, location.href).href };
        Object.assign(this, { onProgress, onLog, onLoaded, waiting: new Map(), count: 0 });
    }

    start() {
        this.started ??= this.boot().catch((error) => {
            // Let the next click try again from scratch
            this.worker.terminate();
            this.started = null;
            throw error;
        });
        return this.started;
    }

    boot() {
        this.worker = new Worker("/js/py-worker.js", { type: "module" });
        this.worker.onmessage = ({ data }) => {
            if (data.progress) return this.onProgress?.(data.progress.text, data.progress.what);
            if (data.loaded) return this.onLoaded?.(data.loaded);
            if (data.log !== undefined) return this.onLog?.(data.log);
            const { resolve, reject } = this.waiting.get(data.id);
            this.waiting.delete(data.id);
            if (data.error) reject(new Error(data.error));
            else resolve(data.value);
        };
        this.worker.onerror = () => {
            const error = new Error("Python could not be started in this browser.");
            for (const { reject } of this.waiting.values()) reject(error);
            this.waiting.clear();
        };
        return this.send({ start: this.options });
    }

    async call(name, ...args) {
        await this.start();
        return this.send({ call: name, args });
    }

    send(message) {
        const id = ++this.count;
        return new Promise((resolve, reject) => {
            this.waiting.set(id, { resolve, reject });
            this.worker.postMessage({ id, ...message });
        });
    }
}

/** Keeps a status line and a log in step with a Python instance. */
export function reporter(status, log) {
    return {
        /** text is in English, or a function that returns it in the language of the page. */
        say(text, busy = false) {
            write(status, typeof text === "function" ? text : () => t(text));
            status.toggleAttribute("data-busy", busy);
        },
        onProgress(text, what) { this.say(() => `${t(text, { what })} …`, true); },
        onLog(line) {
            log.textContent += `${line}\n`;
            log.scrollTop = log.scrollHeight;
        }
    };
}
