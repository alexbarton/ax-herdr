import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, theme, home, exec, shared, setShared, checking, readTextFile, appHome } from "herdr";
import { MACHINES, AUTO } from "./machines.js";

// ax-pane: a clone of the shipped `sheet-pane` that marks panes on another
// machine: a pill with its name and the header tinted in its color, and "~"
// for that machine's home. After a Herdr update, clone `sheet-pane` again
// and carry over what's marked "AX".

// AX: remote ids carry a "machine/" prefix; local ones have none.
function machineOf(pane) {
  const i = pane?.indexOf("/") ?? -1;
  return i > 0 ? pane.slice(0, i) : null;
}

// AX: a machine's entry: from the table, else a color picked by its name.
// The same function is in ax-fleet (mods can't import each other's files).
function specFor(table, name) {
  const spec = table.machines?.[name];
  if (spec?.color || spec?.danger) return spec;
  const auto = table.auto ?? [];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return { ...spec, color: auto[h % auto.length] };
}

function resolve(t, color) {
  if (!color) return t.accent;
  return color.startsWith("#") ? color : (t[color] ?? t.accent);
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd, h) {
  if (!cwd) return "";
  if (!h) return cwd;
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function programInk(theme, background) {
  const rgb = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16));
  const linear = channel => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const black = (light + 0.05) / 0.05;
  const white = 1.05 / (light + 0.05);
  const ink = black >= white ? 0 : 255;
  const mix = weight => "#" + rgb.map(channel =>
    Math.round(channel + (ink - channel) * weight).toString(16).padStart(2, "0")
  ).join("");
  const foreground = mix(1);
  return {
    ...theme, foreground, muted: foreground, dim: mix(0.78), hover: mix(0.12),
    accent: foreground, working: foreground, blocked: foreground, done: foreground,
  };
}

export default class Pane extends View {
  init(_props, cx) {
    this.hovered = false;
    if (checking()) return;
    // AX: the machine table with this computer's machines.local.json, shared
    // as "ax.machines" for every header and for ax-fleet. Set only on
    // change: setting re-renders every mod.
    cx.spawn(async () => {
      let local = {};
      try {
        local = JSON.parse(await readTextFile(`${appHome()}/mods/ax-pane/machines.local.json`) ?? "{}");
      } catch (e) {
        console.log(`ax-pane: machines.local.json: ${e?.message ?? e}`);
      }
      const table = { machines: { ...MACHINES, ...local }, auto: AUTO };
      if (JSON.stringify(shared("ax.machines")) !== JSON.stringify(table)) setShared("ax.machines", table);
    });
    // AX: each remote machine's home, asked once and kept in shared state
    // for every header: "~" means that machine's home, not this Mac's.
    const m = machineOf(props()?.pane);
    if (!m || (shared("ax-pane.homes") ?? {})[m]) return;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: m, timeout: 10000 });
        const h = r.stdout.trim();
        if (r.code === 0 && h.startsWith("/")) setShared("ax-pane.homes", { ...(shared("ax-pane.homes") ?? {}), [m]: h });
      } catch {}
      cx.notify();
    });
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/pane/${icon}.svg`).size(14));
  }

  render() {
    const pane = props()?.pane;
    const all = panes();
    const p = all.find(p => p.pane === pane);
    if (!p) return div();
    const base = theme();
    const background = p.program_background;
    const t = background ? programInk(base, background) : base;
    // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
    const title = p.title && p.title !== p.terminal && !/^t\d+$/.test(p.title) ? p.title : null;
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || title || p.program?.name || "terminal";
    const pic = icon(p.program, 14, p.focused ? t.foreground : t.dim);
    const st = p.status;
    // AX: the pane's machine, if not this computer.
    const machine = machineOf(pane);
    const spec = machine ? specFor(shared("ax.machines") ?? { machines: MACHINES, auto: AUTO }, machine) : null;
    const mc = spec ? (spec.danger ? base.blocked : resolve(base, spec.color)) : null;
    const h = machine ? (shared("ax-pane.homes") ?? {})[machine] : home();
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(14)
      .gap(8)
      .items_center()
      .when(!background, el => el.bg(t.background))
      .when(Boolean(mc) && !background, el => el.bg(mc + (spec.danger ? "33" : "1f")))
      .text_size(12.5)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(mc), el => el.child(
        div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(mc + "40")
          .text_size(10.5).font_semibold().text_color(mc)
          .child((spec.danger ? "⚠ " : "") + (spec.label ?? machine))))
      .when(Boolean(pic), (el) => el.child(div().flex_none().opacity(p.focused || background ? 1 : 0.6).child(pic)))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(p.focused ? t.foreground : t.muted).child(name))
      .when(p.zoomed, el => el.child(h_flex().id(`ph-zoomed-${pane}`).flex_none().h(20).px(7).gap(5).items_center().rounded(6)
        .bg(t.accent + "24").text_size(11).font_medium().text_color(t.accent).cursor_pointer()
        .hover(s => s.bg(t.accent + "38")).tooltip("Show all panes")
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.zoom", { pane }); })
        .child(svg("mods/pane/unzoom.svg").size(12))
        .child(`Zoomed · ${all.filter(o => o.tab === p.tab).length} panes`)))
      .child(div().flex_1().truncate().text_color(t.dim).child(p.branch ? `${folder(p.cwd, h)} · ${p.branch}` : folder(p.cwd, h)))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .when(this.hovered, el => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane })));
  }
}
