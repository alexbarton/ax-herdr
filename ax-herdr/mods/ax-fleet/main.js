// Fleet: every machine Herdr knows at a glance, in the sidebar below the
// agents. One row per machine: its color (as ax-pane marks its panes), name,
// warnings (offline, failed units as red pills; reboot required and pending
// updates as quiet dim marks), and the fullest disk and the 1-minute load only
// when they are high (disk from 80%, load at the CPU count). Hover
// for details; click to go to a space on that machine, or start one there.
// probe.sh gathers the numbers on each machine. The colors come from
// ax-pane's machines.js, which ax-pane publishes as shared "ax.machines".

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { machines, spaces, run, theme, exec, readTextFile, appHome, window, layout, checking, shared } from "herdr";

const FAST = 30 * 1000; // load, disks, units, reboot
const FULL = 15 * 60 * 1000; // pending updates, too
const ROW = 24;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, as in the shipped mods.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// A machine's entry, as in ax-pane: from the table, else a color picked by
// its name.
function specFor(table, name) {
  const spec = table.machines?.[name];
  if (spec?.color || spec?.danger) return spec;
  const auto = table.auto ?? [];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return { ...spec, color: auto[h % auto.length] };
}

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
    this.hovered = null;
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

  // Warnings for a machine: [{ text, level, tip }], level "blocked" (red)
  // or "working" (orange), most urgent first.
  warnings(m, s) {
    if (m.layout === "unavailable" || s?.error) return [{ text: "offline", level: "blocked", tip: s?.error ?? "Not reachable" }];
    const d = s?.data;
    if (!d) return [];
    const w = [];
    if (d.failed > 0) w.push({ text: `${d.failed} failed`, level: "blocked", tip: `${d.failed} failed systemd unit${d.failed > 1 ? "s" : ""}` });
    // Routine chores, not trouble: drawn as dim marks, not pills.
    if (d.reboot) w.push({ text: "⟳", size: 13, level: "working", quiet: true, tip: "Reboot required" });
    if (s.updates > 0) w.push({ text: `↑${s.updates}`, level: "working", quiet: true, tip: `${s.updates} pending update${s.updates > 1 ? "s" : ""}` });
    return w;
  }

  color(t, name) {
    if (!name) return t.dim;
    const spec = specFor(shared("ax.machines") ?? {}, name);
    if (spec.danger) return t.blocked;
    return spec.color?.startsWith("#") ? spec.color : (t[spec.color] ?? t.accent);
  }

  tip(m, s, warn) {
    const d = s?.data;
    const lines = [m.name ?? "This computer"];
    if (d && !s.error) {
      lines.push(`Load ${d.load?.toFixed(2)} on ${d.cpus} CPUs, up ${uptime(d.up) ?? "?"}`);
      if (d.disk) lines.push(`${d.disk.mount}: ${d.disk.pct}% full`);
      // More than zero comes from the warnings below.
      if (s.updates === 0) lines.push("No pending updates");
    }
    for (const w of warn) lines.push(w.tip);
    lines.push(spaces().some((p) => p.machine === m.name) ? "Click: go to its space" : "Click: new space there");
    return lines.join("\n");
  }

  go(name) {
    const space = spaces().find((p) => p.machine === name);
    if (space) run("space.select", { id: space.id });
    else run("space.new", { machine: name ?? "" });
  }

  render() {
    const t = theme();
    const rail = narrow();
    const rows = machines().map((m) => {
      const key = m.name ?? "";
      const s = this.state[key];
      const d = s?.error ? null : s?.data;
      const warn = this.warnings(m, s);
      // Only real trouble colors the rail's dot; reboot and updates are routine.
      const worst = warn.find((w) => !w.quiet)?.level;
      const mc = this.color(t, m.name);
      const active = spaces().find((p) => p.active)?.machine === m.name;
      const row = h_flex()
        .id(`fleet-${key || "local"}`)
        .h(ROW)
        .flex_none()
        .rounded(8)
        .items_center()
        .cursor_pointer()
        .when(active && rail, (el) => el.bg(t.selected)) // the rail has no names to brighten
        .hover((st) => st.bg(t.hover))
        .tooltip(this.tip(m, s, warn))
        .on_click(() => this.go(m.name));
      if (rail) {
        // A 32 px cell, as ax-side's rail cells, so the highlight matches theirs.
        return h_flex().flex_none().justify_center().child(row.w(32).rounded(6).justify_center()
          .child(div().size(8).rounded(4).bg(worst ? t[worst] : mc)));
      }
      const loadHigh = d && d.cpus > 0 && d.load >= d.cpus;
      const diskLevel = d?.disk ? (d.disk.pct >= 90 ? "blocked" : d.disk.pct >= 80 ? "working" : null) : null;
      return row
        .px(8)
        .gap(7)
        .child(div().size(8).flex_none().rounded(4).bg(mc))
        .child(div().flex_1().min_w(0).truncate().text_color(m.layout === "unavailable" ? t.dim : active ? t.foreground : t.muted).child(m.name ?? "This computer"))
        .children(warn.map((w) => w.quiet
          ? div().flex_none().text_size(w.size ?? 11).text_color(t.dim).child(w.text)
          : div().flex_none().px(5).h(16).flex().items_center().rounded(5).bg(t[w.level] + "26")
            .text_size(10.5).font_semibold().text_color(t[w.level]).child(w.text)))
        .when(Boolean(diskLevel), (el) => el.child(
          div().flex_none().text_size(11).text_color(t[diskLevel]).child(`disk ${d.disk.pct}%`)))
        .when(Boolean(loadHigh), (el) => el.child(
          div().flex_none().text_size(11).text_color(t.blocked).child(`load ${d.load.toFixed(1)}`)));
    });
    return v_flex()
      .size_full()
      .bg(t.chrome)
      .text_size(12.5)
      .when(!rail, (el) => el.child(
        // As ax-side's Agents heading: 30 px high, 6 px below the top.
        h_flex().px(16).h(30).mt(6).flex_none().items_center()
          .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Fleet"))))
      .child(v_flex().id("fleet-list").flex_1().min_h(0).px(rail ? 0 : 8).pt(rail ? 8 : 0).overflow_y_scrollbar().children(rows));
  }
}
