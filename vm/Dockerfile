# The disk of the machine that runs in the visitor's browser: Alpine Linux for 32-bit x86, the only kind of PC v86
# emulates. build.sh turns the last stage into a disk image and takes the snapshots.

FROM alpine:edge AS tools
RUN apk add --no-cache build-base cmake samurai meson git patch

# Packs the finished machine into a disk image, see disk.sh
FROM alpine:edge AS packer
RUN apk add --no-cache e2fsprogs

# Quickshell is not packaged for this architecture
FROM tools AS quickshell
RUN apk add --no-cache qt6-qtbase-private-dev qt6-qtdeclarative-private-dev qt6-qtsvg-dev qt6-qtshadertools-dev \
    qt6-qtwayland-dev wayland-dev wayland-protocols cli11 pipewire-dev linux-pam-dev polkit-dev glib-dev libdrm-dev \
    mesa-dev libxcb-dev spirv-tools vulkan-headers
ARG QUICKSHELL=v0.3.2
RUN git clone -q --depth 1 -b $QUICKSHELL https://github.com/quickshell-mirror/quickshell /src
COPY quickshell/ /patch/
RUN cp /patch/softwareclip.* /src/src/widgets/ && cat /patch/*.patch | patch -d /src -p1
RUN cmake -S /src -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DDISTRIBUTOR=portfolio -DCRASH_HANDLER=OFF \
    -DUSE_JEMALLOC=OFF -DX11=OFF -DSCREENCOPY=OFF -DCMAKE_INSTALL_PREFIX=/usr -DINSTALL_QML_PREFIX=lib/qt6/qml
RUN cmake --build /build && DESTDIR=/out cmake --install /build && strip /out/usr/bin/quickshell
# Added to what is already compiled, so that a change in it only compiles the files it touches
COPY quickshell-less-work.patch /patch/
RUN patch -d /src -p1 < /patch/quickshell-less-work.patch && cmake --build /build -j 4 \
    && DESTDIR=/out cmake --install /build && strip /out/usr/bin/quickshell

# sway, with the parts of Hyprland the shell and Waybar need
FROM tools AS sway
RUN apk add --no-cache wlroots0.20-dev wayland-dev wayland-protocols json-c-dev pcre2-dev pango-dev cairo-dev \
    gdk-pixbuf-dev libevdev-dev libinput-dev eudev-dev libxkbcommon-dev lua5.4-dev linux-headers
ARG SWAY=1.12
RUN git clone -q --depth 1 -b $SWAY https://github.com/swaywm/sway /src
COPY sway/ /patch/
RUN cp /patch/hyprland.[ch] /src/sway/ && cp /patch/*.xml /src/protocols/ && patch -d /src -p1 < /patch/hyprland.patch
RUN cd /src && meson setup /build --prefix=/usr --sysconfdir=/etc --buildtype=release -Dwerror=false -Dman-pages=disabled \
    -Dtray=disabled -Dswaybar=false -Dswaynag=false -Ddefault-wallpaper=false -Dbash-completions=false \
    -Dzsh-completions=false -Dfish-completions=false && meson compile -C /build -j 4
RUN DESTDIR=/out meson install -C /build --no-rebuild && strip /out/usr/bin/sway* \
    && cc -O2 -s -o /out/usr/bin/hyprctl /patch/hyprctl.c \
    && install -D -m644 /patch/hyprland.lua /out/usr/share/sway/hyprland.lua

# The packaged Waybar cannot show an icon next to the name of a window, and 0.16 moved that icon out of its box. This is
# Waybar on the day of the last change to the config, with only the parts that the config uses.
FROM tools AS waybar
RUN apk add --no-cache gtkmm3-dev gtk-layer-shell-dev jsoncpp-dev spdlog-dev fmt-dev libxkbcommon-dev wayland-dev \
    wayland-protocols upower-dev wireplumber-dev pipewire-dev eudev-dev tzdata linux-headers
ARG WAYBAR=3672eee03a6abfe883310b92ddbcf3300ae43b2d
RUN git init -q /src && cd /src && git fetch -q --depth 1 https://github.com/Alexays/Waybar $WAYBAR && git checkout -q FETCH_HEAD
COPY waybar/ /patch/
RUN patch -d /src -p1 < /patch/less-work.patch
RUN cd /src && meson setup /build --prefix=/usr --sysconfdir=/etc --buildtype=release -Dauto_features=disabled \
    -Dwireplumber=enabled -Dpipewire=enabled -Dupower_glib=enabled -Dlibudev=enabled -Dniri=false -Dmango=false \
    -Dlogin-proxy=false && meson compile -C /build
RUN DESTDIR=/out meson install -C /build --no-rebuild && strip /out/usr/bin/waybar

# The battery, backlight and temperature sensor
FROM tools AS laptop
RUN apk add --no-cache linux-lts-dev
COPY laptop/ /laptop/
# The headers come with a compiler plugin that was built for another compiler, and that a module does not need
RUN make -C /lib/modules/*/build M=/laptop GCC_PLUGINS_CFLAGS= modules \
    && for k in /lib/modules/*; do install -D -m644 /laptop/laptop.ko /out$k/extra/laptop.ko; done

FROM tools AS gallium
RUN apk add --no-cache mesa-egl mesa-gbm mesa-gles mesa-gl
COPY gallium/ /gallium/
RUN mkdir -p /out/usr/lib && /gallium/stand-in.sh /out/usr/lib

# The two projects as they are on GitHub, and the fonts their install scripts download
FROM tools AS projects
RUN apk add --no-cache curl python3
ARG SHELL_COMMIT=46426645761e4d7ea18102f29e75211369e1c5f5
ARG WAYBAR_COMMIT=0b244fa168552c6703a42ec657f1ada92950b59e
RUN mkdir -p /out/home/darciarch/.config && cd /out/home/darciarch/.config \
    && git clone -q https://github.com/darciarch/darciarch-quickshell-dotfiles quickshell \
    && git -C quickshell checkout -q $SHELL_COMMIT \
    && git clone -q https://github.com/darciarch/Waybar-Config waybar && git -C waybar checkout -q $WAYBAR_COMMIT \
    && rm -rf */.git quickshell/assets waybar/images
RUN mkdir -p /out/usr/share/fonts/desktop /tmp/f && cd /tmp/f \
    && curl -fsSL -o mono.tar.xz https://github.com/ryanoasis/nerd-fonts/releases/download/v3.4.0/JetBrainsMono.tar.xz \
    && curl -fsSL -o sans.zip https://github.com/canonical/Ubuntu-Sans-fonts/releases/download/v1.006/UbuntuSans-fonts-1.006.zip \
    && tar xf mono.tar.xz && unzip -q sans.zip \
    && for w in Regular Medium SemiBold Bold; do cp JetBrainsMonoNerdFontPropo-$w.ttf /out/usr/share/fonts/desktop/; done \
    && find . -path '*variable*' -name 'UbuntuSans\[*.ttf' -not -path '*__MACOSX*' -exec cp {} /out/usr/share/fonts/desktop/ \; \
    && for w in Book Demi; do curl -fsSL -o /out/usr/share/fonts/desktop/URWGothic-$w.otf \
        https://raw.githubusercontent.com/ArtifexSoftware/urw-base35-fonts/20200910/fonts/URWGothic-$w.otf; done \
    && ls /out/usr/share/fonts/desktop/UbuntuSans*

FROM alpine:edge AS machine
RUN apk add --no-cache linux-lts linux-firmware-none mkinitfs eudev kmod dbus busctl elogind polkit-elogind seatd agetty \
    util-linux-login linux-pam bash coreutils findutils grep sed gawk procps-ng psmisc iproute2 busybox-extras inotify-tools \
    curl jq python3 py3-numpy py3-pillow tzdata htop \
    wlroots0.20 json-c pcre2 lua5.4-libs swaybg swayidle swaylock foot grim waybar swaync libnotify \
    pipewire wireplumber pipewire-tools upower power-profiles-daemon \
    networkmanager networkmanager-cli networkmanager-wifi wpa_supplicant hostapd iw \
    qt6-qtbase qt6-qtdeclarative qt6-qtsvg qt6-qtwayland adwaita-icon-theme yaru-icon-theme fontconfig \
    thunar mousepad netsurf
COPY --from=quickshell /out/ /
COPY --from=sway /out/ /
COPY --from=waybar /out/ /
COPY --from=laptop /out/ /
COPY --from=projects /out/ /
COPY rootfs/ /
RUN adduser -D -s /bin/bash -u 1000 darciarch && passwd -d darciarch && passwd -d root \
    && for g in seat video audio input netdev plugdev wheel; do addgroup $g 2>/dev/null; addgroup darciarch $g; done; \
    chown -R darciarch: /home/darciarch && chmod 600 /etc/NetworkManager/system-connections/* && fc-cache -f \
    && gtk-update-icon-cache -q /usr/share/icons/Yaru /usr/share/icons/Adwaita 2>/dev/null; true
COPY --from=gallium /out/ /
RUN rm -rf /usr/lib/libLLVM* /usr/lib/dri /usr/lib/gallium-pipe /usr/lib/python3*/test /usr/lib/python3*/idlelib \
        /usr/lib/python3*/ensurepip \
    && for program in sway quickshell waybar swaync foot; do \
        ! ldd /usr/bin/$program 2>&1 | grep -iE 'not found|error (loading|relocating)' || exit 1; done
# The module only loads into the kernel it was built for
RUN k=$(ls /lib/modules) && test -f /lib/modules/$k/extra/laptop.ko && depmod $k \
    && echo 'features="base ata ide scsi ext4"' > /etc/mkinitfs/mkinitfs.conf && mkinitfs -o /boot/initramfs $k
