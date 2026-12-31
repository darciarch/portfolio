#ifndef _SWAY_HYPRLAND_H
#define _SWAY_HYPRLAND_H

#include <stdbool.h>

struct sway_container;
struct sway_seat;
struct sway_workspace;
struct wl_client;

void hyprland_init(void);
void hyprland_event_window(struct sway_container *con, const char *change);
void hyprland_event_workspace(struct sway_workspace *ws, const char *change);
void hyprland_pointer_pressed(struct sway_seat *seat);
bool page_cursor(const char *name);
void background_leaves(struct wl_client *client);
void background_shown(void);

#endif
