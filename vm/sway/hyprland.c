// The part of Hyprland that the shell and Waybar talk to, spoken by sway.
//
// Hyprland itself needs a graphics card, which the browser's machine does not have; sway can draw without one.
// This file gives sway the two sockets of Hyprland's IPC and the two Wayland protocols the shell uses, so both
// projects run unchanged:
//   .socket.sock    one request per connection: j/monitors, j/workspaces, j/clients, dispatch ...
//   .socket2.sock   a stream of events: workspacev2, openwindow, activewindowv2 ...
//   hyprland_focus_grab_v1        a panel closes when something outside it is clicked
//   hyprland_toplevel_mapping_v1  which window address belongs to which wlr toplevel
// Dispatchers are Lua, as in Hyprland 0.55 and later; hyprland.lua turns them into sway commands.

#include <errno.h>
#include <fcntl.h>
#include <json.h>
#include <lauxlib.h>
#include <lualib.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <unistd.h>
#include <wlr/types/wlr_cursor.h>
#include <wlr/types/wlr_foreign_toplevel_management_v1.h>
#include <wlr/types/wlr_xdg_activation_v1.h>
#include "hyprland-focus-grab-v1-protocol.h"
#include "hyprland-toplevel-mapping-v1-protocol.h"
#include "hyprland.h"
#include "list.h"
#include "log.h"
#include "sway/commands.h"
#include "sway/desktop/launcher.h"
#include "sway/desktop/transaction.h"
#include "sway/input/cursor.h"
#include "sway/input/input-manager.h"
#include "sway/input/seat.h"
#include "sway/output.h"
#include "sway/server.h"
#include "sway/tree/container.h"
#include "sway/tree/root.h"
#include "sway/tree/view.h"
#include "sway/tree/workspace.h"

#define SIGNATURE "sway"
#define LIBRARY "/usr/share/sway/hyprland.lua"

static int requests = -1, events = -1;
static list_t *listeners; // connections to .socket2.sock, as (void *)(intptr_t)fd
static lua_State *lua;

/* What Hyprland would say about a window, a workspace or a monitor */

static int workspace_id(struct sway_workspace *ws) {
	char *end;
	long id = strtol(ws->name, &end, 10);
	return end != ws->name && id > 0 ? id : -1337 - (int)ws->node.id; // Hyprland gives named ones negative numbers
}

static struct sway_workspace *focused_workspace(void) {
	return seat_get_focused_workspace(input_manager_current_seat());
}

static struct sway_container *focused_window(void) {
	struct sway_container *con = seat_get_focused_container(input_manager_current_seat());
	return con && con->view ? con : NULL;
}

static const char *or_empty(const char *text) {
	return text ? text : "";
}

static void add(json_object *obj, const char *key, json_object *value) {
	json_object_object_add(obj, key, value);
}

static json_object *text(const char *value) {
	return json_object_new_string(or_empty(value));
}

static json_object *address(struct sway_container *con) {
	char hex[24] = "0x0";
	if (con) {
		snprintf(hex, sizeof(hex), "0x%zx", con->node.id);
	}
	return text(hex);
}

static json_object *pair(int a, int b) {
	json_object *array = json_object_new_array();
	json_object_array_add(array, json_object_new_int(a));
	json_object_array_add(array, json_object_new_int(b));
	return array;
}

static json_object *workspace_name(struct sway_workspace *ws) {
	json_object *obj = json_object_new_object();
	add(obj, "id", json_object_new_int(ws ? workspace_id(ws) : 0));
	add(obj, "name", text(ws ? ws->name : ""));
	return obj;
}

static int output_id(struct sway_output *output) {
	int id = list_find(root->outputs, output);
	return id < 0 ? 0 : id;
}

static json_object *describe_window(struct sway_container *con) {
	struct sway_view *view = con->view;
	struct sway_workspace *ws = con->pending.workspace;
	json_object *obj = json_object_new_object();
	add(obj, "address", address(con));
	add(obj, "mapped", json_object_new_boolean(view->surface != NULL));
	add(obj, "hidden", json_object_new_boolean(false));
	add(obj, "at", pair(con->pending.x, con->pending.y));
	add(obj, "size", pair(con->pending.width, con->pending.height));
	add(obj, "workspace", workspace_name(ws));
	add(obj, "floating", json_object_new_boolean(container_is_floating(con)));
	add(obj, "monitor", json_object_new_int(ws && ws->output ? output_id(ws->output) : 0));
	add(obj, "class", text(view_get_app_id(view)));
	add(obj, "title", text(view_get_title(view)));
	add(obj, "initialClass", text(view_get_app_id(view)));
	add(obj, "initialTitle", text(view_get_title(view)));
	add(obj, "pid", json_object_new_int(view->pid));
	add(obj, "xwayland", json_object_new_boolean(false));
	add(obj, "pinned", json_object_new_boolean(con->is_sticky));
	add(obj, "fullscreen", json_object_new_int(con->pending.fullscreen_mode != FULLSCREEN_NONE ? 2 : 0));
	add(obj, "grouped", json_object_new_array());
	add(obj, "tags", json_object_new_array());
	add(obj, "swallowing", text("0x0"));
	add(obj, "focusHistoryID", json_object_new_int(con == focused_window() ? 0 : 1));
	return obj;
}

static void count_window(struct sway_container *con, void *data) {
	if (con->view) {
		++*(int *)data;
	}
}

static json_object *describe_workspace(struct sway_workspace *ws) {
	int windows = 0;
	workspace_for_each_container(ws, count_window, &windows);
	struct sway_container *last = seat_get_focus_inactive_view(input_manager_current_seat(), &ws->node);
	json_object *obj = workspace_name(ws);
	add(obj, "monitor", text(ws->output ? ws->output->wlr_output->name : ""));
	add(obj, "monitorID", json_object_new_int(ws->output ? output_id(ws->output) : 0));
	add(obj, "windows", json_object_new_int(windows));
	add(obj, "hasfullscreen", json_object_new_boolean(ws->fullscreen != NULL));
	add(obj, "lastwindow", address(last));
	add(obj, "lastwindowtitle", text(last ? view_get_title(last->view) : ""));
	add(obj, "ispersistent", json_object_new_boolean(false));
	return obj;
}

static json_object *describe_monitor(struct sway_output *output) {
	struct wlr_output *wlr = output->wlr_output;
	struct sway_workspace *focus = focused_workspace();
	json_object *obj = json_object_new_object();
	add(obj, "id", json_object_new_int(output_id(output)));
	add(obj, "name", text(wlr->name));
	add(obj, "description", text(wlr->description));
	add(obj, "make", text(wlr->make));
	add(obj, "model", text(wlr->model));
	add(obj, "serial", text(wlr->serial));
	add(obj, "width", json_object_new_int(wlr->width));
	add(obj, "height", json_object_new_int(wlr->height));
	add(obj, "refreshRate", json_object_new_double(wlr->refresh / 1000.));
	add(obj, "x", json_object_new_int(output->lx));
	add(obj, "y", json_object_new_int(output->ly));
	add(obj, "activeWorkspace", workspace_name(output_get_active_workspace(output)));
	add(obj, "specialWorkspace", workspace_name(NULL));
	add(obj, "scale", json_object_new_double(wlr->scale));
	add(obj, "transform", json_object_new_int(wlr->transform));
	add(obj, "focused", json_object_new_boolean(focus && focus->output == output));
	add(obj, "dpmsStatus", json_object_new_boolean(wlr->enabled));
	return obj;
}

static void collect_window(struct sway_container *con, void *data) {
	if (con->view) {
		json_object_array_add(data, describe_window(con));
	}
}

static void collect_workspace(struct sway_workspace *ws, void *data) {
	json_object_array_add(data, describe_workspace(ws));
}

/* Requests */

static json_object *answer(const char *request) {
	if (strcmp(request, "clients") == 0) {
		json_object *all = json_object_new_array();
		root_for_each_container(collect_window, all);
		return all;
	}
	if (strcmp(request, "workspaces") == 0) {
		json_object *all = json_object_new_array();
		root_for_each_workspace(collect_workspace, all);
		return all;
	}
	if (strcmp(request, "monitors") == 0) {
		json_object *all = json_object_new_array();
		for (int i = 0; i < root->outputs->length; i++) {
			json_object_array_add(all, describe_monitor(root->outputs->items[i]));
		}
		return all;
	}
	if (strcmp(request, "activeworkspace") == 0) {
		struct sway_workspace *ws = focused_workspace();
		return ws ? describe_workspace(ws) : json_object_new_object();
	}
	if (strcmp(request, "activewindow") == 0) {
		struct sway_container *con = focused_window();
		return con ? describe_window(con) : json_object_new_object();
	}
	if (strcmp(request, "workspacerules") == 0 || strcmp(request, "configerrors") == 0) {
		return json_object_new_array();
	}
	if (strcmp(request, "status") == 0) {
		json_object *obj = json_object_new_object();
		add(obj, "configProvider", text("lua"));
		return obj;
	}
	return NULL;
}

static int lua_sway(lua_State *state) {
	char *command = strdup(luaL_checkstring(state, 1));
	list_t *results = execute_command(command, NULL, NULL);
	free(command);
	bool failed = false;
	for (int i = 0; i < results->length; i++) {
		struct cmd_results *result = results->items[i];
		if (result->status != CMD_SUCCESS && !failed) {
			failed = true;
			lua_pushstring(state, result->error ? result->error : "sway refused the command");
		}
		free_cmd_results(result);
	}
	list_free(results);
	transaction_commit_dirty();
	return failed ? lua_error(state) : 0;
}

static void ctx_node_gone(struct launcher_ctx *ctx) {
	wl_list_remove(&ctx->node_destroy.link);
	wl_list_init(&ctx->node_destroy.link);
}

// exec(command, workspace or nil): starts a program, and its window opens on that workspace
static int lua_exec(lua_State *state) {
	const char *command = luaL_checkstring(state, 1), *name = luaL_optstring(state, 2, NULL);
	struct launcher_ctx *ctx = launcher_ctx_create_internal();
	struct sway_workspace *focus = focused_workspace();
	if (ctx && name && focus && focus->output) {
		struct sway_workspace *ws = workspace_by_name(name);
		ctx_node_gone(ctx);
		free(ctx->fallback_name);
		ctx->fallback_name = strdup(name); // where the window goes if the workspace does not exist yet
		ctx->node = ws ? &ws->node : &focus->output->node;
		wl_signal_add(&ctx->node->events.destroy, &ctx->node_destroy);
	}
	pid_t child = fork();
	if (child == 0) {
		setsid();
		// The machine has little memory. When it runs out, this program has to go, and not the desktop.
		int score = open("/proc/self/oom_score_adj", O_WRONLY | O_CLOEXEC);
		if (score >= 0) {
			dprintf(score, "500");
			close(score);
		}
		if (ctx) {
			setenv("XDG_ACTIVATION_TOKEN", launcher_ctx_get_token_name(ctx), 1);
		}
		execlp("sh", "sh", "-c", command, (void *)NULL);
		_exit(1);
	}
	if (child < 0) {
		launcher_ctx_destroy(ctx);
		return luaL_error(state, "fork failed");
	}
	if (ctx) {
		ctx->pid = child;
	}
	return 0;
}

static int lua_active(lua_State *state) {
	struct sway_workspace *ws = focused_workspace();
	struct sway_container *con = focused_window();
	lua_pushinteger(state, ws ? workspace_id(ws) : 1);
	if (con) {
		lua_pushinteger(state, con->node.id);
	} else {
		lua_pushnil(state);
	}
	return 2;
}

static char *run_lua(const char *request) {
	if (!lua) {
		lua = luaL_newstate();
		luaL_openlibs(lua);
		lua_register(lua, "sway", lua_sway);
		lua_register(lua, "exec", lua_exec);
		lua_register(lua, "active", lua_active);
		if (luaL_dofile(lua, LIBRARY) != LUA_OK) {
			sway_log(SWAY_ERROR, "%s", lua_tostring(lua, -1));
			lua_close(lua);
			lua = NULL;
			return strdup("the dispatchers could not be loaded");
		}
		lua_setglobal(lua, "request");
	}
	lua_getglobal(lua, "request");
	lua_pushstring(lua, request);
	bool ok = lua_pcall(lua, 1, 1, 0) == LUA_OK;
	const char *said = lua_tostring(lua, -1);
	char *reply = strdup(ok ? "ok" : said ? said : "error");
	lua_settop(lua, 0);
	return reply;
}

static void reply_to(int fd, const char *request) {
	const char *slash = strchr(request, '/');
	const char *space = strchr(request, ' ');
	if (slash && (!space || slash < space)) {
		request = slash + 1; // j/clients, /dispatch ...: what comes before the slash are flags
	}
	json_object *obj = answer(request);
	char *said = NULL;
	const char *reply;
	if (obj) {
		// Without the line breaks and indents of Hyprland, because Waybar reads a dozen of these for every change
		reply = json_object_to_json_string_ext(obj, JSON_C_TO_STRING_PLAIN | JSON_C_TO_STRING_NOSLASHESCAPE);
	} else if (strncmp(request, "dispatch ", 9) == 0 || strncmp(request, "hyprpaper ", 10) == 0) {
		reply = said = run_lua(request);
	} else {
		reply = "unknown request";
	}
	for (size_t sent = 0, length = strlen(reply); sent < length;) {
		ssize_t count = send(fd, reply + sent, length - sent, MSG_NOSIGNAL);
		if (count <= 0) {
			break;
		}
		sent += count;
	}
	free(said);
	json_object_put(obj);
}

struct request_client {
	int fd;
	struct wl_event_source *source;
};

static int handle_request(int fd, uint32_t mask, void *data) {
	struct request_client *client = data;
	char request[4096];
	ssize_t length = recv(fd, request, sizeof(request) - 1, 0);
	if (length > 0) {
		request[length] = '\0';
		reply_to(fd, request);
	}
	wl_event_source_remove(client->source);
	close(fd);
	free(client);
	return 0;
}

static int accept_request(int fd, uint32_t mask, void *data) {
	int connection = accept4(fd, NULL, NULL, SOCK_CLOEXEC);
	if (connection >= 0) {
		struct request_client *client = calloc(1, sizeof(*client));
		client->fd = connection;
		client->source = wl_event_loop_add_fd(server.wl_event_loop, connection, WL_EVENT_READABLE,
			handle_request, client);
	}
	return 0;
}

/* Events */

static int accept_listener(int fd, uint32_t mask, void *data) {
	int connection = accept4(fd, NULL, NULL, SOCK_CLOEXEC | SOCK_NONBLOCK);
	if (connection >= 0) {
		list_add(listeners, (void *)(intptr_t)connection);
	}
	return 0;
}

static void __attribute__((format(printf, 1, 2))) tell(const char *format, ...) {
	if (!listeners || listeners->length == 0) {
		return;
	}
	char line[1024]; // as long as Hyprland's own events may be
	va_list args;
	va_start(args, format);
	int length = vsnprintf(line, sizeof(line) - 1, format, args);
	va_end(args);
	if (length > (int)sizeof(line) - 2) {
		length = sizeof(line) - 2;
	}
	line[length++] = '\n';
	for (int i = listeners->length - 1; i >= 0; i--) {
		int fd = (intptr_t)listeners->items[i];
		if (send(fd, line, length, MSG_NOSIGNAL) < 0 && errno != EAGAIN) {
			close(fd);
			list_del(listeners, i);
		}
	}
}

static void tell_moved(struct sway_container *con, void *data) {
	struct sway_workspace *ws = con->pending.workspace;
	if (con->view && ws) {
		tell("movewindowv2>>%zx,%d,%s", con->node.id, workspace_id(ws), ws->name);
	}
}

void hyprland_event_window(struct sway_container *con, const char *change) {
	if (strcmp(change, "move") == 0) { // a whole group of windows can move at once
		tell_moved(con, NULL);
		container_for_each_child(con, tell_moved, NULL);
		return;
	}
	if (!con->view) {
		return;
	}
	size_t id = con->node.id;
	const char *class = or_empty(view_get_app_id(con->view)), *title = or_empty(view_get_title(con->view));
	if (strcmp(change, "new") == 0) {
		struct sway_workspace *ws = con->pending.workspace;
		tell("openwindow>>%zx,%s,%s,%s", id, ws ? ws->name : "", class, title);
	} else if (strcmp(change, "close") == 0) {
		tell("closewindow>>%zx", id);
	} else if (strcmp(change, "focus") == 0) {
		tell("activewindow>>%s,%s", class, title);
		tell("activewindowv2>>%zx", id);
	} else if (strcmp(change, "title") == 0) {
		tell("windowtitle>>%zx", id);
		tell("windowtitlev2>>%zx,%s", id, title);
	} else if (strcmp(change, "floating") == 0) {
		tell("changefloatingmode>>%zx,%d", id, container_is_floating(con));
	} else if (strcmp(change, "fullscreen_mode") == 0) {
		tell("fullscreen>>%d", con->pending.fullscreen_mode != FULLSCREEN_NONE);
	} else if (strcmp(change, "urgent") == 0) {
		tell("urgent>>%zx", id);
	}
}

void hyprland_event_workspace(struct sway_workspace *ws, const char *change) {
	if (strcmp(change, "reload") == 0) {
		tell("configreloaded>>");
	}
	if (!ws) {
		return;
	}
	int id = workspace_id(ws);
	if (strcmp(change, "init") == 0) {
		tell("createworkspace>>%s", ws->name);
		tell("createworkspacev2>>%d,%s", id, ws->name);
	} else if (strcmp(change, "empty") == 0) {
		tell("destroyworkspace>>%s", ws->name);
		tell("destroyworkspacev2>>%d,%s", id, ws->name);
	} else if (strcmp(change, "focus") == 0) {
		tell("workspace>>%s", ws->name);
		tell("workspacev2>>%d,%s", id, ws->name);
		int windows = 0;
		workspace_for_each_container(ws, count_window, &windows);
		if (windows == 0) {
			tell("activewindow>>,");
			tell("activewindowv2>>");
		}
	}
}

/* hyprland_focus_grab_v1: while a panel is open, a click outside its surfaces clears the grab, and the panel closes */

struct grab {
	struct wl_resource *resource;
	struct wl_list surfaces, link;
	bool active;
};
struct grabbed_surface {
	struct wlr_surface *surface;
	struct wl_listener destroy;
	struct wl_list link;
};
static struct wl_list grabs;

static void forget_surface(struct grabbed_surface *entry) {
	wl_list_remove(&entry->destroy.link);
	wl_list_remove(&entry->link);
	free(entry);
}

static void handle_surface_destroy(struct wl_listener *listener, void *data) {
	struct grabbed_surface *entry = wl_container_of(listener, entry, destroy);
	forget_surface(entry);
}

static struct grabbed_surface *find_surface(struct grab *grab, struct wlr_surface *surface) {
	struct grabbed_surface *entry;
	wl_list_for_each(entry, &grab->surfaces, link) {
		if (entry->surface == surface) {
			return entry;
		}
	}
	return NULL;
}

static void clear_grab(struct grab *grab) {
	struct grabbed_surface *entry, *next;
	wl_list_for_each_safe(entry, next, &grab->surfaces, link) {
		forget_surface(entry);
	}
	grab->active = false;
}

static void grab_add_surface(struct wl_client *client, struct wl_resource *resource, struct wl_resource *surface) {
	struct grab *grab = wl_resource_get_user_data(resource);
	struct wlr_surface *wlr_surface = wlr_surface_from_resource(surface);
	if (find_surface(grab, wlr_surface)) {
		return;
	}
	struct grabbed_surface *entry = calloc(1, sizeof(*entry));
	entry->surface = wlr_surface;
	entry->destroy.notify = handle_surface_destroy;
	wl_signal_add(&wlr_surface->events.destroy, &entry->destroy);
	wl_list_insert(&grab->surfaces, &entry->link);
}

static void grab_remove_surface(struct wl_client *client, struct wl_resource *resource, struct wl_resource *surface) {
	struct grab *grab = wl_resource_get_user_data(resource);
	struct grabbed_surface *entry = find_surface(grab, wlr_surface_from_resource(surface));
	if (entry) {
		forget_surface(entry);
	}
}

static void grab_commit(struct wl_client *client, struct wl_resource *resource) {
	struct grab *grab = wl_resource_get_user_data(resource);
	grab->active = !wl_list_empty(&grab->surfaces);
}

static void destroy_resource(struct wl_client *client, struct wl_resource *resource) {
	wl_resource_destroy(resource);
}

static const struct hyprland_focus_grab_v1_interface grab_impl = {
	.add_surface = grab_add_surface,
	.remove_surface = grab_remove_surface,
	.commit = grab_commit,
	.destroy = destroy_resource,
};

static void handle_grab_destroy(struct wl_resource *resource) {
	struct grab *grab = wl_resource_get_user_data(resource);
	clear_grab(grab);
	wl_list_remove(&grab->link);
	free(grab);
}

static void create_grab(struct wl_client *client, struct wl_resource *manager, uint32_t id) {
	struct grab *grab = calloc(1, sizeof(*grab));
	wl_list_init(&grab->surfaces);
	wl_list_insert(&grabs, &grab->link);
	grab->resource = wl_resource_create(client, &hyprland_focus_grab_v1_interface, 1, id);
	wl_resource_set_implementation(grab->resource, &grab_impl, grab, handle_grab_destroy);
}

static const struct hyprland_focus_grab_manager_v1_interface grab_manager_impl = {
	.create_grab = create_grab,
	.destroy = destroy_resource,
};

static void bind_grabs(struct wl_client *client, void *data, uint32_t version, uint32_t id) {
	struct wl_resource *resource = wl_resource_create(client, &hyprland_focus_grab_manager_v1_interface, version, id);
	wl_resource_set_implementation(resource, &grab_manager_impl, NULL, NULL);
}

void hyprland_pointer_pressed(struct sway_seat *seat) {
	if (wl_list_empty(&grabs)) {
		return;
	}
	struct wlr_surface *surface = NULL;
	double sx, sy;
	node_at_coords(seat, seat->cursor->cursor->x, seat->cursor->cursor->y, &surface, &sx, &sy);
	if (surface) {
		surface = wlr_surface_get_root_surface(surface);
	}
	struct grab *grab;
	wl_list_for_each(grab, &grabs, link) {
		if (grab->active && !(surface && find_surface(grab, surface))) {
			clear_grab(grab);
			hyprland_focus_grab_v1_send_cleared(grab->resource);
		}
	}
}

/* hyprland_toplevel_mapping_manager_v1 */

struct search {
	struct wlr_foreign_toplevel_handle_v1 *toplevel;
	struct sway_container *found;
};

static void match_toplevel(struct sway_container *con, void *data) {
	struct search *search = data;
	if (con->view && con->view->foreign_toplevel == search->toplevel) {
		search->found = con;
	}
}

static const struct hyprland_toplevel_window_mapping_handle_v1_interface mapping_impl = {
	.destroy = destroy_resource,
};

static void map_toplevel(struct wl_client *client, struct wl_resource *manager, uint32_t id,
		struct wl_resource *toplevel) {
	struct wl_resource *resource =
		wl_resource_create(client, &hyprland_toplevel_window_mapping_handle_v1_interface, 1, id);
	wl_resource_set_implementation(resource, &mapping_impl, NULL, NULL);
	struct search search = { .toplevel = wl_resource_get_user_data(toplevel) };
	if (search.toplevel) {
		root_for_each_container(match_toplevel, &search);
	}
	if (search.found) {
		hyprland_toplevel_window_mapping_handle_v1_send_window_address(resource, 0, search.found->node.id);
	} else {
		hyprland_toplevel_window_mapping_handle_v1_send_failed(resource);
	}
}

static void no_mapping(struct wl_client *client, struct wl_resource *manager) {
	// Quickshell's copy of the protocol keeps this request only as a placeholder
}

static const struct hyprland_toplevel_mapping_manager_v1_interface mapping_manager_impl = {
	.get_window_for_toplevel = no_mapping,
	.get_window_for_toplevel_wlr = map_toplevel,
	.destroy = destroy_resource,
};

static void bind_mapping(struct wl_client *client, void *data, uint32_t version, uint32_t id) {
	struct wl_resource *resource =
		wl_resource_create(client, &hyprland_toplevel_mapping_manager_v1_interface, version, id);
	wl_resource_set_implementation(resource, &mapping_manager_impl, NULL, NULL);
}

/* The pointer. The page shows the visitor's own, which never lags behind the hand, so sway only says which shape it
 * should have. The names are those of CSS already. */

bool page_cursor(const char *name) {
	static int page = -1;
	static char shown[32];
	const char *path = getenv("SWAY_CURSOR_TO");
	if (!path) {
		return false;
	}
	if (page < 0) {
		page = open(path, O_WRONLY | O_NOCTTY | O_NONBLOCK | O_CLOEXEC);
	}
	if (!name) {
		name = "default"; // a picture of the program's own
	}
	if (page >= 0 && strcmp(name, shown) != 0) {
		snprintf(shown, sizeof(shown), "%s", name);
		dprintf(page, "cursor %s\n", shown);
	}
	return true;
}

/* A new wallpaper. It takes a moment to load here, so the old one stays until the new one is on screen. */

static struct wl_client *old_background;
static struct wl_listener old_background_gone;

static void forget_background(struct wl_listener *listener, void *data) {
	wl_list_remove(&listener->link);
	old_background = NULL;
}

void background_leaves(struct wl_client *client) {
	if (old_background) {
		wl_client_destroy(client); // was replaced before it ever came on screen
		return;
	}
	old_background = client;
	old_background_gone.notify = forget_background;
	wl_client_add_destroy_listener(client, &old_background_gone);
}

void background_shown(void) {
	if (old_background) {
		wl_client_destroy(old_background);
	}
}

/* Start */

static int listen_on(const char *folder, const char *name, wl_event_loop_fd_func_t handler) {
	struct sockaddr_un addr = { .sun_family = AF_UNIX };
	snprintf(addr.sun_path, sizeof(addr.sun_path), "%s/%s", folder, name);
	unlink(addr.sun_path);
	int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC | SOCK_NONBLOCK, 0);
	if (fd < 0 || bind(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0 || listen(fd, 8) < 0) {
		sway_log_errno(SWAY_ERROR, "Could not listen on %s", addr.sun_path);
		return -1;
	}
	wl_event_loop_add_fd(server.wl_event_loop, fd, WL_EVENT_READABLE, handler, NULL);
	return fd;
}

void hyprland_init(void) {
	const char *runtime = getenv("XDG_RUNTIME_DIR");
	wl_list_init(&grabs);
	listeners = create_list();
	// A program is only put on the workspace it was started for if its window opens in this time. On a slow computer
	// the usual half a minute can be too short.
	server.xdg_activation_v1->token_timeout_msec = 180000;
	if (!runtime) {
		return;
	}
	char folder[96];
	snprintf(folder, sizeof(folder), "%s/hypr", runtime);
	mkdir(folder, 0700);
	snprintf(folder, sizeof(folder), "%s/hypr/" SIGNATURE, runtime);
	mkdir(folder, 0700);
	requests = listen_on(folder, ".socket.sock", accept_request);
	events = listen_on(folder, ".socket2.sock", accept_listener);
	setenv("HYPRLAND_INSTANCE_SIGNATURE", SIGNATURE, 1);
	wl_global_create(server.wl_display, &hyprland_focus_grab_manager_v1_interface, 1, NULL, bind_grabs);
	wl_global_create(server.wl_display, &hyprland_toplevel_mapping_manager_v1_interface, 1, NULL, bind_mapping);
}
