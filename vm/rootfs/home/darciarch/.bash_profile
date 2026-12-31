export XDG_RUNTIME_DIR=/run/user/1000 LIBSEAT_BACKEND=seatd DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus
[ "$(tty)" = /dev/tty1 ] && exec ~/.session
