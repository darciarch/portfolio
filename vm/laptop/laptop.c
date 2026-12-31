// SPDX-License-Identifier: GPL-2.0
// The hardware a laptop has and the browser's machine does not: a battery, a charger, a backlight and a
// temperature sensor. The shell and Waybar read them from /sys as they would on a real one.

#include <linux/backlight.h>
#include <linux/ktime.h>
#include <linux/module.h>
#include <linux/platform_device.h>
#include <linux/power_supply.h>
#include <linux/sched/loadavg.h>
#include <linux/thermal.h>

#define FULL 57000000 /* µWh */
#define DRAW 8400000  /* µW, a laptop with little to do */

static int charge = 78;
module_param(charge, int, 0644);
MODULE_PARM_DESC(charge, "Charge in percent when the module was loaded");
static bool plugged;
module_param(plugged, bool, 0644);
MODULE_PARM_DESC(plugged, "Whether the charger is connected");

static struct platform_device *device;
static struct power_supply *battery, *charger;
static struct backlight_device *backlight;
static struct thermal_zone_device *sensor;

static int energy(void)
{
	s64 used = plugged ? 0 : div_s64(ktime_get_seconds() * DRAW, 3600);

	return clamp_t(s64, (s64)FULL / 100 * charge - used, FULL / 100, FULL);
}

static int battery_get(struct power_supply *psy, enum power_supply_property property,
		       union power_supply_propval *value)
{
	switch (property) {
	case POWER_SUPPLY_PROP_STATUS:
		value->intval = !plugged ? POWER_SUPPLY_STATUS_DISCHARGING :
				energy() == FULL ? POWER_SUPPLY_STATUS_FULL : POWER_SUPPLY_STATUS_CHARGING;
		return 0;
	case POWER_SUPPLY_PROP_PRESENT:
		value->intval = 1;
		return 0;
	case POWER_SUPPLY_PROP_TECHNOLOGY:
		value->intval = POWER_SUPPLY_TECHNOLOGY_LION;
		return 0;
	case POWER_SUPPLY_PROP_CAPACITY:
		value->intval = DIV_ROUND_CLOSEST(energy(), FULL / 100);
		return 0;
	case POWER_SUPPLY_PROP_ENERGY_NOW:
		value->intval = energy();
		return 0;
	case POWER_SUPPLY_PROP_ENERGY_FULL:
	case POWER_SUPPLY_PROP_ENERGY_FULL_DESIGN:
		value->intval = FULL;
		return 0;
	case POWER_SUPPLY_PROP_POWER_NOW:
		value->intval = DRAW;
		return 0;
	case POWER_SUPPLY_PROP_VOLTAGE_NOW:
		value->intval = 15400000;
		return 0;
	case POWER_SUPPLY_PROP_CYCLE_COUNT:
		value->intval = 112;
		return 0;
	case POWER_SUPPLY_PROP_MODEL_NAME:
		value->strval = "Browser battery";
		return 0;
	default:
		return -EINVAL;
	}
}

static enum power_supply_property battery_properties[] = {
	POWER_SUPPLY_PROP_STATUS, POWER_SUPPLY_PROP_PRESENT, POWER_SUPPLY_PROP_TECHNOLOGY,
	POWER_SUPPLY_PROP_CAPACITY, POWER_SUPPLY_PROP_ENERGY_NOW, POWER_SUPPLY_PROP_ENERGY_FULL,
	POWER_SUPPLY_PROP_ENERGY_FULL_DESIGN, POWER_SUPPLY_PROP_POWER_NOW, POWER_SUPPLY_PROP_VOLTAGE_NOW,
	POWER_SUPPLY_PROP_CYCLE_COUNT, POWER_SUPPLY_PROP_MODEL_NAME,
};

static const struct power_supply_desc battery_desc = {
	.name = "BAT0", .type = POWER_SUPPLY_TYPE_BATTERY, .get_property = battery_get,
	.properties = battery_properties, .num_properties = ARRAY_SIZE(battery_properties),
};

static int charger_get(struct power_supply *psy, enum power_supply_property property,
		       union power_supply_propval *value)
{
	if (property != POWER_SUPPLY_PROP_ONLINE)
		return -EINVAL;
	value->intval = plugged;
	return 0;
}

static enum power_supply_property charger_properties[] = { POWER_SUPPLY_PROP_ONLINE };

static const struct power_supply_desc charger_desc = {
	.name = "AC", .type = POWER_SUPPLY_TYPE_MAINS, .get_property = charger_get,
	.properties = charger_properties, .num_properties = ARRAY_SIZE(charger_properties),
};

/* The page reads the brightness and dims the screen, as nothing in here can */
static int backlight_update(struct backlight_device *dev)
{
	return 0;
}

static const struct backlight_ops backlight_ops = { .update_status = backlight_update };

static int sensor_read(struct thermal_zone_device *zone, int *temperature)
{
	*temperature = 43000 + min_t(int, (avenrun[0] * 12000) >> FSHIFT, 34000); /* warmer under load */
	return 0;
}

static const struct thermal_zone_device_ops sensor_ops = { .get_temp = sensor_read };

static void laptop_remove(void)
{
	if (!IS_ERR_OR_NULL(sensor))
		thermal_zone_device_unregister(sensor);
	if (!IS_ERR_OR_NULL(backlight))
		backlight_device_unregister(backlight);
	if (!IS_ERR_OR_NULL(charger))
		power_supply_unregister(charger);
	if (!IS_ERR_OR_NULL(battery))
		power_supply_unregister(battery);
	platform_device_unregister(device);
}

static int __init laptop_init(void)
{
	const struct backlight_properties properties = {
		.type = BACKLIGHT_RAW, .max_brightness = 1000, .brightness = 1000,
	};
	struct power_supply_config config = {};

	device = platform_device_register_simple("laptop", PLATFORM_DEVID_NONE, NULL, 0);
	if (IS_ERR(device))
		return PTR_ERR(device);
	battery = power_supply_register(&device->dev, &battery_desc, &config);
	charger = power_supply_register(&device->dev, &charger_desc, &config);
	backlight = backlight_device_register("intel_backlight", &device->dev, NULL, &backlight_ops, &properties);
	sensor = thermal_tripless_zone_device_register("x86_pkg_temp", NULL, &sensor_ops, NULL);
	if (!IS_ERR(sensor))
		thermal_zone_device_enable(sensor);
	if (IS_ERR(battery) || IS_ERR(charger) || IS_ERR(backlight) || IS_ERR(sensor)) {
		laptop_remove();
		return -ENODEV;
	}
	return 0;
}

module_init(laptop_init);
module_exit(laptop_remove);
MODULE_DESCRIPTION("A battery, charger, backlight and temperature sensor for a machine without them");
MODULE_LICENSE("GPL");
