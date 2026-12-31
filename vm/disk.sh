#!/bin/sh
# disk.sh: turns the last stage of the Dockerfile into vm/out/{vmlinuz,initramfs,disk.img}
set -e
cd "$(dirname "$0")"
mkdir -p out
docker build --platform linux/386 --target machine -t vm-machine .
docker build --platform linux/386 --target packer -t vm-packer .
container=$(docker create --platform linux/386 vm-machine)
trap 'docker rm "$container" > /dev/null; rm -f out/rootfs.tar' EXIT
docker cp -q "$container:/boot/vmlinuz-lts" out/vmlinuz
docker cp -q "$container:/boot/initramfs" out/initramfs
docker export "$container" -o out/rootfs.tar
rm -f out/disk.img
# mke2fs -d fills the file system without mounting it, so nothing here needs root. Docker writes its own /etc/hosts and
# /etc/resolv.conf over those of a container, so they are put back.
docker run --rm --platform linux/386 --network none -v "$PWD/out:/out" -v "$PWD/rootfs/etc/resolv.conf:/resolv.conf:ro" -e OWNER="$(id -u):$(id -g)" vm-packer sh -ec '
    mkdir /disk
    tar xf /out/rootfs.tar -C /disk --exclude=boot/* --exclude=.dockerenv
    cat /resolv.conf > /disk/etc/resolv.conf
    echo "127.0.0.1 localhost loom" > /disk/etc/hosts
    used=$(du -sm /disk | cut -f1)
    echo "$used MB on the disk"
    mke2fs -q -t ext4 -O ^has_journal,^metadata_csum -m 0 -L loom -d /disk /out/disk.img $((used + used / 6 + 48))M
    chown "$OWNER" /out/disk.img'
ls -lh out
