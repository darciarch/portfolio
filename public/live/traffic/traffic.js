import { Traffic } from "/js/traffic-sim.js";
import { language, t, write } from "/js/lang.js";

const $ = (id) => document.getElementById(id);

let shown = 0;
function tell(traffic) {
    const now = performance.now();
    if (now - shown < 200) return;
    shown = now;
    const hours = Math.floor(traffic.time), minutes = Math.floor(traffic.time % 1 * 60);
    $("time").textContent = `${hours} h ${String(minutes).padStart(2, "0")} min`;
    $("stock").textContent = `${Math.round(traffic.stock)} L`;
    $("vehicles").replaceChildren(...traffic.vehicles.map((vehicle) => {
        const row = document.createElement("tr");
        const cells = [
            vehicle.label,
            vehicle.waiting ? t("waiting") : vehicle.speed ? vehicle.way.name : t("out of fuel"),
            vehicle.waiting ? "0" : Math.round(vehicle.speed),
            vehicle.kind === "car" ? vehicle.fuel.toLocaleString(language(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : t("none")
        ];
        row.append(...cells.map((text) => Object.assign(document.createElement("td"), { textContent: text })));
        return row;
    }));
}

const traffic = new Traffic($("network"), { labels: true, onTick: tell });
const limit = () => {
    const full = traffic.vehicles.length >= 60;
    $("car").disabled = $("bike").disabled = full;
};

$("car").addEventListener("click", () => { traffic.add("car"); limit(); });
$("bike").addEventListener("click", () => { traffic.add("bike"); limit(); });
$("reset").addEventListener("click", () => { traffic.reset(); limit(); });
$("pause").addEventListener("click", () => {
    traffic.running = !traffic.running;
    write($("pause"), () => t(traffic.running ? "Pause" : "Continue"));
    $("pause").setAttribute("aria-pressed", !traffic.running);
});
$("pace").addEventListener("input", () => {
    traffic.pace = $("pace").value / 60;
    $("paceout").textContent = $("pace").value;
});
// The table and the canvas follow at once, also while the simulation is paused
document.addEventListener("language", () => {
    shown = 0;
    tell(traffic);
    traffic.draw();
});
