// Machines: the one place that knows how the other machines are marked. It
// draws nothing (the layout floats it, and a floating block that renders an
// empty div() doesn't show), so it runs whatever the layout shows.
//
// It publishes shared "ax-machines.table": for every machine in machines()
// and in the table, { color, label, danger, home }. ax-tabs, ax-pane and
// ax-fleet only read it.
//
//   color:  a theme color name ("ansi4", "blocked", ...) or "#rrggbb"; a
//           danger machine's is "blocked", one without an entry gets one
//           from "auto", picked by a hash of its name, the same everywhere
//   label:  its display name (default: the machine name)
//   danger: a machine to be careful on (production): red, with a warning sign
//   home:   its $HOME, asked once it's reachable (null until then), so
//           folders there can show as "~"
//
// machines.json (tracked) has the entries and "auto"; machines.local.json
// (untracked, one per computer, optional) adds or overrides entries, e.g. at
// work: { "db1": { "danger": true }, "build": { "color": "ansi14" } }.
// Saving either file reloads this mod, which publishes again. Red (ansi1,
// ansi9) is left out of the colors on purpose: it is "blocked", for danger.

import { View, div } from "gpui-kit";
import { machines, shared, setShared, exec, readTextFile, appHome, checking } from "herdr";

const KEY = "ax-machines.table";
// Shared keys of the old arrangement (ax-pane published both), cleared once.
const OLD = ["ax.machines", "ax-pane.homes"];

async function readJson(file) {
  try {
    return JSON.parse(await readTextFile(`${appHome()}/mods/ax-machines/${file}`) ?? "{}");
  } catch (e) {
    console.log(`ax-machines: ${file}: ${e?.message ?? e}`);
    return {};
  }
}

function autoColor(auto, name) {
  if (!auto.length) return "accent";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return auto[h % auto.length];
}

export default class Machines extends View {
  init(_props, cx) {
    this.table = null;
    this.auto = [];
    // Homes survive restarts in the shared value; only missing ones are asked.
    this.homes = Object.fromEntries(Object.entries(shared(KEY) ?? {}).map(([n, e]) => [n, e?.home]).filter(([, h]) => h));
    this.asking = new Set();
    this.failed = {};
    if (checking()) return;
    cx.spawn(async (cx) => {
      const [base, local] = await Promise.all([readJson("machines.json"), readJson("machines.local.json")]);
      this.table = { ...(base.machines ?? {}), ...local };
      this.auto = Array.isArray(base.auto) ? base.auto : [];
      for (const key of OLD) if (shared(key) != null) setShared(key, null);
      cx.notify();
    });
  }

  // Set only on change: setting re-renders every mod, this one too.
  publish(cx) {
    if (!this.table) return;
    const names = new Set([...Object.keys(this.table), ...machines().map((m) => m.name).filter(Boolean)]);
    const out = {};
    for (const name of [...names].sort()) {
      const spec = this.table[name] ?? {};
      out[name] = {
        color: spec.danger ? "blocked" : spec.color ?? autoColor(this.auto, name),
        label: spec.label ?? name,
        danger: Boolean(spec.danger),
        home: this.homes[name] ?? null,
      };
    }
    if (JSON.stringify(shared(KEY)) === JSON.stringify(out)) return;
    cx.spawn(async () => setShared(KEY, out));
  }

  // Each reachable machine's home, once; after a failure, again a minute
  // later at the earliest (render runs on every change of live data).
  askHomes(cx) {
    for (const m of machines()) {
      const name = m.name;
      if (!name || m.layout === "unavailable" || this.homes[name] || this.asking.has(name)) continue;
      if (Date.now() - (this.failed[name] ?? 0) < 60000) continue;
      this.asking.add(name);
      cx.spawn(async (cx) => {
        try {
          const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: name, timeout: 10000 });
          const h = r.stdout.trim();
          if (r.code === 0 && h.startsWith("/")) this.homes[name] = h;
          else this.failed[name] = Date.now();
        } catch {
          this.failed[name] = Date.now();
        }
        this.asking.delete(name);
        cx.notify();
      });
    }
  }

  render(cx) {
    if (!checking()) {
      this.publish(cx);
      this.askHomes(cx);
    }
    return div();
  }
}
