// node snapshot.mjs <shell|waybar>: starts the machine from vm/out, waits for its desktop, opens everything once so that
// it opens fast for the visitor, and saves the machine as vm/out/<desktop>.state and its screen as vm/out/<desktop>.png
//
// node snapshot.mjs <shell|waybar> <command>: the short way for a change in rootfs/. Goes on with the machine as it was
// saved last, puts the files into it that are newer than its disk, runs the command as root so that they are used (for
// example "pkill -f window.py"), and saves it again. The disk itself stays as it is.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import zlib from "node:zlib";
import { bootOptions } from "./machine.mjs";

const out = new URL("out/", import.meta.url).pathname;
const [desktop, change] = process.argv.slice(2);
const { V86 } = await import(`${out}v86/libv86.mjs`);
const emulator = new V86({ ...bootOptions(out, desktop), ...(change && { initial_state: { url: `${out}${desktop}.state` } }) });

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let heard = "";
emulator.add_listener("serial0-output-byte", (byte) => { heard += String.fromCharCode(byte); });

/** Runs a command in the root shell on the serial port and returns what it printed. */
async function sh(command, limit = 60000) {
    const mark = `done${Math.random().toString(36).slice(2, 8)}`, from = heard.length, since = Date.now();
    // Split in two, so that the echo of the command is not taken for its end
    emulator.serial0_send(`${command}; echo ${mark.slice(0, 4)}""${mark.slice(4)}\n`);
    while (!heard.includes(mark, from)) {
        if (Date.now() - since > limit) throw new Error(`no answer to: ${command}\n${heard.slice(-2000)}`);
        await wait(50);
    }
    return heard.slice(from, heard.indexOf(mark, from)).replace(/\r/g, "").split("\n").slice(1).join("\n");
}
const asUser = (command) => sh(`su darciarch -c 'export XDG_RUNTIME_DIR=/run/user/1000 WAYLAND_DISPLAY=wayland-1 HYPRLAND_INSTANCE_SIGNATURE=sway DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus QT_QPA_PLATFORM=offscreen; ${command}'`);

async function until(what, command, limit = 180000) {
    // On a line of its own, as a long command is echoed on more than one
    for (const since = Date.now(); !/^yes$/m.test(await sh(command)); await wait(500)) {
        if (Date.now() - since > limit) throw new Error(`waited too long for ${what}`);
    }
    console.log(desktop, what, "after", Math.round(performance.now() / 1000), "s");
}

/** Waits until the machine has little to do. */
async function calm(below = 10, limit = 12000) {
    for (let quiet = 0, since = Date.now(); quiet < 3 && Date.now() - since < limit;) {
        const before = emulator.get_instruction_counter();
        await wait(1000);
        quiet = (emulator.get_instruction_counter() - before >>> 0) / 1e6 < below ? quiet + 1 : 0;
    }
}

function picture() {
    const { svga_width: w, svga_height: h, svga_memory: memory, svga_offset: offset } = emulator.v86.cpu.devices.vga;
    const rows = Buffer.alloc(h * (w * 3 + 1));
    for (let y = 0, to = 0, from = offset * 4; y < h; y++) {
        to++; // every row of a PNG begins with its filter, 0 for none
        for (let x = 0; x < w; x++, from += 4) for (let c = 2; c >= 0; c--) rows[to++] = memory[from + c];
    }
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), sum = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        sum.writeUInt32BE(zlib.crc32(body));
        return Buffer.concat([length, body, sum]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(w, 0);
    header.writeUInt32BE(h, 4);
    header.set([8, 2], 8);
    return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

/** Waits for the desktop of a machine that has just been switched on, and opens everything in it once. */
async function open() {
    while (!/loom:.*# /.test(heard)) {
        if (performance.now() > 120000) throw new Error(`Linux did not start:\n${heard.slice(-3000)}`);
        await wait(500);
    }
    await until("the Wi-Fi", "nmcli -t device | grep -q wlo1:wifi:connected: && echo yes");

    if (desktop === "shell") {
        await until("the shell", `grep -q "Configuration Loaded" /tmp/quickshell.log && echo yes`);
        await calm();
        for (const [workspace, program] of [[2, "kitty"], [3, "kitty"]]) {
            await sh(`page run "[workspace ${workspace} silent] ${program}"`);
            await until(`${program} on workspace ${workspace}`, `swaymsg -s /run/user/1000/sway-ipc.* -t get_workspaces | grep -q '"num": ${workspace}' && echo yes`);
            await calm();
        }
        // A window only gets its size once its workspace has been on screen
        for (const workspace of [2, 3, 1]) {
            await sh(`page workspace ${workspace}`);
            await wait(1500);
            await calm(20, 6000);
        }
        for (const panel of ["time", "usage", "map", "control", "media", "network", "power", "notifications", "focus", "wallpaper"]) {
            await asUser(`quickshell ipc call panel toggle ${panel}`);
            await wait(1500);
            await calm(20, 4000);
            await asUser("quickshell ipc call panel close");
        }
    } else {
        await until("Waybar", `pgrep -x waybar > /dev/null && nice sleep 5 && echo yes`);
        await calm();
        await sh("page run kitty");
        // The scripts of the bar run once a minute, and what they found out while everything was starting should be gone
        await wait(70000);
        await calm();
    }
}

/** Puts what has changed in rootfs/ since the disk was made into the machine. */
async function update() {
    await new Promise((started) => emulator.add_listener("emulator-started", started));
    const rootfs = new URL("rootfs/", import.meta.url).pathname;
    const files = execFileSync("find", [rootfs, "-type", "f", "-newer", `${out}disk.img`, "-printf", "%P\n"], { encoding: "utf8" });
    const mine = files.split("\n").filter((file) => file.startsWith("home/darciarch/"));
    // The machine asks the browser for it like for any page, and here that is this script
    const bundle = execFileSync("tar", ["c", "-C", rootfs, "--owner=0", "--group=0", "-T", "-"], { input: files });
    emulator.network_adapter.fetch = async () => new Response(bundle);
    await sh("curl -fs http://changes/ | tar x -C /");
    if (mine.length) await sh(`cd / && chown darciarch: ${mine.map((file) => `'${file}'`).join(" ")}`);
    console.log(files.trim() || "no file is newer than the disk");
    console.log(await sh(change));
}

await (change ? update() : open());
await calm();
// Files that were read once would make up a third of the snapshot. The programs that run keep what they use of theirs.
await sh("sync; echo 3 > /proc/sys/vm/drop_caches");
await calm();
// Memory that is free still holds what was in it last, and a snapshot leaves out only what is zero. So a file of zeros
// takes nearly all of it for a moment.
await sh(`mount -t tmpfs -o size=100% zeros /mnt && head -c "$(awk '/^MemFree/ { print int($2 / 1024) - 12 }' /proc/meminfo)M" /dev/zero > /mnt/zeros; umount /mnt`);
await calm();
// The clocks in the bars look again when the minute is over. That should happen just after the page has set the time.
while (!/^5[5-7]$/m.test(await sh("date +%S"))) await wait(500);
fs.writeFileSync(`${out}${desktop}.png`, picture());
fs.writeFileSync(`${out}${desktop}.state`, new Uint8Array(await emulator.save_state()));
// What to look at first when the snapshot has grown
console.log(desktop, (await sh("free -m; ps -eo rss,comm --sort=-rss | head -n 16")).trim());
process.exit(0);
