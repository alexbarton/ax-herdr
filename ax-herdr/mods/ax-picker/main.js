// Go to a pane, on any machine. Styled after the T3 layout's picker: a row
// per pane with what it is (a shell's folder, an agent's task, a program)
// and, under it, its program (shells: just the icon), machine (only another
// one), space and tab. Order: the pane you were in before (so ⌘P, Enter goes
// back and forth), panes that need you, the other panes you were in lately
// (ax-tabs keeps them in shared "ax-tabs.recent"), then the rest in sidebar
// order; the pane you're in isn't listed. Typing filters (every word must
// match: machine, space, tab, title, program, folder), title matches first.
// Last rows: new work, a tab in the shown space (unless the filter is about
// somewhere else) and a space on its machine, or on the machines a filter
// names; when no pane matches, the other words name it.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, panes, machines, focused, run, theme, props, closeOverlay, shared, layoutOptions, home, window, exec } from "herdr";
import { scrollList, step } from "./list.js";

// AX: new spaces start in their machine's home, as ax-side's newSpace() does.
const newSpace = async (machine, name) => {
  const folder = machine
    ? (await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine }).catch(() => null))?.stdout
    : home();
  run("space.new", { machine, ...(folder ? { folder } : {}), ...(name ? { name } : {}) });
};

const ROW = 48;
// Seven rows, then the list scrolls.
const LIST_MAX = 7 * ROW;
const RECENT = "ax-tabs.recent";

// Space marks as ax-side draws them: a color dot (or the leading emoji), or
// with the layout's "letter" marks a strong colored square with the first
// letter. ax-side gives each space its color, kept by space id in shared
// "space.colors" (a theme color name, "ansi6", or a picked #rrggbb); this
// only reads them.
const DEFAULT_COLOR = "ansi6";
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84" };
const isHex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const colorFill = (t, c) => (isHex(c) ? c : t[c ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR]);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// A share of a #rrggbb color's opacity, two hex digits ("12" is 7%).
const alpha = (c, share) => (isHex(c) ? c + share : c);

// Keep the whole leading emoji in the mark (same rule as ax-side).
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

// `ring`: on the selected row, where a dark mark would sink into the highlight.
function spaceMark(t, s, colors, ring) {
  const color = colors[s.id];
  const box = () => h_flex().size(18).flex_none().items_center().justify_center();
  if (layoutOptions().space_marks === "letter") {
    const fill = STRONG[color ?? DEFAULT_COLOR] ?? colorFill(t, color);
    const ink = isHex(fill) && !Object.values(STRONG).includes(fill) && luminance(fill) > 0.18 ? "#1b1b1b" : "#ffffff";
    return box().rounded(5).bg(fill).text_size(10.5).font_bold().text_color(ink)
      .when(ring, (el) => el.border_1().border_color(alpha(t.foreground, "99")))
      .child(EMOJI.exec(s.name)?.[0] ?? ([...s.name][0]?.toUpperCase() ?? "?"));
  }
  const emoji = EMOJI.exec(s.name)?.[0];
  return box().child(emoji ? div().text_size(14).child(emoji)
    : div().size(10).rounded(3).bg(colorFill(t, color)).when(ring, (el) => el.border_1().border_color(alpha(t.foreground, "99"))));
}

// A folder as people read it: "~" for the home (here: ours; elsewhere: the
// usual /home/<user> and /root).
function shortPath(cwd, machine) {
  if (!cwd) return "";
  if (!machine) {
    const h = home();
    return h && (cwd === h || cwd.startsWith(h + "/")) ? "~" + cwd.slice(h.length) : cwd;
  }
  return cwd.replace(/^\/(?:home\/[^/]+|root)(?=\/|$)/, "~");
}

// The title a program set, if it tells more than the program's name or the
// folder: an agent's task, the file an editor has open. A program that sets
// none leaves the terminal's address ("t16"); shells and tmux often set
// "user@host: folder".
function ownTitle(p) {
  const own = (p.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  const folder = (p.cwd ?? "").split("/").pop();
  const telling = own && own !== p.terminal && !/^t\d+$/.test(own)
    && own.toLowerCase() !== p.program.name.toLowerCase() && own.toLowerCase() !== p.program.key
    && !/^[~/]/.test(own) && !own.includes("@") && own !== folder;
  return telling ? own : null;
}

// What a pane is: the name someone gave it; a shell's folder; else the
// program's own title, then the program (a folder alone said less: "~").
function paneTitle(p, machine) {
  if (p.name) return p.name;
  if (p.mod) return p.title || p.mod;
  if (!p.program || p.program.shell) return shortPath(p.cwd, machine) || p.program?.name || "shell";
  return ownTitle(p) || p.program.name;
}

function programIcon(p, size, color) {
  if (p?.icon) return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
  return svg("mods/ax-picker/icons/terminal.svg").size(size).flex_none().text_color(color);
}

// What the filter matches for a machine: its name, or for this computer
// both words people use.
const where = (m) => m ?? "this computer local";

const machineIcon = (m) => svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`);
const machineLabel = (m) => m ?? "This computer";

// A worktree space's checkout before its name, "Donau ⑂ cg01-smtp-relay",
// as ax-side lists it under that (its icon too).
const belongs = (t, up) => (el) => el.child(div().flex_none().child(up.name))
  .child(svg("mods/workspace-chrome/branch.svg").size(12).flex_none().text_color(t.muted));

export default class Picker extends View {
  init(_props, cx) {
    this.filter = "";
    this.sel = undefined;
    this.input = InputState.new({ placeholder: "Go to a pane, space or machine…" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.sel = undefined;
      cx.notify();
    });
    this.input.on("submit", () => this.go(this.items().find((r) => r.key === this.sel)));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  close() {
    closeOverlay(props().overlay);
  }

  items() {
    const typed = this.filter.split(/\s+/).filter(Boolean);
    const words = typed.map((w) => w.toLowerCase());
    const matches = (hay) => words.every((w) => hay.includes(w));
    const sp = spaces(), ps = panes();
    // A worktree space's checkout space: ax-side publishes where it lists it.
    const parents = shared("space.parents") ?? {};
    const upOf = (s) => sp.find((x) => x.id === parents[s.id]) ?? null;
    const here = focused()?.pane;
    const recent = (shared(RECENT) ?? []).filter((p) => p !== here);
    const rows = [];
    for (const s of sp) {
      const up = upOf(s);
      for (const c of s.tabs) {
        for (const p of ps.filter((q) => q.tab === c.id)) {
          const title = paneTitle(p, s.machine);
          const hay = [where(s.machine), up?.name, s.name, c.named ? c.name : "", title, p.title, p.program?.name, p.program?.key, p.cwd].join(" ").toLowerCase();
          if (p.pane === here || !matches(hay)) continue;
          rows.push({ kind: "pane", key: `pane:${p.pane}`, p, s, c, up, title, titled: matches(title.toLowerCase()) });
        }
      }
    }
    // The pane you were in before, those that need you, the other recent
    // ones (newest first), the rest. The one you're in isn't listed.
    const tier = (r) => {
      const at = recent.indexOf(r.p.pane);
      if (at === 0) return [0, 0];
      if (r.p.status === "blocked" || r.p.status === "done") return [1, r.p.status === "blocked" ? 0 : 1];
      return at > 0 ? [2, at] : [3, 0];
    };
    const sorted = rows.map((r, i) => ({ r, i, k: tier(r) }))
      .sort((a, b) => (words.length ? (b.r.titled - a.r.titled) : 0) || a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.i - b.i)
      .map(({ r }) => r);

    const shown = sp.find((s) => s.active);
    const shownUp = shown && upOf(shown);
    if (shown && matches(`${where(shown.machine)} ${shownUp?.name ?? ""} ${shown.name}`.toLowerCase()))
      sorted.push({ kind: "tab", key: "new-tab", s: shown, up: shownUp });
    const ms = machines();
    const targets = [null, ...ms.map((m) => m.name).filter(Boolean).sort((a, b) => a.localeCompare(b))];
    // Words that pick machines: each in some machine's name.
    const picks = (w) => targets.some((m) => where(m).includes(w));
    const named = words.length ? targets.filter((m) => words.filter(picks).every((w) => where(m).includes(w)) && words.some((w) => where(m).includes(w))) : [];
    // Nothing matched: the other words name a new space ("prod notes" is
    // a space "notes" on prod).
    const name = rows.length ? "" : typed.filter((w) => !picks(w.toLowerCase())).join(" ");
    for (const m of named.length ? named : [shown?.machine ?? null])
      sorted.push({ kind: "space", key: `new-space:${m ?? ""}`, machine: m, name, layout: ms.find((x) => x.name === m)?.layout ?? "ready" });
    return sorted;
  }

  go(r) {
    if (!r) return;
    this.close();
    if (r.kind === "tab") run("tab.new", { space: r.s.id });
    else if (r.kind === "space") newSpace(r.machine ?? "", r.name);
    else {
      // A tab shows its zoomed pane whichever is focused: zoom to this one first.
      const ps = panes();
      if (!r.p.zoomed && ps.some((q) => q.tab === r.p.tab && q.zoomed)) run("pane.zoom", { pane: r.p.pane });
      run("pane.focus", { pane: r.p.pane });
    }
  }

  status(t, st) {
    if (st === "working") return svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().text_color(t.working).spin(900);
    if (st === "blocked") return div().flex_none().px(6).rounded(4).bg(alpha(t.blocked, "26")).text_size(11).font_semibold().text_color(t.blocked).child("needs you");
    if (st === "done") return div().size(7).flex_none().rounded_full().bg(t.done);
    return null;
  }

  row(t, r, on, colors) {
    const base = h_flex().id(r.key).w_full().h(ROW).px(10).py(6).gap(10).rounded(8).items_center()
      .cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .on_hover((over, cx) => { if (over && this.sel !== r.key) { this.sel = r.key; cx.notify(); } })
      .on_click(() => this.go(r));
    const second = () => h_flex().min_w(0).gap(5).items_center().text_size(12).line_height("16px").text_color(t.dim);
    if (r.kind !== "pane") {
      const m = r.kind === "space" ? r.machine : r.s.machine;
      const note = r.kind === "space" && (r.layout === "unavailable" ? "unavailable" : r.layout === "loading" ? "connecting…" : null);
      return base
        .child(h_flex().size(18).flex_none().items_center().justify_center().child(svg("mods/workspace-chrome/plus.svg").size(14).text_color(t.muted)))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_color(t.foreground).child(r.kind === "tab" ? "New tab" : r.name ? `New space \u201c${r.name}\u201d` : "New space"))
          .child(second()
            .when(r.kind === "space" || !!m, (el) => el
              .child(machineIcon(m).size(12).flex_none().text_color(t.muted))
              .child(div().flex_none().text_color(t.muted).child(machineLabel(m))))
            .when(r.kind === "tab", (el) => el.when(!!m, (el) => el.child("·"))
              .when(!!r.up, belongs(t, r.up))
              .child(div().min_w(0).truncate().child(r.s.name)))))
        .when(!!note, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(note)));
    }
    const { p, s, c, up } = r;
    const tab = c.named ? c.name : s.tabs.length > 1 ? `tab ${c.index}` : null;
    const st = this.status(t, p.status);
    // A shell's icon says enough, as does a program already in the title; the
    // machine only when it's another one.
    const shell = !p.mod && (!p.program || p.program.shell || r.title === p.program.name);
    return base
      .child(h_flex().w(18).h(20).self_start().flex_none().items_center().justify_center().child(spaceMark(t, s, colors, on)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_color(t.foreground).child(r.title))
        .child(second()
          .child(programIcon(p.program, 12, t.muted))
          .when(!shell, (el) => el.child(div().flex_none().text_color(t.muted).child(p.mod ? "Panel" : p.program?.name ?? "Terminal")).child("·"))
          .when(!!s.machine, (el) => el
            .child(machineIcon(s.machine).size(12).flex_none().text_color(t.muted))
            .child(div().flex_none().text_color(t.muted).child(s.machine))
            .child("·"))
          .when(!!up, belongs(t, up))
          .child(div().min_w(0).truncate().child([s.name, tab].filter(Boolean).join(" › ")))))
      .when(!!st, (el) => el.child(st));
  }

  render() {
    const t = theme();
    const colors = shared("space.colors") ?? {};
    const items = this.items();
    // Opens on the first row: the pane you were in before, never the one
    // you're in (Enter would go nowhere). Typing starts on the first match.
    if (this.sel === undefined || !items.some((r) => r.key === this.sel)) this.sel = items[0]?.key;
    const at = items.findIndex((r) => r.key === this.sel);
    const mac = window()?.platform === "macos";
    const keycap = (label) => div().min_w(20).h(20).px(4).flex().flex_none().items_center().justify_center().rounded(4)
      .bg(alpha(t.foreground, "12")).text_size(12).font_medium().text_color(t.muted).child(label);
    const hint = (keys, what) => h_flex().gap(4).items_center().children(keys.map(keycap)).child(what);
    return v_flex()
      .id("ax-picker")
      .track_focus(this.handle)
      .size_full()
      .min_h(0)
      .rounded(14)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .shadow_2xl()
      .text_size(14)
      .line_height("20px")
      .on_key_down((e, cx) => {
        if (e.key === "escape") return this.close();
        const to = step(e, at, items.length);
        if (to < 0) return;
        this.sel = items[to].key;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().h(36).my(6).flex_none().pl(18).pr(20).gap(8).items_center()
        .child(svg("mods/workspace-chrome/search.svg").size(16).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(14).text_color(t.foreground)))
      .child(div().flex_none().h(1).bg(alpha(t.foreground, "12")))
      .child(div().flex_none().my(8).px(8).child(scrollList(this, "ax-picker-rows", {
        count: items.length, row: ROW, at, height: Math.min(items.length * ROW, LIST_MAX),
        draw: (i) => this.row(t, items[i], i === at, colors),
        wheeled: (keep) => { if (items[keep]) this.sel = items[keep].key; },
      })))
      .child(h_flex().flex_none().px(16).py(10).gap(12).items_center().rounded_b(13)
        .border_t(1).border_color(alpha(t.foreground, "12")).bg(alpha(t.foreground, "06"))
        .text_size(12).font_medium().text_color(t.muted)
        .child(hint(["↑", "↓"], "Navigate"))
        .child(hint([mac ? "↩" : "Enter"], "Go"))
        .child(hint(["Esc"], "Close"))
        .child(div().flex_1())
        .child(hint([mac ? "⌘P" : "Ctrl+P", mac ? "↩" : "Enter"], "Back and forth")));
  }
}
