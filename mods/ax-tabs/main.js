import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { Button, h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, focused, machines, checking, run, openOverlay, closeOverlay, theme, window, shared, setShared, layout, settings, props, nextCommand, keys, exec, home, notify } from "herdr";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";
import { moveTab } from "./move.js"; // AX


// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const TAB_HEIGHT = 35;
// AX: "cmd-1" → "⌘1", for the key hints on the tabs.
const MOD = { cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" };

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

// AX: an unnamed tab at a shell prompt is named after where it is: nothing at
// the space's root (its key hint tells the tabs apart), the path below the
// root, else the folder with "~". null: not such a tab, label() names it.
function shellPlace(tab, lead, root, h) {
  if (tab.named || lead?.program?.agent || !lead?.program?.shell || !lead.cwd) return null;
  if (root && lead.cwd === root) return "";
  if (root && lead.cwd.startsWith(root + "/")) return lead.cwd.slice(root.length + 1);
  return shortPath(lead.cwd, h);
}

// AX: a tab's name and tooltip: shellPlace(), else label(). A shell at the
// root keeps its number as name when it shows no key hint (compact, squeezed).
function tabName(tab, lead, root, h, hint) {
  const place = shellPlace(tab, lead, root, h);
  const name = place === "" ? (hint ? "" : tab.name) : place ?? label(tab, lead);
  return { name, tip: name || `${lead.program?.name ?? "Shell"} · ${shortPath(lead.cwd, h)}` };
}

function shortPath(cwd, h) {
  if (!h) return cwd;
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

// AX: how many panes a split tab has: a split icon and the number, in the
// key hint's color (outlined, it read as "3 3" beside a bare key digit).
function paneCount(n, t, color) {
  return h_flex().flex_none().gap(2).items_center().text_size(10.5).text_color(color)
    .tooltip(`${n} panes`).child(svg("mods/pane/split-right.svg").size(12)).child(String(n));
}

// AX: where the tabs are, as a breadcrumb before them: another machine
// quietly ("● build ›"; a danger machine as a "⚠ prod" pill in its color),
// then the space's name, which a tab at the root leaves out.
function breadcrumb(t, space, compact) {
  const name = space.machine;
  // From ax-machines; until it has published, a remote space shows its name only.
  const spec = name ? shared("ax-machines.table")?.[name] ?? { label: name } : null;
  const label = spec?.label;
  // A danger machine's own color too (the pill and its ⚠ say danger), so
  // several danger machines stay apart.
  const color = spec?.color?.startsWith("#") ? spec.color : t[spec?.color] ?? t.accent;
  return h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center().gap(6).pr(10).text_size(12.5)
    .when(Boolean(spec) && !spec.danger, el => el
      .child(div().size(7).flex_none().rounded(4).bg(color))
      .child(div().min_w(0).max_w(compact ? 70 : 140).truncate().text_color(t.muted).child(label))
      .child(div().flex_none().text_color(t.dim).child("›")))
    .when(Boolean(spec?.danger), el => el.child(div().flex_none().px(6).h(20).max_w(compact ? 90 : 160).flex().items_center().rounded(5)
      .bg(color).font_semibold().text_color(inkOn(color)).truncate().child("⚠ " + label)))
    .child(div().min_w(0).max_w(compact ? 80 : 180).truncate().font_medium().text_color(t.foreground).child(space.name));
}

// Black or white text, whichever reads better on a program's background.
function inkOn(hex) {
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

function mix(background, foreground, weight) {
  return "#" + [1, 3, 5].map(i => {
    const base = parseInt(background.slice(i, i + 2), 16);
    const ink = parseInt(foreground.slice(i, i + 2), 16);
    return Math.round(base + (ink - base) * weight).toString(16).padStart(2, "0");
  }).join("");
}

// AX: AX-Monokai's signal colors, as VS Code uses them: pink marks where you
// are (active tab, open panel), orange a hover. The theme's ANSI colors, so
// another theme brings its own.
const signal = t => ({ pink: t.ansi1, orange: t.ansi3 });

function shownPanel(panel, body) {
  return panel && !panel.hidden ? body?.active ?? null : null;
}

function savedPanels() {
  try {
    const panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    if (panels && typeof panels === "object" && !Array.isArray(panels)) return panels;
  } catch {}
  return {};
}

// ax-tabs: a clone of the shipped `sheet-tabs` with a JJ panel button (after
// the others, always offered), the layout's `panels` prop, mod commands for
// keys and the palette (see init), a new space keeping the side panel as the
// space before it had it, and the space above shown when one ends. After a
// Herdr update, clone `sheet-tabs` again and carry over what's marked "AX".

// AX: the palette's dialogs, by mod command: [mod, action, width, height].
const DIALOGS = {
  "worktree-new": ["worktree", "new", 460, 280],
  "worktree-open": ["worktree", "open", 560, 480],
  "jj-workspace-new": ["ax-jj-workspace", "new", 460, 340],
  "jj-workspace-open": ["ax-jj-workspace", "open", 560, 480],
  "jj-workspace-remove": ["ax-jj-workspace", "remove", 460, 270],
};

// The panes you were in, the one you're in first, for ax-picker's order
// (⌘P, Enter goes back): kept here, as the tab bar always shows and
// re-renders on every focus change, so every way of moving counts. A
// closed pane leaves it; one on a machine whose layout hasn't loaded yet
// (ids there are "<machine>/<pane>") stays until it has.
const RECENT = 30;
function keepRecent() {
  const here = focused()?.pane, open = new Set(panes().map(p => p.pane)), was = shared("ax-tabs.recent") ?? [];
  const ready = new Set(machines().filter(m => m.layout === "ready").map(m => m.name));
  const known = p => !p.includes("/") || ready.has(p.slice(0, p.indexOf("/")));
  const next = [...(here ? [here] : []), ...was.filter(p => p !== here)].filter(p => open.has(p) || !known(p)).slice(0, RECENT);
  if (next.length !== was.length || next.some((p, i) => p !== was[i])) setShared("ax-tabs.recent", next);
}

// AX: the space to show when the shown one ended and Herdr went on to the next
// in the list: the one above, unless only the next is on the same machine.
// Null keeps what's shown, e.g. a space picked on purpose, or when the ended
// one's machine is merely unavailable.
function spaceAbove(was, now) {
  const open = new Set(now.map(s => s.id)), gone = was.find(s => s.active);
  if (!gone || open.has(gone.id)) return null;
  if (gone.machine && machines().find(m => m.name === gone.machine)?.layout !== "ready") return null;
  const left = was.filter(s => s === gone || open.has(s.id)), at = left.indexOf(gone);
  const above = left[at - 1], next = left[at + 1];
  if (!above || !next || now.find(s => s.active)?.id !== next.id) return null;
  return above.machine !== gone.machine && next.machine === gone.machine ? null : above.id;
}

export default class Tabs extends View {
  init(_props, cx) {
    this.roots = {}; // AX: before the menu returns, for tabName()
    // Opened as the popup listing tabs scrolled out of view.
    if (props()?.hidden) {
      this.menu = { ids: props().hidden, at: 0, focus: cx.focus_handle(), scroll: ScrollHandle.new() };
      this.menu.focus.focus();
      return;
    }
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.shown = [];
    this.widths = new Map();
    this.edges = { left: [], right: [] };
    if (checking()) return;
    // AX: "ax-tabs.jj" (a key): show the JJ panel and give it the keyboard.
    // Mod commands reach shown copies only: ask once the panel has drawn.
    // "ax-tabs.worktree-*" and "ax-tabs.jj-workspace-*" (palette): the
    // worktree or JJ workspace dialog, as the + menu opens it, for the shown
    // space. "ax-tabs.toggle-<files|changes|jj>" (a key): what that panel's
    // button does, leaving the keyboard where it is.
    // "ax-tabs.move-tab" (palette) asks for the space, then "move-tab-go"
    // (from that dialog) moves the tab.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        const space = spaces().find(s => s.active);
        const dialog = DIALOGS[c];
        if (c === "move-tab") {
          const tab = space?.tabs.find(x => x.active);
          if (tab) openOverlay({ mod: "ax-move-tab", kind: "dialog", width: 460, height: 360, props: { tab: tab.id } });
          continue;
        }
        if (c === "move-tab-go") {
          const move = shared("ax-tabs.move");
          setShared("ax-tabs.move", null);
          if (!move) continue;
          try { await moveTab(move, cx); } catch (error) { notify({ title: "Move tab", body: error?.message ?? String(error), level: "error" }); }
          continue;
        }
        if (dialog) {
          if (!space) continue;
          const [mod, action, width, height] = dialog;
          // Remove acts on the space's own folder, not the focused pane's.
          const folder = action === "remove" ? undefined : panes().find(p => p.focused)?.cwd;
          openOverlay({ mod, kind: "dialog", width, height, props: { space: space.id, folder, action } });
          continue;
        }
        const toggle = /^toggle-(files|changes|jj)$/.exec(c);
        const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
        const on = id => panel && !panel.hidden && body?.active === id;
        if (toggle) { this.choosePanel(space, on(toggle[1]) ? null : toggle[1], cx); continue; }
        if (c !== "jj") continue;
        if (!on("jj")) this.choosePanel(space, "jj", cx);
        await cx.sleep(100);
        run("ax-jj.focus");
      }
    });
  }

  // The scroll position only settles after layout: look once things have moved.
  measure(cx) {
    if (!this.shown.length || this.measuring) return;
    this.measuring = cx.timer.after(30, cx => {
      this.measuring = null;
      // Size observers schedule a fresh measurement when the strip gets space.
      const next = this.hidden(), key = e => `${e.left}|${e.right}`;
      if (key(next) !== key(this.edges)) { this.edges = next; cx.notify(); }
    });
  }

  // Tabs at least partly scrolled out of view on each side, nearest first.
  hidden() {
    const off = this.scroll.offset().x, view = this.scroll.viewport_size().width;
    const left = [], right = [];
    if (view <= 0) return { left, right };
    let x = 0;
    for (const { id } of this.shown) {
      const w = this.widths.get(id);
      if (w === undefined) return this.edges;
      if (x < off - 1) left.unshift(id);
      else if (x + w > off + view + 1) right.push(id);
      x += w;
    }
    return { left, right };
  }

  savePanel(space, value) {
    const panels = savedPanels();
    if (checking() || panels[space] === value) return;
    localStorage.setItem("panels", JSON.stringify({ ...panels, [space]: value }));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, cx => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  syncSidebar(sidebar) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    if (!sidebar) return;

    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the tab row's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = savedPanels()[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      // AX: only a space with a remembered choice changes the panel.
      if (switching && space.id in savedPanels() && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.savePanel(space.id, now);
    }
  }

  // AX: the space's root for shellPlace(): the git top of its first pane's
  // folder (colocated jj repos too), else that folder. Asked once per folder;
  // the folder itself stands in until git answers.
  rootOf(on, cwd, cx) {
    if (!cwd) return null;
    const key = JSON.stringify([on, cwd]);
    if (key in this.roots) return this.roots[key];
    this.roots[key] = cwd;
    if (!checking()) cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on, timeout: 10000 });
        const top = r.stdout.replace(/\n$/, "");
        if (r.code === 0 && top && top !== cwd) { this.roots[key] = top; cx.notify(); }
      } catch {}
    });
    return cwd;
  }

  renderMenu(t, cx) {
    const close = () => closeOverlay(props().overlay);
    const allPanes = panes();
    const space = spaces().find(s => s.active);
    const tabs = (space?.tabs ?? []).filter(tab => this.menu.ids.includes(tab.id));
    // AX: names as the tab bar gives them (tabName()), without key hints.
    const machine = space?.machine ?? null;
    const firstPane = space?.tabs.length ? allPanes.find(p => p.tab === space.tabs[0].id) : null;
    const spaceRoot = firstPane ? this.rootOf(machine, firstPane.cwd, cx) : null;
    const homeDir = machine ? shared("ax-machines.table")?.[machine]?.home : home();
    const pick = tab => { close(); run("tab.select", { id: tab.id }); };
    return v_flex().id("hidden-tabs").track_focus(this.menu.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(tabs.length > 9, el => el.h(300).overflow_y_scrollbar().mode("hover").track_scroll(this.menu.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") close();
        else if ((e.key === "up" || e.key === "down") && tabs.length) {
          this.menu.at = (this.menu.at + (e.key === "down" ? 1 : tabs.length - 1)) % tabs.length;
          if (tabs.length > 9) this.menu.scroll.scroll_to_item(this.menu.at);
        }
        else if (e.key === "enter") { if (tabs[this.menu.at]) pick(tabs[this.menu.at]); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(tabs.map((tab, i) => {
        const lead = allPanes.find(p => p.tab === tab.id && p.program?.agent) ?? allPanes.find(p => p.tab === tab.id);
        const program = lead?.program;
        const name = lead ? tabName(tab, lead, spaceRoot, homeDir, null).name : label(tab, lead); // AX
        return h_flex().id(`hidden-tab-${tab.id}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .text_color(t.foreground).when(i === this.menu.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click(() => pick(tab))
          .child(div().size(14).flex_none().when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14))))
          .child(div().flex_1().min_w(0).truncate().child(name)) // AX
          .when(tab.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
          .when(tab.status === "blocked" || tab.status === "done", el => el.child(div().size(6).rounded(3).flex_none().bg(t[tab.status])));
      }));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.renderMenu(t, cx);
    keepRecent();
    // AX: a space that ends leaves the one above it shown, not the next.
    const now = spaces(), above = spaceAbove(this.spacesWere ?? [], now);
    this.spacesWere = now;
    if (above && !checking()) run("space.select", { id: above });
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    const allPanes = panes();
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    rememberWidth(root, sidebar);
    this.syncSidebar(sidebar);
    // With the sidebar gone the sheet would touch the window's edge: give it the same margin as on the right.
    const leftMargin = findNode(root, "sheet-left-margin");
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 0;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    // AX: the layout's `panels` prop wins over the panels picked on the
    // welcome screen. The JJ panel is always offered, after the others.
    const picked = props()?.panels ?? shared("workspace.panels") ?? ["files", "changes"];
    const enabled = [...picked.filter(id => id !== "jj"), "jj"];
    const windows = w?.platform === "windows";
    const rowWidth = (this.rowWidth ?? Infinity) / settings().zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - restore - 28 < 90;
    const left = Math.max(compact ? 4 : 11, lightsPadding);
    const right = compact ? 4 : 12;
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const tabRoom = rowWidth - left - right - restore - captionWidth - 28;
    // Keep room for the active tab before giving any of it to the panels.
    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0) + 82;
    const iconWidths = enabled.filter(panel => panel === "files" || panel === "changes" || panel === "jj").length * 32;
    const panelLabels = tabRoom >= 110 + panelWidths;
    const panelIcons = panelLabels || tabRoom >= 110 + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths : panelIcons ? iconWidths : 0);
    const narrowTab = tabWidth < 145;

    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, label, action, round = false, size = round ? 22 : 28) => div().id(id).size(size).flex_none().flex().items_center().justify_center()
      .rounded(round ? size / 2 : 6).when(round, el => el.bg(t.raised)).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so it still reads as part of the sheet.
    const onSheet = allPanes.filter(p => p.tab === selected);
    const sheetColor = (onSheet.find(p => p.zoomed) ?? (onSheet.length === 1 ? onSheet[0] : null))?.program_background ?? null;
    const sheetInk = sheetColor && inkOn(sheetColor);
    const closeInk = sheetColor && mix(sheetColor, sheetInk, 0.78);
    // AX: each tab ends with the key that selects it, dim ("cmd-1" → "⌘1";
    // tab.select counts unsettled tabs only). Only tabs with a binding get one.
    const shortcuts = new Map(keys()
      .filter(k => k.section === "global" && /^tab\.select:\d+$/.test(k.action))
      .map(k => [Number(k.action.split(":")[1]), k.keys.split("-").map(p => MOD[p] ?? p.toUpperCase()).join("")]));
    let ordinal = 0;
    const hints = new Map(compact ? [] : shown.filter(tab => !tab.settled).map(tab => [tab.id, shortcuts.get(++ordinal)]));
    const keyHint = c => div().flex_none().text_size(11)
      .text_color(c.active && sheetColor ? mix(sheetColor, sheetInk, 0.45) : t.dim)
      .child(hints.get(c.id));
    // AX: shell tabs are named after their folder, relative to the space's root.
    const machine = space?.machine ?? null;
    const firstPane = shown.length ? allPanes.find(p => p.tab === shown[0].id) : null;
    const spaceRoot = firstPane ? this.rootOf(machine, firstPane.cwd, cx) : null;
    const homeDir = machine ? shared("ax-machines.table")?.[machine]?.home : home();
    const foot = side => svg(`mods/ax-tabs/foot-${side}.svg`).size(9).absolute().bottom(0).text_color(sheetColor ?? t.background);
    const panesOf = c => allPanes.filter(p => p.tab === c.id).length; // AX
    const item = (c, i) => {
      const lead = allPanes.find(p => p.tab === c.id && p.program?.agent) ?? allPanes.find(p => p.tab === c.id);
      const program = lead?.program;
      const programSheet = c.active && sheetColor;
      const ink = c.active ? sheetInk ?? t.foreground : t.dim; // AX: dim, so the active tab stands out
      const squeeze = c.active && narrowTab;
      const { name, tip } = tabName(c, lead, spaceRoot, homeDir, !squeeze && hints.get(c.id)); // AX
      const tab = h_flex().id(`tab-${c.id}`).h(TAB_HEIGHT).px(squeeze ? 4 : 13).gap(squeeze ? 4 : 7).rounded_t(9).items_center().flex_none().text_size(12.5)
        .when(c.active, el => el.bg(sheetColor ?? t.background).font_semibold() // AX: semibold
          .when(Number.isFinite(tabWidth), tab => tab.max_w(Math.max(0, tabWidth - (compact ? 0 : 18))).tooltip(tip))) // AX: tip
        .when(!c.active, el => el.tooltip(tip)) // AX
        // AX: inactive tabs are outlined, open at the bottom, so the active tab is the
        // only filled one and stands out even when it shows only an icon.
        .when(!c.active, el => el.border_t(1).border_x(1).border_color(t.border)) // AX
        .when(!programSheet, el => el.hover(s => c.active ? s.bg(t.hover) : s.bg(t.hover).text_color(t.muted)
          // AX: an orange top edge only, as VS Code's hover line: the sides' 1 px goes to padding, so nothing moves.
          .border_x(0).px(14).border_color(signal(t).orange)))
        .text_color(ink)
        .when(c.active, el => el.border_t(1).border_color(signal(t).pink)) // AX: pink top edge, as VS Code's active tab; follows the rounded corners
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from && from !== c.id && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(div().flex_none().opacity(c.active ? 1 : 0.4) // AX: 0.4
          .child(program.tint ? svg(program.icon).size(14).text_color(ink) : image(program.icon).size(14))))
        .when(name !== "", el => el.child(div().min_w(0).max_w(170).truncate().child(name))) // AX: may be empty
        .when(!squeeze && panesOf(c) > 1, el => el.child(paneCount(panesOf(c), t, c.active && sheetColor ? mix(sheetColor, sheetInk, 0.45) : t.dim))) // AX
        .when(!squeeze && Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))
        .when(!squeeze && c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(!squeeze && (c.status === "blocked" || c.status === "done"), el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(!squeeze && Boolean(hints.get(c.id)), el => el.child(keyHint(c))) // AX: last, after the pane count
        // AX: the active tab's × shows only while the pointer is on the tab; its room stays.
        .when(c.active, el => el.on_hover((hovered, cx) => { this.hoverTab = hovered ? c.id : null; cx.notify(); }))
        .when(c.active && !squeeze && this.hoverTab !== c.id, el => el.child(div().size(12).flex_none()))
        .when(c.active && !squeeze && this.hoverTab === c.id, el => el.child(div().id(`close-${c.id}`).flex_none().text_color(closeInk ?? t.dim).hover(s => s.text_color(ink))
          .accessibility_label("Close tab").tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
      return h_flex().id(`tab-slot-${c.id}`).relative().h(TAB_HEIGHT).items_start().flex_none()
        .when(c.active && !compact, el => el.px(9))
        .when(!c.active, el => el.px(2)) // AX: keep neighbouring outlines apart
        // A rename or status dot on this or an earlier tab can push the active one out.
        .on_size_change((size, cx) => {
          this.widths.set(c.id, size.width / settings().zoom);
          if (i <= active) { this.scroll.scroll_to_item(active); cx.notify(); }
          this.measure(cx);
        })
        .child(tab)
        .when(c.active && !compact, el => el.child(foot("left").left(0)))
        .when(c.active && !compact, el => el.child(foot("right").right(0)));
    };
    this.shown = shown;
    const ids = new Set(shown.map(tab => tab.id));
    for (const id of this.widths.keys()) if (!ids.has(id)) this.widths.delete(id);
    if (!shown.length) {
      this.measuring?.cancel();
      this.measuring = null;
      this.edges = { left: [], right: [] };
    }
    const shape = `${[...ids]}|${selected}|${this.rowWidth}`;
    if (shape !== this.shape) { this.shape = shape; this.measure(cx); }
    const hiddenLeft = this.edges.left.filter(id => ids.has(id)), hiddenRight = this.edges.right.filter(id => ids.has(id));
    // How many tabs are off that side; a click lists them.
    const more = (side, hidden) => div().h(TAB_HEIGHT).self_end().flex_none().flex().items_center().when(side === "left", el => el.mr(4)).when(side === "right", el => el.ml(4).mr(6))
      .child(h_flex().id(`more-${side}`).h(22).px(7).items_center().rounded(11).text_size(11.5).font_medium()
        .bg(t.raised).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
        .accessibility_label(`${hidden.length} more tabs`).tooltip(`${hidden.length} more`)
        .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "ax-tabs", kind: "popup", width: 220, // AX: ax-tabs
          height: Math.min(310, hidden.length * 31 + 10), props: { hidden } }))
        .child(side === "left" ? `‹ ${hidden.length}` : `${hidden.length} ›`));
    const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
    const fade = side => div().absolute().top(0).h_full().w(36).when(side === "left", el => el.left(0)).when(side === "right", el => el.right(0))
      .child(globalThis.window.paint_path(rect, Background.linear_gradient(side === "left" ? 270 : 90, `${t.chrome}00`, t.chrome)).absolute().top(0).left(0).size_full());
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      // AX: a button, not a tab: no fill when open, a short pink line instead,
      // inset from the rounded corners and level with the active tab's edge.
      return h_flex().id(`panel-${id}`).relative().h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
        .text_size(12.5).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label))
        .when(on, el => el.child(div().absolute().top(-(TAB_HEIGHT - 28) / 2).left(9).right(9).h(2).rounded(1).bg(signal(t).pink)));
    };
    const windowIcon = name => svg(`mods/tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const captionSize = compact ? 20 : windows ? 28 : 22;
    return h_flex().id("sheet-tab-row").relative().size_full().min_w(0).pl(left).pr(right)
      .on_size_change(({ width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move(e => { if (e.pressed_button !== "left") this.pressed = null; })
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel((e, cx) => { this.wheel(e); this.measure(cx); })
      .when(Boolean(sidebar?.hidden), el => el.child(h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center()
        .child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(6)
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
          .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
          .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15)))))
      .when(Boolean(space), el => el.child(breadcrumb(t, space, compact))) // AX
      .when(hiddenLeft.length > 0, el => el.child(more("left", hiddenLeft)))
      .child(div().relative().flex_initial().min_w(0).h_full()
        .child(h_flex().id("tab-scroll").h_full().items_end().overflow_x_scroll().track_scroll(this.scroll)
          .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } this.measure(cx); })
          .children(shown.map(item)))
        .when(hiddenLeft.length > 0, el => el.child(fade("left")))
        .when(hiddenRight.length > 0, el => el.child(fade("right"))))
      .when(hiddenRight.length > 0, el => el.child(more("right", hiddenRight)))
      .child(div().h(TAB_HEIGHT).self_end().flex_none().flex().items_center()
        .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(15), "New tab", () => openOverlay({ mod: "ax-new-menu", kind: "popup", width: 250, height: 512 }))))
      .child(div().flex_1())
      .child(h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center()
        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
        .when(panelIcons, el => el.child(panelButton("jj", "Jujutsu", "mods/ax-jj/jj.svg")))
        .when(w?.buttons, el => el.child(h_flex().ml(compact ? 0 : 16).gap(compact ? 4 : 8).flex_none()
          .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), !windows, captionSize))
          .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), !windows, captionSize))
          .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close"), !windows, captionSize)))));
  }
}
