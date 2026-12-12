// Fleet: checks every machine Herdr knows and publishes what needs
// attention, for ax-side to show in its machine headers. It draws nothing
// (the layout floats it, and a floating block that renders an empty div()
// doesn't show), as ax-machines.
//
// It publishes shared "ax-fleet.status": per machine ("" is this computer)
// { marks, worst, tip }. marks are what to show after the name, most urgent
// first: { text, level, kind } with kind "pill" (offline, failed units),
// "quiet" (reboot required, pending updates: routine chores, dim) or "text"
// (the fullest disk from the machine's levels, by default 80% orange and
// 90% red; the 1-minute load at the CPU count). worst is the most urgent
// level of the pills and texts (reboot and updates don't count), tip all
// the numbers for a tooltip. probe.sh gathers them on each machine. The disk
// levels come from ax-machines (shared "ax-machines.table").

import { View, div } from "gpui-kit";
import { machines, shared, setShared, exec, readTextFile, appHome, window, checking } from "herdr";

const KEY = "ax-fleet.status";
const FAST = 30 * 1000; // load, disks, units, reboot
const FULL = 15 * 60 * 1000; // pending updates, too
// Until ax-machines has published its table.
const DISK = [80, 90];

function parse(text) {
  const d = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0, i), v = line.slice(i + 1).trim();
    if (k === "disk") {
      const [pct, ...mount] = v.split(" ");
      d.disk = { pct: Number(pct), mount: mount.join(" ") };
    } else {
      d[k] = Number(v);
    }
  }
  return d;
}

function uptime(s) {
  if (!(s > 0)) return null;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((s % 3600) / 60)}m`;
}

export default class Fleet extends View {
  init(_props, cx) {
    // Per machine ("" is this computer): { data, error, updates, at }.
    this.state = {};
    this.busy = false;
    this.lastFull = 0;
    if (checking()) return;
    cx.spawn(async (cx) => {
      this.probe = await readTextFile(`${appHome()}/mods/ax-fleet/probe.sh`);
      this.refresh(cx, true);
    });
    cx.timer.every(FAST, (cx) => this.refresh(cx, Date.now() - this.lastFull >= FULL));
  }

  refresh(cx, full) {
    if (this.busy || !this.probe || window()?.visible === false) return;
    this.busy = true;
    if (full) this.lastFull = Date.now();
    // Machines Herdr has lost show as offline without being asked: each
    // exec would only wait for the timeout (herdr-core reconnects by itself).
    const list = machines().filter((m) => m.layout !== "unavailable").map((m) => m.name);
    cx.spawn(async (cx) => {
      await Promise.all(list.map(async (name) => {
        const key = name ?? "";
        const prev = this.state[key] ?? {};
        try {
          const r = await exec("sh", ["-c", `FLEET_FULL=${full ? 1 : 0}\n${this.probe}`], { on: name, timeout: full ? 60000 : 15000 });
          const data = parse(r.stdout);
          this.state[key] = { data, error: null, updates: full ? data.updates : prev.updates, at: Date.now() };
        } catch (e) {
          this.state[key] = { ...prev, error: String(e?.message ?? e), at: Date.now() };
        }
      }));
      this.busy = false;
      cx.notify();
    });
  }

  // What needs attention on a machine, most urgent first, with the
  // tooltip line for each.
  marks(m, s) {
    if (m.layout === "unavailable" || s?.error) return [{ text: "offline", level: "blocked", kind: "pill", tip: s?.error ?? "Not reachable" }];
    const d = s?.data;
    if (!d) return [];
    const w = [];
    if (d.failed > 0) w.push({ text: `${d.failed} failed`, level: "blocked", kind: "pill", tip: `${d.failed} failed systemd unit${d.failed > 1 ? "s" : ""}` });
    const [diskWarn, diskRed] = shared("ax-machines.table")?.[m.name ?? ""]?.disk ?? DISK;
    const disk = d.disk ? (d.disk.pct >= diskRed ? "blocked" : d.disk.pct >= diskWarn ? "working" : null) : null;
    if (disk) w.push({ text: `disk ${d.disk.pct}%`, level: disk, kind: "text" });
    if (d.cpus > 0 && d.load >= d.cpus) w.push({ text: `load ${d.load.toFixed(1)}`, level: "blocked", kind: "text" });
    // Routine chores, not trouble.
    if (d.reboot) w.push({ text: "⟳", level: "working", kind: "quiet", tip: "Reboot required" });
    if (s.updates > 0) w.push({ text: `↑${s.updates}`, level: "working", kind: "quiet", tip: `${s.updates} pending update${s.updates > 1 ? "s" : ""}` });
    return w;
  }

  tip(m, s, marks) {
    const d = s?.data;
    const lines = [m.name ?? "This computer"];
    if (d && !s.error) {
      lines.push(`Load ${d.load?.toFixed(2)} on ${d.cpus} CPUs, up ${uptime(d.up) ?? "?"}`);
      if (d.disk) lines.push(`${d.disk.mount}: ${d.disk.pct}% full`);
      // More than zero comes from the marks below.
      if (s.updates === 0) lines.push("No pending updates");
    }
    for (const w of marks) if (w.tip) lines.push(w.tip);
    return lines.join("\n");
  }

  // Set only on change: setting re-renders every mod, this one too.
  publish(cx) {
    const out = {};
    for (const m of machines()) {
      const s = this.state[m.name ?? ""];
      const marks = this.marks(m, s);
      out[m.name ?? ""] = {
        marks: marks.map(({ text, level, kind }) => ({ text, level, kind })),
        worst: marks.find((w) => w.kind !== "quiet")?.level ?? null,
        tip: this.tip(m, s, marks),
      };
    }
    if (JSON.stringify(shared(KEY)) === JSON.stringify(out)) return;
    cx.spawn(async () => setShared(KEY, out));
  }

  render(cx) {
    if (!checking()) this.publish(cx);
    return div();
  }
}
