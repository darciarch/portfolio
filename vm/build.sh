#!/bin/sh
# build.sh: makes the Linux machine of the Quickshell and Waybar pages, from the sources in this folder to the files in
# public/vm/. Needs Docker and Node 22.15 or newer, about 10 GB of room, and around ten minutes the first time. After it,
# release.sh puts the machine where the site gets it from.
#
# A change in rootfs/ alone does not need all of this. "node snapshot.mjs <desktop> <command>" for each desktop it
# concerns puts it into the machine that is there, and "node pack.mjs" packs that one.
set -e
cd "$(dirname "$0")"
V86=0.5.553 # a snapshot can only be opened by the version that saved it
BIOS=d7a5364d4c760cd9f758a3b5fe6654180f3c1e80 # the npm package comes without them, so they are from this commit
mkdir -p out/v86
if [ "$(cat out/v86/version 2> /dev/null)" != $V86 ]; then
    curl -fsSL "https://registry.npmjs.org/v86/-/v86-$V86.tgz" | tar xz -C out/v86 --strip-components=1
    mv out/v86/build/libv86.mjs out/v86/build/v86.wasm out/v86/
    for bios in seabios vgabios; do
        curl -fsSL -o "out/v86/$bios.bin" "https://raw.githubusercontent.com/copy/v86/$BIOS/bios/$bios.bin"
    done
    echo $V86 > out/v86/version
fi
./disk.sh
node snapshot.mjs shell & shell=$!
node snapshot.mjs waybar
wait $shell
node pack.mjs
