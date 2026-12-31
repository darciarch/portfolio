-- Hyprland's dispatchers, turned into sway commands. hyprland.c calls the function this file returns with every
-- "dispatch ..." request and gives it three functions: sway(command), exec(command, workspace) and active(), which
-- returns the id of the workspace and of the window in front.

local function selector(window)
    if not window then return "" end
    local address = type(window) == "table" and window.address or tostring(window):match("^address:(.+)")
    return address and ("[con_id=%d] "):format(tonumber(address)) or ('[app_id="%s"] '):format(window)
end

local function workspace(target)
    target = tostring(target)
    local step = target:match("^[er]?([+-]%d+)$")
    if not step then
        return "workspace " .. (target:match("^%d+$") and "number " or "") .. target:gsub("^name:", "")
    elseif target:sub(1, 1) == "e" then -- the next one that is open
        return tonumber(step) > 0 and "workspace next_on_output" or "workspace prev_on_output"
    end
    return "workspace number " .. math.max(1, (active()) + tonumber(step))
end

local DIRECTIONS = { l = "left", r = "right", u = "up", d = "down", t = "up", b = "down" }
local function direction(name) return DIRECTIONS[name:sub(1, 1)] end

-- "[workspace 3 silent] kitty": the rules in front say where the window opens
local function run(command)
    local rules, rest = command:match("^%[(.-)%]%s*(.*)$")
    local id = rules and rules:match("workspace%s+(%d+)")
    if id and not rules:match("silent") then sway("workspace number " .. id) end
    exec(rest or command, id)
end

-- Every dispatcher returns a function, and "hyprctl dispatch" calls it
local function later(action)
    return function(options)
        return function() action(options or {}) end
    end
end

local dsp = {
    window = {
        close = later(function(o) sway(selector(o.window) .. "kill") end),
        fullscreen = later(function(o) sway(selector(o.window) .. "fullscreen toggle") end),
        float = later(function(o) sway(selector(o.window) .. "floating " .. ({ on = "enable", off = "disable" })[o.action] or "toggle") end),
        move = later(function(o)
            if o.direction then return sway(selector(o.window) .. "move " .. direction(o.direction)) end
            sway(selector(o.window) .. "move container to " .. workspace(o.workspace))
            if o.follow ~= false then sway(workspace(o.workspace)) end
        end),
    },
    focus = later(function(o)
        if o.workspace then sway(workspace(o.workspace))
        elseif o.window then sway(selector(o.window) .. "focus")
        elseif o.direction then sway("focus " .. direction(o.direction)) end
    end),
    exec_cmd = later(run),
    exit = later(function() sway("exit") end),
}

hl = {
    dsp = dsp,
    dispatch = function(action) action() end,
    get_active_workspace = function() return { id = (active()) } end,
    get_active_window = function()
        local id, window = active()
        return window and { address = window, workspace = { id = id } }
    end,
    get_window = function(window) return { address = tostring(window):match("^address:(.+)") } end,
}

-- The plain dispatchers from before the Lua config, which Waybar 0.15 still sends
local plain = {
    workspace = function(target) sway(workspace(target)) end,
    focusworkspaceoncurrentmonitor = function(target) sway(workspace(target)) end,
    movetoworkspace = function(target) hl.dispatch(dsp.window.move({ workspace = target })) end,
    movetoworkspacesilent = function(target) hl.dispatch(dsp.window.move({ workspace = target, follow = false })) end,
    movefocus = function(way) sway("focus " .. direction(way)) end,
    closewindow = function(window) sway(selector(window) .. "kill") end,
    killactive = function() sway("kill") end,
    togglefloating = function() sway("floating toggle") end,
    fullscreen = function() sway("fullscreen toggle") end,
    exec = run,
    exit = function() sway("exit") end,
}

return function(request)
    local image = request:match("^hyprpaper wallpaper [^,]*,%s*(.*)$")
    image = image and image:gsub("%s*,%s*%l+%s*$", "") -- how it should fit
    if image then return sway(('output * bg "%s" fill'):format(image)) end

    local command = request:match("^dispatch (.*)$") or error("unknown request", 0)
    local name, argument = command:match("^(%l+)%s*(.*)$")
    if plain[name] and not command:match("^hl%.") then return plain[name](argument) end
    local action = assert(load("return " .. command, "dispatch"))()
    if type(action) ~= "function" then error("this is no dispatcher: " .. command, 0) end
    action()
end
