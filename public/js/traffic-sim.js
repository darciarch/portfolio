// The road network of vAufgabe_7 in darciarch/traffic-simulation, with the same lengths,
// speed limits and vehicle rules, ported from C++ to run on a canvas.

import { t } from "./lang.js";

const LIMITS = { town: 50, country: 100, motorway: Infinity };
const JUNCTIONS = { Kr1: [680, 40], Kr2: [680, 300], Kr3: [680, 570], Kr4: [320, 300] };
const STATION = "Kr2";
const STOCK = 1000;
const ROADS = [
    ["W12", "W21", "Kr1", "Kr2", 40, "town", [[680, 40], [680, 300]]],
    ["W23a", "W32a", "Kr2", "Kr3", 115, "motorway", [[680, 300], [850, 300], [970, 390], [970, 500], [850, 570], [680, 570]]],
    ["W23b", "W32b", "Kr2", "Kr3", 40, "town", [[680, 300], [680, 570]]],
    ["W24", "W42", "Kr2", "Kr4", 55, "town", [[680, 300], [320, 300]]],
    ["W34", "W43", "Kr3", "Kr4", 85, "motorway", [[680, 570], [500, 570], [350, 510], [320, 420], [320, 300]]],
    ["W44a", "W44b", "Kr4", "Kr4", 130, "country", [[320, 300], [170, 300], [70, 250], [80, 90], [200, 60], [320, 150], [320, 300]]]
];
const LANE = 8;

class Way {
    constructor(name, from, to, length, kind, points) {
        Object.assign(this, { name, from, to, length, kind, points, limit: LIMITS[kind] });
        this.sums = [0];
        for (let i = 1; i < points.length; i++) {
            this.sums.push(this.sums[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
        }
    }

    /** Position and heading at a share (0..1) of the way, in the right-hand lane. */
    at(share) {
        const target = share * this.sums.at(-1);
        let i = 1;
        while (i < this.sums.length - 1 && this.sums[i] < target) i++;
        const [x0, y0] = this.points[i - 1], [x1, y1] = this.points[i];
        const part = (target - this.sums[i - 1]) / (this.sums[i] - this.sums[i - 1]);
        const angle = Math.atan2(y1 - y0, x1 - x0);
        return {
            x: x0 + (x1 - x0) * part - Math.sin(angle) * LANE,
            y: y0 + (y1 - y0) * part + Math.cos(angle) * LANE,
            angle
        };
    }
}

class Vehicle {
    constructor(name, start) { Object.assign(this, { name, start, travelled: 0, position: 0 }); }
    get waiting() { return !this.way; }
    /** Its name in the language of the page. The ones sent in later are numbered. */
    get label() { return t(this.name, { n: this.n }); }
}

class Car extends Vehicle {
    constructor(name, top, use, tank, start) {
        super(name, start);
        Object.assign(this, { kind: "car", top, use, tank, fuel: tank / 2 });
    }
    get speed() { return this.fuel > 0 ? Math.min(this.top, this.way?.limit ?? this.top) : 0; }
    burn(hours) { this.fuel = Math.max(0, this.fuel - this.use / 100 * hours * this.top); }
    refuel(stock) {
        const litres = Math.min(this.tank - this.fuel, stock);
        this.fuel += litres;
        return litres;
    }
}

class Bike extends Vehicle {
    constructor(name, top, start) {
        super(name, start);
        Object.assign(this, { kind: "bike", top });
    }
    // A tenth slower after every 20 km, but never below 12 km/h
    get speed() { return Math.max(12, this.top * .9 ** Math.floor(this.travelled / 20)); }
    burn() {}
    refuel() { return 0; }
}

export class Traffic {
    /** focus points at one part of the network: "roads", "junctions", "station" or "bike". */
    constructor(canvas, { labels = false, onTick } = {}) {
        Object.assign(this, { canvas, labels, onTick, pace: .5, running: true, focus: null });
        this.context = canvas.getContext("2d");
        this.ways = ROADS.flatMap(([there, back, a, b, length, kind, points]) => {
            const pair = [new Way(there, a, b, length, kind, points), new Way(back, b, a, length, kind, points.toReversed())];
            [pair[0].back, pair[1].back] = [pair[1], pair[0]];
            return pair;
        });
        this.reset();

        new ResizeObserver(() => this.draw()).observe(canvas);
        new IntersectionObserver(([entry]) => {
            this.visible = entry.isIntersecting;
            if (this.visible) { this.before = performance.now(); this.loop(); }
        }).observe(canvas);
    }

    reset() {
        this.time = 0;
        this.stock = STOCK;
        this.count = { car: 0, bike: 0 };
        this.vehicles = [
            new Car("Audi", 150, 8, 50, .5),
            new Car("BMW", 180, 10, 60, 1),
            new Bike("Bike", 25, 1.5)
        ];
        this.draw();
    }

    add(kind) {
        const n = ++this.count[kind];
        const vehicle = kind === "car"
            ? new Car("Car {n}", 90 + Math.round(Math.random() * 11) * 10, 5 + Math.round(Math.random() * 6), 45, this.time)
            : new Bike("Bike {n}", 18 + Math.round(Math.random() * 12), this.time);
        this.vehicles.push(Object.assign(vehicle, { n }));
    }

    loop() {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame((now) => {
            const seconds = Math.min(.1, (now - this.before) / 1000);
            this.before = now;
            if (this.running) { this.step(seconds * this.pace); this.draw(); }
            if (this.visible) this.loop();
        });
    }

    step(hours) {
        this.time += hours;
        for (const vehicle of this.vehicles) {
            if (vehicle.waiting) {
                if (this.time >= vehicle.start) vehicle.way = this.ways[0];
                continue;
            }
            const distance = vehicle.speed * hours;
            vehicle.burn(hours);
            vehicle.position += distance;
            vehicle.travelled += distance;
            if (vehicle.position >= vehicle.way.length) this.turn(vehicle);
        }
        this.onTick?.(this);
    }

    /** At a junction: fill up if it has fuel, then take a random road, but not straight back
        unless there is no other. */
    turn(vehicle) {
        const { to, back } = vehicle.way;
        if (to === STATION) this.stock -= vehicle.refuel(this.stock);
        const choices = this.ways.filter((way) => way.from === to && way !== back);
        vehicle.way = choices[Math.floor(Math.random() * choices.length)] ?? back;
        vehicle.position = 0;
    }

    draw() {
        const { canvas, context: c } = this;
        if (!canvas.clientWidth) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientWidth * .6 * ratio);
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        const style = getComputedStyle(canvas);
        const colour = (name) => style.getPropertyValue(name).trim();
        const ink = style.color, deep = colour("--deep"), light = colour("--light"), accent = colour("--accent"), second = colour("--second");
        const scale = width / 1000;
        const small = canvas.clientWidth < 560;
        c.setTransform(scale, 0, 0, scale, 0, 0);
        c.clearRect(0, 0, 1000, 600);
        c.lineJoin = c.lineCap = "round";

        const trace = (way, widthOf, colourOf, dash = []) => {
            c.beginPath();
            way.points.forEach(([x, y]) => c.lineTo(x, y));
            c.setLineDash(dash);
            c.lineWidth = widthOf;
            c.strokeStyle = colourOf;
            c.stroke();
            c.setLineDash([]);
        };
        const roads = this.ways.filter((_, i) => i % 2 === 0);
        for (const way of roads) trace(way, way.kind === "motorway" ? 42 : 34, deep);
        for (const way of roads) {
            if (this.focus === "roads") trace(way, 8, { town: light, country: second, motorway: accent }[way.kind]);
            else if (way.kind === "motorway") { trace(way, 5, light); trace(way, 2, deep); }
            else trace(way, 2, light, [12, 12]);
        }

        // A ring that breathes around whatever is in focus
        const pulse = (Math.sin(performance.now() / 280) + 1) / 2;
        const ring = (x, y, r) => {
            c.beginPath();
            c.arc(x, y, r + pulse * 7, 0, 2 * Math.PI);
            c.lineWidth = 4;
            c.strokeStyle = accent;
            c.stroke();
        };

        for (const [name, [x, y]] of Object.entries(JUNCTIONS)) {
            if (this.focus === "junctions" || (this.focus === "station" && name === STATION)) ring(x, y, 33);
            c.beginPath();
            c.arc(x, y, 27, 0, 2 * Math.PI);
            c.fillStyle = deep;
            c.fill();
            c.beginPath();
            c.arc(x, y, 15, 0, 2 * Math.PI);
            c.fillStyle = name === STATION ? second : light;
            c.fill();
        }

        const size = small ? 26 : 17;
        c.font = `700 ${size}px "Ubuntu Sans", sans-serif`;
        c.fillStyle = ink;
        c.textBaseline = "middle";
        c.fillText(t(this.focus === "station" ? "Fuel station, {litres} L left" : "Fuel station", { litres: Math.round(this.stock) }), 716, small ? 250 : 262);
        if (this.labels || this.focus === "roads") {
            c.fillText(t(small ? "No limit" : "Motorway, no limit"), 790, 450);
            c.fillText(t(small ? "100 km/h" : "Country road, 100 km/h"), 110, 180);
            c.fillText(t(small ? "50 km/h" : "Town, 50 km/h"), 430, 258);
        }

        for (const vehicle of this.vehicles) {
            if (vehicle.waiting) continue;
            const { x, y, angle } = vehicle.way.at(vehicle.position / vehicle.way.length);
            if (this.focus === "bike" && vehicle.kind === "bike") ring(x, y, small ? 22 : 16);
            c.save();
            c.translate(x, y);
            c.rotate(angle);
            const grow = small ? 1.35 : 1;
            c.scale(grow, grow);
            if (vehicle.kind === "car") {
                c.fillStyle = vehicle.speed ? accent : light;
                c.beginPath();
                c.roundRect(-12, -6, 24, 12, 4);
                c.fill();
                c.fillStyle = deep;
                c.fillRect(1, -4.5, 5, 9);
                c.fillRect(-8, -4, 3, 8);
            } else {
                c.strokeStyle = c.fillStyle = second;
                c.lineWidth = 2.5;
                c.beginPath();
                c.arc(-6, 0, 3.5, 0, 2 * Math.PI);
                c.moveTo(9.5, 0);
                c.arc(6, 0, 3.5, 0, 2 * Math.PI);
                c.moveTo(-6, 0);
                c.lineTo(6, 0);
                c.stroke();
            }
            c.restore();
            if (this.focus === "bike" && vehicle.kind === "bike") {
                c.font = `700 ${small ? 24 : 16}px "Ubuntu Sans", sans-serif`;
                c.fillStyle = ink;
                c.fillText(`${Math.round(vehicle.speed)} km/h`, x + 24, y - 22);
            } else if (this.labels) {
                c.font = `700 ${small ? 22 : 15}px "Ubuntu Sans", sans-serif`;
                c.lineWidth = 5;
                c.strokeStyle = style.getPropertyValue("--bg").trim() || light;
                c.strokeText(vehicle.label, x + 14, y - 18);
                c.fillStyle = ink;
                c.fillText(vehicle.label, x + 14, y - 18);
            }
        }
    }
}
