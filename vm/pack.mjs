// node pack.mjs: cuts what vm/out holds into files small enough for the site, and puts them in public/vm/<build>/.
// Cloudflare takes files of up to 25 MiB, and at most 20,000 of them.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import zlib from "node:zlib";
import { MACHINE } from "./machine.mjs";

const CHUNK = 256 * 1024; // of the disk: a piece is fetched whole, even for a single byte of it
const PART = 20e6; // of a compressed snapshot
const { ZSTD_c_compressionLevel: LEVEL, ZSTD_c_windowLog: WINDOW } = zlib.constants;
const squeeze = (data, level) => zlib.zstdCompressSync(data, { params: { [LEVEL]: level, [WINDOW]: 23 } });

if (isMainThread) {
    const out = new URL("out/", import.meta.url).pathname, site = new URL("../public/vm/", import.meta.url).pathname;
    const desktops = ["shell", "waybar"];
    const id = crypto.createHash("sha256");
    for (const desktop of desktops) id.update(fs.readFileSync(`${out}${desktop}.state`));
    const build = { id: id.digest("hex").slice(0, 12), ...MACHINE, part: PART, chunk: CHUNK, disk: fs.statSync(`${out}disk.img`).size, snapshots: {} };
    // Only what this script made before is taken away
    for (const old of fs.existsSync(site) ? fs.readdirSync(site) : []) {
        if (/^[0-9a-f]{12}$/.test(old)) fs.rmSync(site + old, { recursive: true });
    }
    const folder = `${site}${build.id}/`;
    fs.mkdirSync(`${folder}disk`, { recursive: true });
    for (const file of ["libv86.mjs", "v86.wasm", "LICENSE"]) fs.copyFileSync(`${out}v86/${file}`, folder + file);

    const work = (data) => new Promise((done, failed) => {
        new Worker(new URL(import.meta.url), { workerData: { out, folder, ...data } }).on("message", done).on("error", failed);
    });
    const hands = Math.max(1, Math.min(8, os.availableParallelism() - 2)), pieces = Math.ceil(build.disk / CHUNK);
    const [disk, ...snapshots] = await Promise.all([
        Promise.all(Array.from({ length: hands }, (_, first) => work({ first, step: hands, pieces }))),
        ...desktops.map((desktop) => work({ desktop }))
    ]);
    desktops.forEach((desktop, i) => { build.snapshots[desktop] = { size: snapshots[i] }; });
    fs.writeFileSync(`${site}current.json`, JSON.stringify(build));
    const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
    console.log(`${build.id}: disk ${mb(disk.reduce((a, b) => a + b))} in ${pieces} pieces`, ...desktops.map((d, i) => `, ${d} ${mb(snapshots[i])}`));
} else {
    const { out, folder, desktop, first, step, pieces } = workerData;
    let written = 0;
    if (desktop) {
        const small = squeeze(fs.readFileSync(`${out}${desktop}.state`), 19);
        for (let at = 0, i = 0; at < small.length; at += PART, i++) fs.writeFileSync(`${folder}${desktop}-${i}.zst`, small.subarray(at, at + PART));
        written = small.length;
    } else {
        const disk = fs.openSync(`${out}disk.img`), piece = Buffer.alloc(CHUNK);
        for (let i = first; i < pieces; i += step) {
            piece.fill(0, fs.readSync(disk, piece, 0, CHUNK, i * CHUNK));
            const small = squeeze(piece, 15);
            fs.writeFileSync(`${folder}disk/${i * CHUNK}-${(i + 1) * CHUNK}.img.zst`, small);
            written += small.length;
        }
    }
    parentPort.postMessage(written);
}
