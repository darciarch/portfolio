import { Traffic } from "/js/traffic-sim.js";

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
            vehicle.name,
            vehicle.waiting ? "waiting" : vehicle.speed ? vehicle.way.name : "out of fuel",
            vehicle.waiting ? "0" : Math.round(vehicle.speed),
            vehicle.kind === "car" ? vehicle.fuel.toFixed(1) : "none"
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
    $("pause").textContent = traffic.running ? "Pause" : "Continue";
    $("pause").setAttribute("aria-pressed", !traffic.running);
});
$("pace").addEventListener("input", () => {
    traffic.pace = $("pace").value / 60;
    $("paceout").textContent = $("pace").value;
});
