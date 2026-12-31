#!/bin/sh
# stand-in.sh <folder>: writes an empty libgallium. Mesa's libEGL and libgbm will not load without the real one, which
# brings the whole of LLVM along: 250 MB that every program with a window would map, and that only draws with OpenGL.
# The stand-in has the names they look for and nothing behind them, because everything here draws in software.
set -e
real=$(ls /usr/lib/libgallium-*.so)
nm -D --defined-only "$real" | awk '{ sub(/@.*/, "", $3); print $3 }' | sort -u > /tmp/offered
for library in /usr/lib/lib*.so*; do
    [ "$library" = "$real" ] || ! readelf -d "$library" 2>/dev/null | grep -q "NEEDED.*libgallium" || nm -D --undefined-only "$library"
done | awk '{ sub(/@.*/, "", $2); print $2 }' | sort -u > /tmp/wanted
comm -12 /tmp/offered /tmp/wanted | sed 's/.*/void *&(void) { return 0; }/' > /tmp/gallium.c
wc -l < /tmp/gallium.c
cc -shared -fPIC -fno-builtin -w -s -Wl,-soname,"$(basename "$real")" -o "$1/$(basename "$real")" /tmp/gallium.c
