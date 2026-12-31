"""in-process.py <script>: runs a script of the Waybar config, and answers it where it would start hyprctl or pgrep.

Two of the scripts ask for the window or for Waybar on every change of the workspace, each of them twice. Starting a
program is one of the slowest things an emulated processor does, and these four took it longer than drawing the screen.
"""

import os
import runpy
import signal
import socket
import subprocess
import sys

start_and_read, start_and_wait = subprocess.check_output, subprocess.run
found = {}  # name of a program -> the process it was last seen in


def ask_hyprland(arguments):
    """What hyprctl prints for these arguments."""
    flags = "j" if "-j" in arguments else ""
    request = " ".join(word for word in arguments if word != "-j")
    path = "{XDG_RUNTIME_DIR}/hypr/{HYPRLAND_INSTANCE_SIGNATURE}/.socket.sock".format_map(os.environ)
    with socket.socket(socket.AF_UNIX) as connection:
        connection.connect(path)
        connection.sendall(f"{flags}/{request}".encode())
        return b"".join(iter(lambda: connection.recv(65536), b"")).decode() + "\n"


def is_running(process, name):
    try:
        with open(f"/proc/{process}/stat") as file:
            program, _, rest = file.read().partition("(")[2].rpartition(")")
    except OSError:
        return False
    return program == name and rest.split()[0] != "Z"


def find(name):
    """The process of a program, which is nearly always the one it was in the last time."""
    if not is_running(found.get(name), name):
        found[name] = next((entry for entry in os.listdir("/proc") if entry.isdigit() and is_running(entry, name)), None)
    return found[name]


def check_output(command, *rest, **options):
    if command[0] == "hyprctl" and options == {"text": True}:
        return ask_hyprland(command[1:])
    return start_and_read(command, *rest, **options)


def run(command, *rest, **options):
    if list(command[:2]) == ["pgrep", "-x"] and len(command) == 3:
        return subprocess.CompletedProcess(command, 0 if find(command[2]) else 1, b"", b"")
    return start_and_wait(command, *rest, **options)


def forget_ended(*_):
    """A Waybar that was closed stays in the list of processes until its parent, which is one of the scripts, takes note.
    Until then pgrep finds it, and the bar never comes back."""
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass


signal.signal(signal.SIGCHLD, forget_ended)
subprocess.check_output, subprocess.run = check_output, run
del sys.argv[0]
runpy.run_path(sys.argv[0], run_name="__main__")
