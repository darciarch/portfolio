// The PC that snapshot.mjs starts and that the page goes on with. A snapshot only fits a machine with the same parts.
import fs from "node:fs";

export const MACHINE = { width: 1280, height: 720, memory: 768 * 1048576, video: 8 * 1048576 };

const KERNEL = [
    "console=ttyS0 root=/dev/sda rootfstype=ext4 rootflags=noatime rw modules=sd-mod,ext4",
    // Nothing in here needs protection from anything else in here, and what is freed compresses best as zeros
    "mitigations=off init_on_free=1 tsc=reliable nowatchdog random.trust_cpu=on",
    `bochs.defx=${MACHINE.width} bochs.defy=${MACHINE.height}`
].join(" ");

export const bootOptions = (out, desktop) => ({
    wasm_path: `${out}v86/v86.wasm`,
    memory_size: MACHINE.memory, vga_memory_size: MACHINE.video, uart1: true, acpi: false, autostart: true,
    bios: { url: `${out}v86/seabios.bin` }, vga_bios: { url: `${out}v86/vgabios.bin` },
    bzimage: { url: `${out}vmlinuz` }, initrd: { url: `${out}initramfs` }, cmdline: `${KERNEL} desktop=${desktop}`,
    hda: { url: `${out}disk.img`, async: true, size: fs.statSync(`${out}disk.img`).size },
    net_device: { type: "virtio", relay_url: "fetch" }, disable_keyboard: true, disable_mouse: true
});
