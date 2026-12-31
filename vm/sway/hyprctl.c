// hyprctl: sends its arguments to the compositor and prints the answer. The original comes with all of Hyprland.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

int main(int argc, char **argv) {
	char request[4096] = "", flags[8] = "";
	for (int i = 1; i < argc; i++) {
		if (strcmp(argv[i], "-j") == 0) {
			strcpy(flags, "j");
			continue;
		}
		size_t used = strlen(request);
		snprintf(request + used, sizeof(request) - used, "%s%s", used ? " " : "", argv[i]);
	}
	const char *runtime = getenv("XDG_RUNTIME_DIR"), *signature = getenv("HYPRLAND_INSTANCE_SIGNATURE");
	if (!request[0] || !runtime || !signature) {
		fprintf(stderr, request[0] ? "HYPRLAND_INSTANCE_SIGNATURE not set\n" : "usage: hyprctl [-j] <request>\n");
		return 1;
	}
	struct sockaddr_un addr = { .sun_family = AF_UNIX };
	snprintf(addr.sun_path, sizeof(addr.sun_path), "%s/hypr/%s/.socket.sock", runtime, signature);
	int fd = socket(AF_UNIX, SOCK_STREAM, 0);
	if (connect(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
		perror("hyprctl");
		return 1;
	}
	dprintf(fd, "%s/%s", flags, request);
	char buffer[4096];
	for (ssize_t count; (count = read(fd, buffer, sizeof(buffer))) > 0;) {
		fwrite(buffer, 1, count, stdout);
	}
	putchar('\n');
	return 0;
}
