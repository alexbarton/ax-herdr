import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, ScrollHandle, VirtualListScrollHandle } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, settings, window, run, nextCommand, knownAgents, checking, openOverlay, closeOverlay, shared, setShared, props, layoutOptions, home } from "herdr";

// The Jujutsu status of the focused pane's repository: the working-copy
// change, its changed files with a diff preview, and the log graph, where a
// click shows that revision the same way.
//
// Only a "full" refresh lets jj snapshot the working copy (as any jj command
// in a terminal would). Everything else runs with --ignore-working-copy, so
// the writes a snapshot makes under .jj/.git only trigger a read-only
// refresh, never another snapshot.

const BASE = ["--color", "never", "--no-pager", "--config", "ui.log-word-wrap=false"];
const LIGHT = ["--ignore-working-copy"];

const FILES_T = String.raw`description ++ "\0" ++ diff.stat().files().map(|f| f.status_char() ++ "\t" ++ f.lines_added() ++ "\t" ++ f.lines_removed() ++ "\t" ++ f.path() ++ "\t" ++ f.display_diff_path()).join("\n")`;
const DETAIL_T = String.raw`author.name() ++ "\t" ++ author.email() ++ "\t" ++ author.timestamp().local().format("%Y-%m-%d %H:%M") ++ "\0" ++ ` + FILES_T;
// Flags: empty, conflict, working copy, immutable, divergent, WIP (a subject
// starting with "WIP": never to be pushed; jj's git.private-commits enforces
// it), multi-line description. Workspaces: those whose working copy this
// is, the current one included, \x1f-separated.
const REV_T = String.raw`"\t" ++ change_id.shortest(8) ++ "\t" ++ change_id.shortest() ++ "\t" ++ commit_id.shortest(8) ++ "\t" ++ if(empty, "1", "0") ++ if(conflict, "1", "0") ++ if(current_working_copy, "1", "0") ++ if(immutable, "1", "0") ++ if(divergent, "1", "0") ++ if(description.first_line().starts_with("WIP"), "1", "0") ++ if(description.trim_end().contains("\n"), "1", "0") ++ "\t" ++ bookmarks.join(" ") ++ "\t" ++ committer.timestamp().ago() ++ "\t" ++ working_copies.map(|w| w.name()).join("\x1f") ++ "\t" ++ description.first_line() ++ "\n"`;

// Quick picks for the Log tab's revset; "" is jj's own default.
const REVSETS = [["Default", ""], ["Ancestors", "::@"], ["All", "all()"]];

// The latest operation, for Undo: `<id>\t<description>`.
const OP_T = String.raw`id.short(12) ++ "\t" ++ description ++ "\n"`;
const SNAPSHOT = "snapshot working copy";
// Operation descriptions name full commit and operation IDs: shorten them.
const shortIds = (text) => text.replace(/\b([0-9a-f]{12})[0-9a-f]{28,}\b/g, "$1");
const parseOp = (text) => { const [id, ...d] = text.trim().split("\t"); return id ? { id, description: shortIds(d.join("\t").replace(/\s+/g, " ").trim()) } : null; };

const CONTROL = 28; // The height of every button and field at the panel's bottom.
const NOTE_TIME = 10000; // How long a note or info stays, in ms.
const LOG_LIMIT = 40, FILE_LIMIT = 1000, DIFF_LIMIT = 1500;

// Tasks for an agent started on a revision, in a new tab at the repo root.
// A third element limits a task to the revisions it's true for.
const TASKS = [
  ["Review", (c) => `Review the Jujutsu change ${c} in this repository: read it with \`jj show ${c}\` and look for bugs, unclear code and missing tests. Report what you find; don't change any files.`],
  ["Commit message", (c) => `Suggest a commit message for the Jujutsu change ${c}: read it with \`jj show ${c}\` and follow this repository's conventions and its recent history. Show me the message; once I agree, set it with \`jj describe -r ${c}\`.`],
  ["Explain", (c) => `Explain what the Jujutsu change ${c} does and why, from \`jj show ${c}\` and the code around it. Don't change any files.`],
  ["Solve conflicts", (c) => `Resolve the conflicts in the Jujutsu change ${c}. List them with \`jj resolve --list -r ${c}\` and read the change and its parents to understand both sides. Start a new change on top with \`jj new ${c}\`, edit the conflicted files there until \`jj st\` shows no conflicts, then explain how you resolved each one. Once I agree, fold the resolution into ${c} with \`jj squash\`. Don't push.`, (rev) => rev.conflict],
];

// Keys while the panel has the keyboard, shown with "?".
const KEYS = [["1 2", "Status, Log"], ["j k ↑ ↓", "move"], ["⏎", "open revision, or the file's diff large"], ["⇧J ⇧K space", "scroll diff"],
  ["d", "set a one-line description"], ["⇧D", "describe… (the whole description)"], ["n", "new change on it"], ["u ⇧U", "undo, redo"], ["b", "move a bookmark here"], ["y ⇧Y", "copy change ID, commit ID"], ["p", "push"], ["a", "ask an agent"], ["/", "revset"],
  ["r", "refresh"], ["⎋", "back, then terminal"]];

function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
// A local path with the home folder as "~"; another machine's as it is.
function tilde(path, on) {
  const h = on ? null : home();
  return h && (path === h || path.startsWith(h + "/")) ? "~" + path.slice(h.length) : path;
}

// The graph's box-drawing characters as the segments they draw from a cell's
// center: up, down, left, right. Anything else but spaces and "~" is a node.
const LINES = { "│": "ud", "├": "udr", "┤": "udl", "─": "lr", "╯": "ul", "┘": "ul", "╰": "ur", "└": "ur",
  "╮": "dl", "┐": "dl", "╭": "dr", "┌": "dr", "┬": "dlr", "┴": "ulr", "┼": "udlr" };
// Curved corners: their vertical and horizontal direction.
const CURVES = { "╯": "ul", "╰": "ur", "╮": "dl", "╭": "dr" };
const isNode = (ch) => Boolean(ch) && ch !== " " && ch !== "~" && !(ch in LINES);
const reaches = (ch, dir) => isNode(ch) || Boolean(LINES[ch]?.includes(dir));

// A log line: the graph, then the template's tab-separated fields (if any).
// A line without fields is graph only, maybe followed by a note like
// "(elided revisions)".
function parseLog(line) {
  const i = line.indexOf("\t");
  if (i < 0) {
    const chars = Array.from(line), end = chars.findIndex(ch => ch !== " " && ch !== "~" && !(ch in LINES));
    const cells = end < 0 ? chars : chars.slice(0, end);
    return { graph: line, cells: Array.from(cells.join("").trimEnd()), note: end < 0 ? "" : chars.slice(end).join("").trim() };
  }
  const [change, prefix, commit, flags, bookmarks, ago, workspaces, ...desc] = line.slice(i + 1).split("\t");
  return {
    graph: line.slice(0, i), cells: Array.from(line.slice(0, i).trimEnd()), change, prefix, commit, bookmarks, ago, description: desc.join("\t"),
    // jj quotes names like "Nummer 3". At @, "default" goes without saying.
    workspaces: workspaces ? workspaces.split("\x1f").map(w => w.replace(/^"(.*)"$/, "$1")).filter(w => !(flags[2] === "1" && w === "default")) : [],
    // Undescribed: has changes but no description yet (an empty revision
    // without one needs none and shows only as empty).
    undescribed: !desc.join("\t") && flags[0] !== "1",
    empty: flags[0] === "1", conflict: flags[1] === "1", current: flags[2] === "1", immutable: flags[3] === "1", divergent: flags[4] === "1", wip: flags[5] === "1", multiline: flags[6] === "1",
  };
}

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));
// Code (diffs) looks like the terminals: their font, size and weight, and
// their row height. A mod can't read a font's metrics, so TERMINAL_LINE is the
// terminal font's own line height in em (MonaspiceXe Nerd Font: 1.2; most
// monospace fonts are 1.2 to 1.35), times the person's terminal_line_height.
// A character's width is measured instead (see changesetView()).
const TERMINAL_LINE = 1.2;
const rowHeight = size => Math.round(size * TERMINAL_LINE * (Number(settings().terminal_line_height) || 1));
// The terminals' font, for IDs, diffs and the graph.
const mono = () => settings().font_family ?? "JetBrains Mono";
const code = (el, size) => el.font_family(mono()).font_weight(Number(settings().font_weight) || 500)
  .text_size(size).line_height(`${rowHeight(size)}px`);

function diffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

// A revision's ID for jj: its change ID, which follows rewrites, or its
// commit ID if divergent (the change ID then names several commits).
const revId = (rev) => rev.divergent ? rev.commit : rev.change;

// A revision's flags as pills, in this order: [flag, label, theme color].
const FLAGS = [["current", "working copy", "accent"], ["immutable", "immutable", "dim"], ["conflict", "conflict", "ansi1"],
  ["divergent", "divergent", "blocked"], ["wip", "WIP", "blocked"], ["undescribed", "no description", "ansi3"], ["empty", "empty", "dim"]];

// A log graph cell's width (the graph's own grid, drawn with lines, not the
// font's advance), and the gap between the items of a row that shows IDs:
// the copy icons are placed from them.
const cellWidth = (size) => Math.round(size * 0.62);
const ROW_GAP = 6;

// A fileset naming exactly one path, relative to the repo root (our cwd).
// Height of a row in a changeset's file list.
const FILE_ROW = 20;
const VIEWER_FILES = 8;

const fileset = (path) => `file:"${path.replace(/[\\"]/g, (c) => "\\" + c)}"`;

// A revision's changed files and the diff of the one shown: the working copy
// on the Status tab, a clicked revision on the Log tab.
const changeset = (revset) => ({ revset, files: [], limited: false, open: null, closed: false, rows: [], longest: 0, gutterChars: 4 });

// `<description>\0<files>`, as FILES_T prints it.
function parseFiles(text) {
  const nul = text.indexOf("\0");
  const entries = text.slice(nul + 1).split("\n").filter(Boolean);
  return {
    description: text.slice(0, nul).replace(/\n+$/, ""),
    limited: entries.length > FILE_LIMIT,
    files: entries.slice(0, FILE_LIMIT).map((entry) => {
      const [s, add, del, path, ...display] = entry.split("\t");
      return { status: s, add: Number(add) || 0, del: Number(del) || 0, path, display: display.join("\t") || path };
    }),
  };
}

function setLines(set, lines) {
  set.rows = diffRows(lines);
  set.longest = Math.max(0, ...set.rows.map(r => r.text.length));
  set.gutterChars = Math.max(4, String(Math.max(0, ...set.rows.map(r => r.number ?? 0))).length);
}

export default class Jj extends View {
  init(p, cx) {
    // Opened as the large diff dialog (see openViewer()): only that.
    const diff = (p ?? props())?.diff;
    if (diff) { this.initViewer(diff, cx); return; }
    this.view = localStorage.getItem("view") === "log" ? "log" : "status";
    this.wcSet = changeset("@"); this.detail = null; this.log = []; this.parents = [];
    this.input = InputState.new({ placeholder: "Description" });
    this.message = "";
    this.input.on("change", (_e, cx) => {
      const had = Boolean(this.message.trim());
      this.message = this.input.value();
      if (had !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.describe(cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.handle = cx.focus_handle();
    this.described = shared("ax-jj.described") ?? 0;
    // The Log tab's revset, remembered per repository root.
    try { this.revsets = JSON.parse(localStorage.getItem("revsets") ?? "{}") ?? {}; } catch { this.revsets = {}; }
    this.revsetInput = InputState.new({ placeholder: "Revset, e.g. ::@ or all()" });
    this.revsetInput.on("submit", (_e, cx) => this.setRevset(this.revsetInput.value().trim(), cx));
    this.revsetInput.on("focus", (_e, cx) => { this.revsetTyping = true; cx.notify(); });
    this.revsetInput.on("blur", (_e, cx) => { this.revsetTyping = false; cx.notify(); });
    this.limit = LOG_LIMIT;
    // For the copy icons: IDs' widths by spot, and the hover keys of what's
    // under the pointer (see hoverOn()).
    this.idWidth = {}; this.hovering = new Set();
    this.cursor = null; // The log row selected by keyboard (index into this.log).
    this.modal = null;  // { kind: "push" | "agent", ... }
    this.help = false;
    this.logScroll = ScrollHandle.new();
    this.fileScroll = { "jj-wc": ScrollHandle.new(), "jj-rev": ScrollHandle.new() };
    this.diffScroll = { "jj-wc": VirtualListScrollHandle.new(), "jj-rev": VirtualListScrollHandle.new() };
    this.refresh(cx, true);
    if (checking()) return;
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.handle.focus();
        else if (c === "leave") this.leave(cx);
        cx.notify();
      }
    });
  }

  // Gives the keyboard back to the tab's focused pane.
  leave(cx) {
    this.modal = null; this.help = false;
    const pane = focused()?.pane;
    if (pane) run("pane.focus", { pane }); else run("pane.go", { direction: "left" });
    cx.notify();
  }

  // The viewer tells the panel it's gone, as the describe dialog does, so
  // the panel takes the keyboard back.
  async close() {
    this.closed = true; this.context?.watch?.cancel();
    if (this.viewer) setShared("ax-jj.editorClosed", Date.now());
  }

  // The viewer's context never changes: it has no key to follow.
  current(context) { return this.context === context && (Boolean(this.viewer) || key() === context.key); }

  // Polls: local repos are watched, so polling is only a fallback there.
  tick(cx) {
    this.expireMessages(cx);
    // Losing the keyboard doesn't re-render: the footer's hint would keep
    // the panel's keys until the next refresh. Check once a second.
    if (this.handle.is_focused() !== this.shownKeyboard) cx.notify();
    const context = this.context, active = window()?.active !== false;
    const back = active && this.windowActive === false;
    this.windowActive = active;
    if (!context || !active) return;
    const now = Date.now(), local = !context.on;
    // Not (yet) a jj repository, or jj failed: look again now and then, so
    // a `jj git init` there shows up by itself.
    if (!context.root) { if (now - context.fullAt > 15000) this.refresh(cx, true); return; }
    if (back || context.dirty === "full" || now - context.fullAt > (local ? 60000 : 15000)) this.refresh(cx, true);
    else if (context.dirty === "light" || now - context.lightAt > (local ? 15000 : 5000)) this.refresh(cx, false);
  }

  // Notes and infos are for the moment: they go after NOTE_TIME, or with
  // the person's next action (clearMessages).
  expireMessages(cx) {
    const shown = this.note ?? this.info ?? null;
    if (shown !== this.messageShown) { this.messageShown = shown; this.messageAt = Date.now(); return; }
    if (shown && Date.now() - this.messageAt > NOTE_TIME) { this.note = this.info = this.messageShown = null; cx.notify(); }
  }

  clearMessages() { this.note = null; this.info = null; }

  watch(context, cx) {
    if (context.on || context.watch) return;
    const root = context.root;
    cx.spawn(async (cx) => {
      try {
        // Cancelling resolves the watch with no paths: closing or a new
        // context ends the loop, or it would watch again at once, forever.
        while (!this.closed && this.context === context) {
          context.watch = watchFolder(root);
          const paths = await context.watch;
          if (this.context !== context) continue;
          // No paths: cancelled (the loop's condition then ends it), or the
          // watch was given up. Wait before the next one, so it can't spin.
          if (!paths.length) { await cx.sleep(1000); continue; }
          const inside = (p, dir) => p === `${root}/${dir}` || p.startsWith(`${root}/${dir}/`);
          const worktree = paths.some(p => !inside(p, ".jj") && !inside(p, ".git"));
          if (worktree) context.dirty = "full";
          else if (!context.dirty) context.dirty = "light";
          await cx.sleep(300); // Coalesce a burst of writes.
          this.tick(cx);
        }
      } catch { context.watch = null; }
    });
  }

  refresh(cx, full) {
    const { cwd, on } = location(), next = key();
    if (next !== this.context?.key) {
      this.context?.watch?.cancel();
      this.context = { key: next, on, fullAt: 0, lightAt: 0 };
      this.root = null; this.wcSet = changeset("@"); this.detail = null; this.log = []; this.parents = []; this.wc = null;
      this.error = null; this.note = null; this.prefill = null; this.logError = null; this.limit = LOG_LIMIT; this.more = false; this.lastOp = null;
      this.cursor = null; this.modal = null; this.remotes = []; this.remote = null; this.info = null;
      this.folder = cwd; this.gitRoot = null; this.initAt = null;
      this.loading = false; full = true;
    }
    const context = this.context;
    if (!cwd) return;
    // One at a time: a request meanwhile waits as dirty, for tick() to run it.
    if (this.loading || this.busy) { if (context.dirty !== "full") context.dirty = full ? "full" : "light"; return; }
    this.loading = true;
    context.dirty = null;
    context.lightAt = Date.now();
    if (full) context.fullAt = context.lightAt;
    cx.spawn(async (cx) => {
      try {
        let root = context.root;
        if (!root) {
          const r = await exec("jj", [...BASE, ...LIGHT, "root"], { cwd, on });
          if (!this.current(context)) return;
          if (r.code !== 0) {
            const none = /no jj repo/i.test(r.stderr);
            // Offer a colocated jj repo: at the Git repo's root, else in the
            // folder itself.
            const git = none ? await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null) : null;
            if (!this.current(context)) return;
            this.gitRoot = git?.code === 0 ? git.stdout.trim() || null : null;
            this.initAt = none ? this.gitRoot ?? cwd : null;
            this.error = none ? "Not a jj repository" : r.stderr.trim() || "jj failed";
            return;
          }
          root = context.root = r.stdout.trim();
          this.revsetInput.set_value(this.revsets[root] ?? "");
          this.watch(context, cx);
          await this.loadRemotes(root, on, context);
        }
        const jj = (args, snapshot = false) => exec("jj", [...BASE, ...(snapshot ? [] : LIGHT), ...args], { cwd: root, on });
        // The first command may snapshot; the log then reads the same state.
        const status = await jj(["log", "--no-graph", "-r", "@", "-T", FILES_T], full);
        if (!this.current(context)) return;
        if (status.code !== 0) throw new Error(status.stderr.trim());
        // A bad revset is the person's typo, not a broken repo: it only empties the log.
        const revset = this.revsets[root] ?? "", limit = this.limit;
        const log = await jj(["log", "--limit", String(limit), "-T", REV_T, ...(revset ? ["-r", revset] : [])]);
        if (!this.current(context)) return;
        if (log.code !== 0 && !revset) throw new Error(log.stderr.trim());
        this.logError = log.code !== 0 ? log.stderr.trim().replace(/^Error: /, "") : null;
        // @ itself too: the log's revset or limit may leave it out.
        const revs = await jj(["log", "--no-graph", "-r", "@ | @-", "-T", REV_T]);
        if (!this.current(context)) return;
        if (revs.code !== 0) throw new Error(revs.stderr.trim());
        const op = await jj(["op", "log", "--no-graph", "--limit", "1", "-T", OP_T]);
        if (!this.current(context)) return;
        this.lastOp = op.code === 0 ? parseOp(op.stdout) : null;

        const { description, files, limited } = parseFiles(status.stdout);
        this.log = this.logError ? [] : log.stdout.replace(/\n$/, "").split("\n").filter(Boolean).map(parseLog);
        this.more = this.log.filter(r => r.change).length >= limit;
        const rows = revs.stdout.split("\n").filter(Boolean).map(parseLog);
        const wc = rows.find(r => r.current) ?? null;
        this.wc = wc && { ...wc, description };
        this.parents = rows.filter(r => !r.current);
        this.pruneSpots();
        this.root = root; this.on = on; this.error = null;
        this.syncField();
        await this.update(this.wcSet, files, limited, context);
        if (this.detail) await this.loadDetail(this.detail, context);
      } catch (e) {
        if (this.current(context)) this.error = /ENOENT|not found|No such file/i.test(String(e)) ? "jj is not installed on this machine" : String(e.message ?? e);
      } finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  // Shows the field's revision's description in it (empty if multi-line),
  // unless the person is editing it for that same revision.
  syncField() {
    const rev = this.selected(), id = rev ? revId(rev) : null;
    const same = id === this.fieldFor;
    if (this.typing || (same && this.prefill !== null && this.message !== this.prefill)) return;
    this.fieldFor = id;
    this.prefill = rev && !rev.multiline ? (rev.description ?? "").split("\n")[0] : "";
    this.message = this.prefill;
    this.input.set_value(this.prefill);
  }

  // New files for a changeset: keeps the shown file if it's still there,
  // else shows the first one (unless the person closed it).
  async update(set, files, limited, context) {
    set.files = files; set.limited = limited;
    if (set.open && !files.some(f => f.path === set.open)) { set.open = null; setLines(set, []); }
    if (!set.open && !set.closed && files.length) set.open = files[0].path;
    if (set.open) await this.load(set, set.open, context);
  }

  async load(set, path, context) {
    const r = await exec("jj", [...BASE, ...LIGHT, "diff", "-r", set.revset, "--git", "--", fileset(path)], { cwd: this.root, on: this.on });
    if (!this.current(context) || set.open !== path) return;
    if (r.code !== 0) { setLines(set, [`Cannot show this diff: ${r.stderr.trim()}`]); return; }
    const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex(l => l.startsWith("@@"));
    const lines = first < 0 ? [/^Binary files/m.test(r.stdout) ? "Binary file changed" : "No text diff"] : all.slice(first);
    setLines(set, lines.slice(0, DIFF_LIMIT).map(l => l.length > 4000 ? l.slice(0, 4000) + "… (line truncated)" : l));
  }

  pick(set, path, cx) {
    this.clearMessages();
    if (this.viewer && set.open === path) return;
    set.open = set.open === path ? null : path; set.closed = !set.open; setLines(set, []);
    const context = this.context;
    if (set.open) cx.spawn(async (cx) => { await this.load(set, path, context).catch(() => {}); cx.notify(); });
    cx.notify();
  }

  // A revision from the log, by change ID so it follows rewrites (a divergent
  // change ID names several commits, so those go by commit ID).
  openDetail(rev, cx) {
    this.clearMessages();
    const detail = { ...changeset(revId(rev)), rev, loading: true };
    this.detail = detail;
    this.syncField();
    const context = this.context;
    cx.spawn(async (cx) => { await this.loadDetail(detail, context); cx.notify(); });
    cx.notify();
  }

  closeDetail(cx) { this.clearMessages(); this.detail = null; this.syncField(); cx.notify(); }

  setRevset(revset, cx) {
    if (!this.root) return;
    if (revset) this.revsets[this.root] = revset; else delete this.revsets[this.root];
    localStorage.setItem("revsets", JSON.stringify(this.revsets));
    this.revsetInput.set_value(revset);
    this.limit = LOG_LIMIT;
    this.reload(cx);
  }

  loadMore(cx) { this.limit += LOG_LIMIT; this.reload(cx); }

  // A read-only refresh now, or as soon as the one running is done.
  reload(cx) {
    if (this.context) this.context.dirty ??= "light";
    this.refresh(cx, false);
    cx.notify();
  }

  async loadDetail(detail, context) {
    try {
      const r = await exec("jj", [...BASE, ...LIGHT, "log", "--no-graph", "-r", detail.revset, "-T", DETAIL_T], { cwd: this.root, on: this.on });
      if (!this.current(context) || this.detail !== detail) return;
      if (r.code !== 0) { detail.error = /doesn't exist|not found|Revision .* doesn't/i.test(r.stderr) ? "This revision no longer exists" : r.stderr.trim(); return; }
      const nul = r.stdout.indexOf("\0");
      const [author, email, date] = r.stdout.slice(0, nul).split("\t");
      const { description, files, limited } = parseFiles(r.stdout.slice(nul + 1));
      // The log row may be stale (a rewrite): take the newest one for this change.
      detail.rev = this.log.find(x => x.change && (detail.rev.divergent ? x.commit === detail.rev.commit : x.change === detail.rev.change)) ?? detail.rev;
      Object.assign(detail, { author, email, date, description, error: null });
      await this.update(detail, files, limited, context);
    } catch (e) {
      if (this.detail === detail) detail.error = String(e.message ?? e);
    } finally { detail.loading = false; }
  }

  // describe: `jj describe -m <message>`; new: `jj new`.
  act(cx, args, done) {
    if (!this.root || this.busy || this.context?.key !== key()) return;
    const root = this.root, on = this.on, context = this.context;
    this.busy = true; this.note = null; this.info = null;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("jj", [...BASE, ...args], { cwd: root, on, timeout: 120000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        if (this.current(context)) done?.();
      } catch (e) { if (this.current(context)) this.note = `jj ${args[0]} failed: ${e.message ?? e}`; }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  // `jj undo` snapshots first and then undoes the latest operation: if files
  // changed since the last jj command, that is the snapshot of them, and
  // undoing it deletes those changes from disk. So snapshot, look at the
  // latest operation, and only undo what the panel showed.
  undo(cx) {
    if (!this.root || this.busy || this.context?.key !== key()) return;
    const root = this.root, on = this.on, context = this.context, shown = this.lastOp;
    this.busy = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        const jj = (args) => exec("jj", [...BASE, ...args], { cwd: root, on });
        const snap = await jj(["log", "--no-graph", "-r", "@", "-T", '""']);
        if (snap.code !== 0) throw new Error(snap.stderr.trim());
        const op = await jj([...LIGHT, "op", "log", "--no-graph", "--limit", "1", "-T", OP_T]);
        if (op.code !== 0) throw new Error(op.stderr.trim());
        const latest = parseOp(op.stdout);
        if (!this.current(context)) return;
        if (latest?.description === SNAPSHOT) { this.note = "Not undone: files changed since the last jj command, and undoing now would discard those changes."; return; }
        if (latest?.id !== shown?.id) { this.note = `Not undone: the last operation is now “${latest?.description}”. Check it and try again.`; return; }
        const r = await jj(["undo"]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
      } catch (e) { if (this.current(context)) this.note = `jj undo failed: ${e.message ?? e}`; }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  // The repo's Git remotes, and the one `jj git push` would use: jj's
  // git.push setting, else "origin", else the only one.
  async loadRemotes(root, on, context) {
    const jj = (args) => exec("jj", [...BASE, ...LIGHT, ...args], { cwd: root, on }).catch(() => null);
    const list = await jj(["git", "remote", "list"]);
    const conf = await jj(["config", "get", "git.push"]);
    if (!this.current(context)) return;
    this.remotes = list?.code === 0 ? list.stdout.split("\n").map(l => l.split(/\s+/)[0]).filter(Boolean) : [];
    const preferred = conf?.code === 0 ? conf.stdout.trim() : "origin";
    this.remote = this.remotes.includes(preferred) ? preferred : this.remotes[0] ?? null;
  }

  // Push: a dry run first, shown for confirmation, with jj's own warnings
  // (jj refuses private commits, see git.private-commits).
  openPush(cx) {
    this.clearMessages();
    if (!this.root || this.busy) return;
    if (!this.remotes.length) { this.note = "This repository has no Git remote to push to."; cx.notify(); return; }
    this.modal = { kind: "push", remote: this.remote };
    this.dryRun(cx);
  }

  cycleRemote(dir, cx) {
    const m = this.modal, list = this.remotes;
    if (m?.kind !== "push" || list.length < 2) return;
    m.remote = list[(list.indexOf(m.remote) + dir + list.length) % list.length];
    this.dryRun(cx);
  }

  dryRun(cx) {
    const m = this.modal, root = this.root, on = this.on, context = this.context;
    Object.assign(m, { loading: true, ok: false, lines: [] });
    cx.spawn(async (cx) => {
      try {
        const r = await exec("jj", [...BASE, "git", "push", "--remote", m.remote, "--dry-run"], { cwd: root, on, timeout: 60000 });
        if (this.modal !== m || !this.current(context)) return;
        const text = [r.stderr, r.stdout].join("\n");
        m.lines = text.split("\n").filter(l => l.trim() && !/^Dry-run requested/.test(l));
        m.ok = r.code === 0 && /Changes to push/.test(text);
      } catch (e) {
        if (this.modal === m) m.lines = [`Error: ${e.message ?? e}`];
      } finally {
        if (this.modal === m) m.loading = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  push(cx) {
    const m = this.modal;
    if (m?.kind !== "push" || !m.ok || m.loading) return;
    this.modal = null; this.remote = m.remote;
    this.act(cx, ["git", "push", "--remote", m.remote], () => { this.info = `Pushed to ${m.remote}.`; });
  }

  // An agent started on a revision: the person's Claude, else the first
  // installed agent, in a new tab at the repo root with one of TASKS.
  openAgent(rev, cx) {
    this.clearMessages();
    if (!this.root || !rev?.change) return;
    const tasks = TASKS.filter(([, , when]) => !when || when(rev));
    const m = { kind: "agent", rev, tasks, index: 0, agent: null, error: null };
    this.modal = m;
    cx.spawn(async (cx) => {
      try {
        const installed = (await knownAgents({ on: this.on })).filter(a => a.installed);
        m.agent = installed.find(a => a.key === "claude") ?? installed[0] ?? null;
        if (!m.agent) m.error = "No agent is installed on this machine.";
      } catch (e) { m.error = `Could not check installed agents: ${e.message ?? e}`; }
      cx.notify();
    });
    cx.notify();
  }

  // Moves an existing local bookmark to a revision (`jj bookmark set`),
  // e.g. main forward before a push. The bookmark nearest below the
  // revision is preselected; jj refuses to move one backwards or sideways.
  openBookmark(rev, cx) {
    this.clearMessages();
    if (!this.root || !rev?.change || this.busy) return;
    const m = { kind: "bookmark", rev, id: revId(rev), list: [], index: 0, loading: true, error: null };
    const root = this.root, on = this.on, context = this.context;
    this.modal = m;
    cx.spawn(async (cx) => {
      try {
        const jj = (args) => exec("jj", [...BASE, ...LIGHT, ...args], { cwd: root, on });
        const list = await jj(["bookmark", "list", "-T", String.raw`if(!remote && normal_target, name ++ "\t" ++ normal_target.change_id().shortest(8) ++ "\n")`]);
        if (list.code !== 0) throw new Error(list.stderr.trim());
        const near = await jj(["log", "--no-graph", "-r", `heads(::(${m.id}) & bookmarks())`, "-T", String.raw`local_bookmarks.map(|b| b.name()).join("\n") ++ "\n"`]);
        if (this.modal !== m || !this.current(context)) return;
        m.list = list.stdout.split("\n").filter(Boolean).map(l => { const [name, at] = l.split("\t"); return { name, at }; });
        const nearest = near.code === 0 ? near.stdout.split("\n").filter(Boolean) : [];
        m.index = Math.max(0, m.list.findIndex(b => nearest.includes(b.name)));
        if (!m.list.length) m.error = "This repository has no bookmarks.";
      } catch (e) {
        if (this.modal === m) m.error = String(e.message ?? e);
      } finally {
        if (this.modal === m) m.loading = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  moveBookmark(i, cx) {
    const m = this.modal, b = m?.list?.[i];
    if (m?.kind !== "bookmark" || !b) return;
    this.modal = null;
    this.act(cx, ["bookmark", "set", b.name, "-r", m.id], () => { this.info = `Moved ${b.name} to ${m.rev.change}.`; });
  }

  startAgent(i, cx) {
    const m = this.modal;
    if (m?.kind !== "agent" || !m.agent || !m.tasks[i]) return;
    const [label, task] = m.tasks[i], id = revId(m.rev);
    this.modal = null;
    run("tab.new", { name: `${label} ${id}`, space: spaces().find(s => s.active)?.id, folder: this.root, argv: m.agent.run, task: task(id) });
    cx.notify();
  }

  // The revision an action means: the one open, the log's selected one, or @.
  selected() {
    if (this.view !== "log") return this.wc;
    return this.detail?.rev ?? this.log[this.cursorIndex()] ?? this.wc;
  }


  // The keyboard's log row, kept by change (commit, if divergent) across reloads.
  cursorIndex() {
    if (!this.cursor) return -1;
    return this.log.findIndex(r => r.change && revId(r) === this.cursor);
  }

  // Status or Log, by tab or key. The Log again goes back from a revision
  // to the list.
  showView(view, cx) {
    this.clearMessages();
    if (view === "log" && this.view === "log") this.detail = null;
    this.view = view; localStorage.setItem("view", view); this.syncField(); cx.notify();
  }

  // j/k: through the log's revisions, or through a changeset's files.
  move(dir, detail, cx) {
    if (this.view === "log" && !detail) {
      // The log's revision rows; the first key selects @ (else the top one).
      const rows = this.log.flatMap((r, i) => r.change ? [i] : []);
      if (!rows.length) return;
      const now = this.cursorIndex(), at = rows.indexOf(now >= 0 ? now : this.log.findIndex(r => r.current));
      const i = rows[at < 0 ? 0 : clamp(at + (now >= 0 ? dir : 0), 0, rows.length - 1)];
      this.cursor = revId(this.log[i]);
      this.logScroll.scroll_to_item(i);
      this.syncField();
      cx.notify();
      return;
    }
    this.moveFile(...this.shownSet(detail), dir, cx);
  }

  // The changeset shown and its element id: a revision's, else @'s.
  shownSet(detail) { return detail ? [detail, "jj-rev"] : [this.wcSet, "jj-wc"]; }

  moveFile(set, id, dir, cx) {
    if (!set.files.length) return;
    const now = set.files.findIndex(f => f.path === set.open);
    const i = now < 0 ? 0 : clamp(now + dir, 0, set.files.length - 1);
    if (set.files[i].path !== set.open) this.pick(set, set.files[i].path, cx);
    this.fileScroll[id].scroll_to_item(i);
  }

  // Scrolls a diff by rows and pages; a page is what the diff shows, less two rows.
  // scroll_to_item() only brings a row on screen, scrolling as little as it
  // can: going down, ask for the new bottom row; going up, for the new top.
  scrollDiff([set, id], rows, pages = 0) {
    const h = this.diffScroll[id];
    const height = rowHeight(settings().font_size), shown = Math.max(1, Math.floor(h.viewport_size().height / height));
    const top = Math.round(h.offset().y / height);
    const next = clamp(top + rows + pages * (shown - 2), 0, Math.max(0, set.rows.length - shown));
    if (next > top) h.scroll_to_item(Math.min(set.rows.length - 1, next + shown - 1));
    else if (next < top) h.scroll_to_item(next);
  }

  // Keys while a dialog of the panel is open. Returns whether it used the key.
  modalKey(e, cx) {
    const m = this.modal, k = e.keystroke;
    if (k === "escape") { this.modal = null; return true; }
    if (m.kind === "push") {
      if (k === "enter") { this.push(cx); return true; }
      if (k === "tab" || k === "right" || k === "l") { this.cycleRemote(1, cx); return true; }
      if (k === "shift-tab" || k === "left" || k === "h") { this.cycleRemote(-1, cx); return true; }
      return false;
    }
    const count = m.kind === "bookmark" ? m.list.length : m.tasks.length;
    const choose = (i) => m.kind === "bookmark" ? this.moveBookmark(i, cx) : this.startAgent(i, cx);
    if (k === "j" || k === "down") { m.index = clamp(m.index + 1, 0, count - 1); return true; }
    if (k === "k" || k === "up") { m.index = Math.max(0, m.index - 1); return true; }
    if (k === "enter") { choose(m.index); return true; }
    if (/^[1-9]$/.test(k)) { choose(Number(k) - 1); return true; }
    return false;
  }

  onKey(e, cx, detail) {
    const k = e.keystroke, ch = e.key_char;
    if (this.typing || this.revsetTyping) {
      if (k !== "escape") return;
      this.typing = this.revsetTyping = false; this.handle.focus();
      cx.stop_propagation(); cx.notify(); return;
    }
    if (this.help) { this.help = false; cx.stop_propagation(); cx.notify(); return; }
    if (this.modal) { if (this.modalKey(e, cx)) { cx.stop_propagation(); cx.notify(); } return; }
    const plain = !e.modifiers?.platform && !e.modifiers?.control && !e.modifiers?.alt;
    if (!plain && k !== "escape") return;
    this.clearMessages(); // Any key the panel acts on ends the last message.
    if (ch === "?") this.help = true;
    else if (ch === "/") { this.detail = null; this.showView("log", cx); this.revsetInput.focus(); }
    else switch (k) {
      case "1": this.showView("status", cx); break;
      case "2": this.showView("log", cx); break;
      case "j": case "down": this.move(1, detail, cx); break;
      case "k": case "up": this.move(-1, detail, cx); break;
      // The log's selected revision; else the shown file's diff, large.
      case "enter": {
        if (this.view === "status" || detail) { const [set] = this.shownSet(detail); this.openViewer(set, set.open, cx); break; }
        const r = this.log[this.cursorIndex()];
        if (!r) return;
        this.openDetail(r, cx); break;
      }
      case "shift-j": this.scrollDiff(this.shownSet(detail), 10); break;
      case "shift-k": this.scrollDiff(this.shownSet(detail), -10); break;
      case "space": this.scrollDiff(this.shownSet(detail), 0, 1); break;
      case "shift-space": this.scrollDiff(this.shownSet(detail), 0, -1); break;
      case "escape": case "left": case "h":
        if (detail) this.closeDetail(cx);
        else if (k === "escape") this.leave(cx);
        else return;
        break;
      case "d": if (this.fieldMultiline()) this.openEditor(this.selected(), cx); else this.input.focus(); break;
      case "shift-d": this.openEditor(this.selected(), cx); break;
      case "n": this.newChange(cx); break;
      case "u": this.undo(cx); break;
      case "shift-u": if (!this.lastOp?.description.startsWith("undo")) return; this.act(cx, ["redo"]); break;
      case "b": this.openBookmark(this.selected(), cx); break;
      // A divergent change ID names several commits: copy the commit ID.
      case "y": { const r = this.selected(); this.copyId(r && revId(r), cx); break; }
      case "shift-y": this.copyId(this.selected()?.commit, cx); break;
      case "p": this.openPush(cx); break;
      case "a": this.openAgent(this.selected(), cx); break;
      case "r": this.refresh(cx, true); break;
      default: return;
    }
    cx.stop_propagation(); cx.notify();
  }

  // Opens a changeset's file diff as a large dialog: this mod again, with
  // props.diff, so it shares the diff code (mods can't share modules).
  openViewer(set, path, cx) {
    if (!this.root || !set.files.length) return;
    const open = path ?? set.files[0].path;
    if (set.open !== open) this.pick(set, open, cx);
    const rev = set === this.wcSet ? this.wc : set.rev;
    this.editorClosed = shared("ax-jj.editorClosed") ?? 0;
    this.editorOpen = true;
    openOverlay({ mod: "ax-jj", kind: "dialog", width: 0.92, height: 0.9, props: { diff: {
      root: this.root, on: this.on, revset: set.revset, files: set.files, limited: set.limited, open,
      change: rev?.change ?? null, prefix: rev?.prefix?.length ?? 0 } } });
  }

  initViewer(diff, cx) {
    this.viewer = diff;
    this.root = diff.root; this.on = diff.on ?? null;
    this.context = { viewer: true };
    this.set = { ...changeset(diff.revset), files: diff.files ?? [], limited: Boolean(diff.limited), open: diff.open };
    this.handle = cx.focus_handle();
    this.fileScroll = { "jj-view": ScrollHandle.new() };
    this.diffScroll = { "jj-view": VirtualListScrollHandle.new() };
    const at = this.set.files.findIndex(f => f.path === diff.open);
    if (at > 0) this.fileScroll["jj-view"].scroll_to_item(at);
    cx.spawn(async (cx) => {
      this.handle.focus();
      await this.load(this.set, diff.open, this.context).catch(() => {});
      cx.notify();
    });
  }

  viewerKey(e, cx) {
    const k = e.keystroke, target = [this.set, "jj-view"];
    switch (k) {
      case "escape": case "enter": closeOverlay(props()?.overlay); break;
      case "j": case "down": this.moveFile(this.set, "jj-view", 1, cx); break;
      case "k": case "up": this.moveFile(this.set, "jj-view", -1, cx); break;
      case "shift-j": this.scrollDiff(target, 10); break;
      case "shift-k": this.scrollDiff(target, -10); break;
      case "space": case "pagedown": this.scrollDiff(target, 0, 1); break;
      case "shift-space": case "pageup": this.scrollDiff(target, 0, -1); break;
      default: return;
    }
    cx.stop_propagation(); cx.notify();
  }

  viewerView(t) {
    const v = this.viewer, set = this.set, change = v.change ?? "", prefix = Number(v.prefix) || 0;
    const index = set.files.findIndex(f => f.path === set.open), file = set.files[index];
    return v_flex().id("jj-viewer").size_full().min_h(0).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down((e, cx) => this.viewerKey(e, cx))
      .on_mouse_down("left", () => this.handle.focus())
      .child(h_flex().h(36).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Diff"))
        .when(Boolean(change), el => el.child(h_flex().font_family(mono()).text_size(12)
          .child(div().text_color(t.ansi5).font_semibold().child(change.slice(0, prefix)))
          .child(div().text_color(t.dim).child(change.slice(prefix)))))
        .when(Boolean(file), el => el.child(div().min_w(0).truncate().text_color(t.muted).child(file.display))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(`${index + 1}/${set.files.length}`)))
        .child(div().flex_1())
        .child(div().flex_none().text_size(11).text_color(t.dim).child("j k files · ⇧J ⇧K scroll · space page · ⏎ ⎋ close")))
      .child(this.changesetView(t, set, "jj-view", "No changes"));
  }

  // Opens the description editor (the jj-describe dialog) on a revision: wide
  // enough for 100 columns of the terminal font, so it needn't wrap.
  openEditor(rev, cx) {
    if (!this.root || !rev?.change || this.busy) return;
    this.clearMessages();
    if (rev.immutable) { this.note = "This revision is immutable: its description can't be changed."; cx.notify(); return; }
    // The dialog's width: 100 columns, guessing the font's advance the way
    // jj-describe does before it measures (mods can't share code).
    const cw = (Number(settings().font_size) || 13) * 0.62;
    this.editorClosed = shared("ax-jj.editorClosed") ?? 0;
    this.editorOpen = true;
    openOverlay({ mod: "ax-jj-describe", kind: "dialog", width: Math.ceil(100 * cw + 60), height: 440,
      props: { root: this.root, on: this.on, id: revId(rev), change: rev.change, prefix: rev.prefix?.length ?? 0 } });
  }

  describe(cx) {
    if (!this.canDescribe()) return;
    const rev = this.selected();
    this.act(cx, ["describe", "-r", revId(rev), "-m", this.message.trim()], () => { this.prefill = null; });
  }

  // `jj new <rev>`: a new change on top of the field's revision (@: plain jj new).
  newChange(cx) {
    const rev = this.selected();
    if (rev) this.act(cx, ["new", revId(rev)]);
  }

  // A multi-line description is edited in the editor only: the one-line
  // field would replace all of it with one line.
  fieldMultiline() { return Boolean(this.selected()?.multiline); }

  canDescribe() {
    const rev = this.selected();
    return Boolean(this.root && !this.busy && rev && !rev.immutable && !rev.multiline && this.message.trim() && this.message.trim() !== (rev.description ?? "").trim());
  }

  // A change id with its unique prefix highlighted, as `jj log` does.
  changeId(t, rev, size) {
    const n = rev.prefix?.length ?? 0;
    return h_flex().flex_none().font_family(mono()).text_size(size)
      .child(div().text_color(t.ansi5).font_semibold().child(rev.change.slice(0, n)))
      .child(div().text_color(t.dim).child(rev.change.slice(n)));
  }

  // Copies an ID (y, ⇧Y, the copy icon) and says so in the footer for a moment.
  copyId(id, cx) {
    if (!id) return;
    cx.write_to_clipboard(id);
    this.copied = id;
    this.copiedTimer?.cancel();
    this.copiedTimer = cx.timer.after(2000, (cx) => { if (this.copied === id) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  // What's under the pointer, for the copy icons: "<spot>#row" (a log row,
  // the revision bar: the change ID's icon shows anywhere on it), else
  // "<spot>#id" (the ID itself) and "<spot>#icon" (the icon: the pointer
  // moving onto it from the ID must keep it). An element that goes away
  // under the pointer never reports leaving: see forgetHovers().
  hoverOn(key) {
    return (hovered, cx) => {
      if (hovered === this.hovering.has(key)) return;
      if (hovered) this.hovering.add(key); else this.hovering.delete(key);
      cx.notify();
    };
  }

  // Drops all hover keys when the view changes (`place`, from render()):
  // what was under the pointer may have gone without reporting it left.
  forgetHovers(place) {
    if (place === this.hoverPlace) return;
    this.hoverPlace = place;
    this.hovering.clear();
  }

  // Forgets the widths and hover keys of log rows no longer in the log
  // (rewritten, abandoned, past the limit), after it reloads.
  pruneSpots() {
    const rows = new Set(this.log.filter(r => r.change).map(r => `log-${r.commit}`));
    const kept = (spot) => !spot.startsWith("log-") || rows.has(spot);
    for (const key of this.hovering) if (!kept(key.slice(0, key.indexOf("#")))) this.hovering.delete(key);
    for (const spot of Object.keys(this.idWidth)) if (!kept(spot)) delete this.idWidth[spot];
  }

  // An ID `el`, measured so its copy icon can sit just after it. With
  // `hover`, the ID itself shows the icon (not its whole row).
  idBox(spot, el, hover = false) {
    return div().id(`jj-idbox-${spot}`).flex_none().when(hover, e => e.on_hover(this.hoverOn(`${spot}#id`)))
      .on_size_change((size, cx) => {
        const width = size.width / (Number(settings().zoom) || 1);
        if (this.idWidth[spot] === width) return;
        this.idWidth[spot] = width;
        cx.notify();
      }).child(el);
  }

  // A copy icon for `text`, laid over what follows its ID while the pointer
  // is there (a check once copied). It takes no room: it is the last child
  // of a relative row, so it is drawn over the pills and text after the ID.
  // `x` is where the ID starts in that row (inside its border). Its hover
  // area starts right at the ID's end, so the pointer can reach it.
  copyIcon(t, spot, text, size, x) {
    const width = this.idWidth[spot];
    if (width === undefined || ![...this.hovering].some(k => k.startsWith(`${spot}#`))) return null;
    const box = size + 8, done = this.copied === text;
    return h_flex().id(`jj-copyhit-${spot}`).absolute().top(0).bottom(0).left(Math.round(x + width)).pl(4).items_center()
      .on_hover(this.hoverOn(`${spot}#icon`))
      .child(div().id(`jj-copy-${spot}`).w(box).h(box).flex().items_center().justify_center().rounded(4)
        .bg(t.raised).border_1().border_color(t.border).shadow_sm()
        .cursor_pointer().text_color(done ? t.done : t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.copyId(text, cx); })
        .child(svg(done ? "mods/ax-jj/check.svg" : "mods/ax-jj/copy.svg").size(size - 1)));
  }

  // A change ID and the commit ID after it, each copied from its own icon
  // (pointer on that ID).
  idPair(t, spot, rev) {
    return [this.idBox(spot, this.changeId(t, rev, 12), true),
      this.idBox(`${spot}-commit`, div().text_size(11).text_color(t.dim).font_family(mono()).child(rev.commit), true)];
  }

  // Their icons; `x` is where the change ID starts in the row. A divergent
  // change ID names several commits, so its icon copies the commit ID.
  idPairIcons(t, spot, rev, x) {
    const change = this.idWidth[spot];
    return [this.copyIcon(t, spot, revId(rev), 11, x),
      change === undefined ? null : this.copyIcon(t, `${spot}-commit`, rev.commit, 11, x + change + ROW_GAP)].filter(Boolean);
  }

  pill(t, text, color) {
    return div().flex_none().px(5).rounded(4).border_1().border_color(color).text_size(10).text_color(color).child(text);
  }

  bookmarks(t, rev) {
    return (rev.bookmarks ? rev.bookmarks.split(" ") : []).map(b => this.pill(t, b, t.ansi2));
  }

  // Workspace names can be long: their pills are cut short.
  workspacePills(t, rev) {
    return (rev.workspaces ?? []).map(w => this.pill(t, `⌂ ${w}`, t.ansi6).max_w(160).truncate());
  }

  // The pills after a revision's IDs: its bookmarks and workspaces, then
  // those of its FLAGS named in `flags` (a log row has room for fewer).
  revPills(t, rev, flags) {
    return [...this.bookmarks(t, rev), ...this.workspacePills(t, rev),
      ...FLAGS.filter(([flag]) => rev[flag] && flags.includes(flag)).map(([, label, color]) => this.pill(t, label, t[color]))];
  }

  // `spot` names the card's place, not its revision: a snapshot rewrites the
  // working copy's commit while the pointer may be on its ID.
  revCard(t, spot, label, rev, description) {
    const desc = description ?? rev.description;
    const labelWidth = 50, indent = labelWidth + ROW_GAP;
    return v_flex().gap(3).px(12).py(7)
      .child(h_flex().relative().gap(ROW_GAP).items_center().min_w(0)
        .child(div().w(labelWidth).flex_none().text_size(11).text_color(t.dim).child(label))
        .children(this.idPair(t, spot, rev))
        .children(this.revPills(t, rev, ["conflict", "divergent", "wip", "undescribed", "empty"]))
        .children(this.idPairIcons(t, spot, rev, indent)))
      .when(Boolean(desc), el => el.child(div().pl(indent).min_w(0).truncate().child(desc.split("\n")[0])));
  }

  // A character's width in the diff: measured, else a first guess.
  charWidth(size) { return this.advance ?? size * 0.6; }

  gutter(set, size) { return Math.ceil(set.gutterChars * this.charWidth(size)) + 2; }

  diffRow(set, { kind, number, text }, t, size) {
    const height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(height).flex_none().gap(10).when(kind === "+", e => e.bg(t.ansi2 + "18")).when(kind === "-", e => e.bg(t.ansi1 + "18"))
      .child(div().w(this.gutter(set, size)).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  // A changeset's files (click one for its diff) above the diff.
  // In the viewer the list shows at most VIEWER_FILES rows, so the diff
  // keeps most of the room.
  changesetView(t, set, id, empty) {
    const size = settings().font_size;
    const rows = this.viewer ? Math.min(set.files.length, VIEWER_FILES) : set.files.length;
    return v_flex().flex_1().min_h(0)
      .child(div().flex_1().min_h(44).max_h(rows * FILE_ROW + 9).relative().border_b(1).border_color(t.border)
        .child(v_flex().id(`${id}-files`).absolute().inset_0().overflow_y_scroll().track_scroll(this.fileScroll[id]).px(6).py(4).children(set.files.map(f => {
          const parts = f.display.split("/"), name = parts.pop();
          const color = f.status === "A" ? t.ansi2 : f.status === "D" ? t.ansi1 : f.status === "R" || f.status === "C" ? t.ansi4 : t.blocked;
          return h_flex().id(`${id}-file-${f.path}`).h(FILE_ROW).flex_none().px(8).gap(8).items_center().rounded(5).cursor_pointer()
            .when(set.open === f.path, e => e.bg(t.selected)).hover(s => s.bg(t.hover))
            .on_click((e, cx) => { if (e.click_count >= 2 && !this.viewer) this.openViewer(set, f.path, cx); else this.pick(set, f.path, cx); })
            .child(div().w(14).text_size(11).text_color(color).child(f.status))
            .child(h_flex().flex_1().min_w(0).child(div().text_color(t.dim).truncate().child(parts.length ? parts.join("/") + "/" : "")).child(div().max_w(260).min_w(0).truncate().child(name)))
            .when(f.add > 0, e => e.child(div().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
            .when(f.del > 0, e => e.child(div().text_size(11).text_color(t.ansi1).child(`−${f.del}`)))
            // Every row keeps the expand icon's slot, so the counts line up;
            // only the shown file's has the icon.
            .when(!this.viewer, e => e.child(set.open !== f.path ? div().w(16).flex_none()
              : div().id(`${id}-expand`).w(16).h(16).flex().flex_none().items_center().justify_center().rounded(4).cursor_pointer()
                .text_color(t.dim).hover(s => s.bg(t.raised).text_color(t.foreground))
                .on_click((_e, cx) => { cx.stop_propagation(); this.openViewer(set, f.path, cx); })
                .child(svg("mods/ax-jj/expand.svg").size(12))));
        })).when(!set.files.length, e => e.child(div().p(8).text_color(t.dim).child(empty))))
        .child(Scrollbar.vertical(`${id}-files`).absolute().inset_0()))
      .when(set.limited, el => el.child(div().px(12).py(4).text_size(11).text_color(t.dim).child(`Showing the first ${FILE_LIMIT} changed files`)))
      .child(code(div().flex_1().min_h(0).relative(), size)
        // 10 characters, invisible, to measure the font's real advance: few
        // enough to fit even a narrow panel, which could cut a longer run.
        .child(div().id(`${id}-measure`).absolute().top(0).left(0).invisible().whitespace_nowrap().child("0".repeat(10))
          .on_size_change((s, cx) => {
            const w = s.width / (Number(settings().zoom) || 1) / 10;
            if (w > 0 && Math.abs(w - (this.advance ?? 0)) > 0.01) { this.advance = w; cx.notify(); }
          }))
        .child(div().id(`${id}-diff-x`).size_full().overflow_x_scrollbar()
          .child(div().w_full().min_w(Math.max(300, set.longest * this.charWidth(size) + this.gutter(set, size) + 20)).h_full()
            .child(v_virtual_list(`${id}-diff`, set.rows.length, rowHeight(size), i => String(i),
              range => set.rows.slice(range.start, range.end).map(row => this.diffRow(set, row, t, size))).track_scroll(this.diffScroll[id]).size_full())))
        .child(Scrollbar.vertical(`${id}-diff`).viewport_from_layout().absolute().inset_0())
        .when(!set.open && set.files.length > 0, e => e.child(div().absolute().top(6).px(12).text_size(11).text_color(t.dim).child("Select a file to view its changes"))));
  }

  statusView(t) {
    return v_flex().flex_1().min_h(0)
      .when(Boolean(this.wc), el => el.child(v_flex().flex_none().py(3).border_b(1).border_color(t.border)
        .child(this.revCard(t, "card-wc", "Working", this.wc, this.wc.description))
        .children(this.parents.map((p, i) => this.revCard(t, `card-parent-${i}`, "Parent", p)))))
      .child(this.changesetView(t, this.wcSet, "jj-wc", this.loading ? "Loading…" : "The working copy has no changes"));
  }

  // A revision clicked in the log: its IDs, author, date, whole description,
  // then its files and diff.
  detailView(t) {
    const d = this.detail, rev = d.rev;
    const lines = (d.description ?? rev.description ?? "").split("\n");
    return v_flex().flex_1().min_h(0)
      .child(v_flex().id("jj-detail-head").flex_none().gap(6).px(12).py(10).border_b(1).border_color(t.border)
        .child(h_flex().relative().gap(ROW_GAP).items_center().min_w(0)
          .children(this.idPair(t, "detail", rev))
          .children(this.revPills(t, rev, FLAGS.map(([flag]) => flag)))
          .children(this.idPairIcons(t, "detail", rev, 0)))
        .when(Boolean(d.author), el => el.child(h_flex().gap(6).min_w(0).text_size(11).text_color(t.dim)
          .child(div().min_w(0).truncate().child(`${d.author} <${d.email}>`))
          .child(div().flex_none().child(d.date))))
        .when(Boolean(lines[0]), el => el.child(v_flex().id("jj-detail-desc").max_h(140).overflow_y_scroll()
          .children(lines.map((l, i) => div().flex_none().min_h(20).when(i === 0, e => e.font_semibold()).child(l))))))
      .when(Boolean(d.error), el => el.child(div().p(12).text_color(t.dim).child(d.error)))
      .when(!d.error, el => el.child(this.changesetView(t, d, "jj-rev", d.loading ? "Loading…" : "This revision changes no files")));
  }

  // The graph drawn as lines across the whole row height, so it connects from
  // row to row (as text, box-drawing characters only fill the font's line).
  graph(t, r, above, below, size, height) {
    const cw = cellWidth(size), mid = Math.round(height / 2), gap = Math.round(size * 0.45), line = t.dim;
    const seg = (x, y, w, h) => div().absolute().left(x).top(y).w(w).h(h).bg(line);
    const glyph = (x, ch, color) => div().absolute().left(x - cw).top(0).w(cw * 3).h(height).flex().items_center().justify_center()
      .font_family(mono()).text_size(size).text_color(color).child(ch);
    const parts = [];
    r.cells.forEach((ch, i) => {
      const x = i * cw, center = x + Math.floor(cw / 2);
      if (isNode(ch)) {
        if (reaches(above?.cells[i], "d")) parts.push(seg(center, 0, 1, mid - gap));
        if (reaches(below?.cells[i], "u")) parts.push(seg(center, mid + gap, 1, height - mid - gap));
        parts.push(glyph(x, ch, r.current ? t.accent : r.conflict ? t.ansi1 : r.immutable ? t.dim : t.foreground));
        return;
      }
      if (ch === "~") { parts.push(glyph(x, ch, line)); return; }
      // Curved corners (jj's default style) as rounded boxes. Their
      // horizontal side reaches into a neighboring "─" up to its center,
      // which then draws only its other half, for a wider curve.
      const curve = CURVES[ch];
      if (curve) {
        const [v, hz] = curve, left = r.cells[i - 1], right = r.cells[i + 1];
        const x0 = hz === "l" ? (left === "─" ? x - cw + Math.floor(cw / 2) : x) : center;
        const x1 = hz === "r" ? (right === "─" ? x + cw + Math.floor(cw / 2) + 1 : x + cw) : center + 1;
        const y0 = v === "u" ? 0 : mid, y1 = v === "u" ? mid + 1 : height;
        const radius = Math.min(x1 - x0 - 1, mid - 1);
        parts.push(div().absolute().left(x0).top(y0).w(x1 - x0).h(y1 - y0).border_color(line)
          .when(hz === "l", e => e.border_r(1)).when(hz === "r", e => e.border_l(1))
          .when(v === "u", e => e.border_b(1)).when(v === "d", e => e.border_t(1))
          .when(v === "u" && hz === "l", e => e.rounded_br(radius)).when(v === "u" && hz === "r", e => e.rounded_bl(radius))
          .when(v === "d" && hz === "l", e => e.rounded_tr(radius)).when(v === "d" && hz === "r", e => e.rounded_tl(radius)));
        return;
      }
      let dirs = LINES[ch] ?? "";
      if (ch === "─") {
        if (CURVES[r.cells[i + 1]]?.[1] === "l") dirs = dirs.replace("r", "");
        if (CURVES[r.cells[i - 1]]?.[1] === "r") dirs = dirs.replace("l", "");
      }
      if (dirs.includes("u")) parts.push(seg(center, 0, 1, mid + 1));
      if (dirs.includes("d")) parts.push(seg(center, mid, 1, height - mid));
      if (dirs.includes("l")) parts.push(seg(x, mid, center - x + 1, 1));
      if (dirs.includes("r")) parts.push(seg(center, mid, x + cw - center, 1));
    });
    return div().relative().flex_none().w(r.cells.length * cw).h(height).children(parts);
  }

  logRow(t, r, size, height, above, below, selected) {
    const graph = this.graph(t, r, above, below, size, height), pad = 7;
    if (!r.change) return h_flex().w_full().h(height).flex_none().px(10).gap(8).items_center().child(graph)
      .when(Boolean(r.note), e => e.child(div().text_size(11).italic().text_color(t.dim).child(r.note)));
    return h_flex().id(`jj-log-${r.commit}`).relative().on_hover(this.hoverOn(`log-${r.commit}#row`)).w_full().h(height).flex_none().pl(pad).pr(10).gap(ROW_GAP).items_center().min_w(0).overflow_hidden()
      // The selected row (keys, or the revision opened last) stands out most;
      // the working copy is only tinted.
      .border_l(3).border_color(selected ? t.foreground : "#00000000")
      .cursor_pointer().when(r.current && !selected, e => e.bg(t.raised)).when(selected, e => e.bg(t.selected))
      .hover(s => s.bg(selected ? t.selected : t.hover)).on_click((_e, cx) => {
        // A press on the change ID only selects (for the keys and the buttons);
        // anywhere else on the row opens the revision.
        const select = this.idPressed?.commit === r.commit && Date.now() - this.idPressed.at < 1000;
        this.idPressed = null;
        this.cursor = revId(r);
        if (select) { this.clearMessages(); this.syncField(); cx.notify(); } else this.openDetail(r, cx);
      })
      .child(graph)
      .child(this.idBox(`log-${r.commit}`, div().id(`jj-log-id-${r.commit}`).flex_none()
        .on_mouse_down("left", () => { this.idPressed = { commit: r.commit, at: Date.now() }; })
        .child(this.changeId(t, r, size))))
      .children(this.revPills(t, r, ["conflict", "wip", "undescribed", "empty"]))
      .child(div().flex_1().min_w(0).truncate().text_size(12)
        .text_color(r.immutable ? t.muted : t.foreground).child(r.description))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(r.ago))
      // The change ID starts after the left padding and the graph.
      .children([this.copyIcon(t, `log-${r.commit}`, revId(r), size - 1, pad + r.cells.length * cellWidth(size) + ROW_GAP)].filter(Boolean));
  }


  // The revset field and quick picks, then the graph. A plain scroll area,
  // not a virtual list: virtual-list rows can't have click handlers.
  logView(t) {
    const size = Math.max(11, settings().font_size - 1), height = Math.ceil(size * 1.9);
    const revset = this.revsets[this.root] ?? "", cursor = this.cursorIndex();
    const pick = ([label, value]) => div().id(`jj-revset-${label}`).flex_none().px(7).py(2).rounded(6).text_size(11).cursor_pointer()
      .bg(revset === value ? t.selected : t.background).text_color(revset === value ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => this.setRevset(value, cx)).child(label);
    const bar = h_flex().flex_none().px(10).py(6).gap(4).items_center().border_b(1).border_color(t.border)
      .child(div().id("jj-revset").flex_1().min_w(0).h(26).px(8).flex().items_center().rounded(6).border_1()
        .border_color(this.revsetTyping ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(code(Input.new(this.revsetInput).h_full().text_color(t.foreground), 12)))
      .children(REVSETS.map(pick));
    const body = this.logError
      ? div().p(14).text_size(12).text_color(t.ansi1).child(this.logError)
      : !this.log.length
        ? div().p(14).text_color(t.dim).child(this.loading ? "Loading…" : "No revisions")
        : div().flex_1().min_h(0).relative()
          .child(v_flex().id("jj-log").absolute().inset_0().overflow_y_scroll().track_scroll(this.logScroll).py(4)
            .children(this.log.map((r, i) => this.logRow(t, r, size, height, this.log[i - 1], this.log[i + 1], i === cursor)))
            .when(this.more, el => el.child(div().id("jj-more").mx(10).my(6).py(5).flex().justify_center().rounded(6).text_size(12)
              .text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => this.loadMore(cx)).child(this.loading ? "Loading…" : `Load ${LOG_LIMIT} more`))))
          .child(Scrollbar.vertical("jj-log").absolute().inset_0());
    return v_flex().flex_1().min_h(0).child(bar).child(body);
  }

  // Makes a colocated jj repo where initAt says (the Git repo's root, or a
  // new Git repo in the folder), then loads it as if the folder had just changed.
  initJj(cx) {
    const { initAt } = this, on = this.context?.on ?? null;
    if (!initAt || this.busy) return;
    this.busy = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("jj", [...BASE, "git", "init", "--colocate"], { cwd: initAt, on });
        if (r.code !== 0) this.note = r.stderr.trim() || "jj git init failed";
      } catch (e) { this.note = String(e.message ?? e); }
      finally {
        this.busy = false;
        if (!this.note) { this.context?.watch?.cancel(); this.context = null; }
        this.refresh(cx, true);
        cx.notify();
      }
    });
  }

  // Every button of the panel: one height, primary or not.
  btn(t, id, label, enabled, action, primary = false) {
    return div().id(id).h(CONTROL).px(10).flex().flex_none().items_center().rounded(7).text_size(12)
      .bg(enabled && primary ? t.solid : t.raised).text_color(enabled ? (primary ? t.solid_foreground : t.foreground) : t.dim)
      .when(enabled, e => e.cursor_pointer().hover(s => s.bg(t.hover))).on_click((_e, cx) => { if (enabled) action(cx); }).child(label);
  }

  // The actions on one revision (the selected one, @ on the Status tab, or
  // the one shown), with its change ID to say which. Its description's
  // actions (Set, Describe…) are on the field's row below.
  revBar(t, rev) {
    const ready = Boolean(this.root && !this.busy), pad = 12;
    // In a narrow panel the buttons wrap below the ID instead of running
    // past the edge, kept to the right.
    return h_flex().id("jj-rev-bar").relative().flex_none().flex_wrap().justify_end().px(pad).py(6).gap(ROW_GAP).gap_y(6).items_center().border_t(1).border_color(t.border).on_hover(this.hoverOn("bar#row"))
      .child(this.idBox("bar", this.changeId(t, rev, 12)))
      .child(div().flex_1())
      .child(this.btn(t, "jj-new", "New", ready, cx => this.newChange(cx)))
      .child(this.btn(t, "jj-rev-bookmark", "Bookmark", ready, cx => this.openBookmark(rev, cx)))
      .child(this.btn(t, "jj-rev-agent", "Ask agent", Boolean(this.root), cx => this.openAgent(rev, cx)))
      .children([this.copyIcon(t, "bar", revId(rev), 11, pad)].filter(Boolean));
  }

  // The latest operation, with Undo (not for a snapshot of file changes: that
  // would discard them) and Redo (after an undo); then Push.
  opRow(t) {
    const op = this.lastOp, snapshot = op?.description === SNAPSHOT, ready = Boolean(this.root && !this.busy);
    return h_flex().flex_none().px(12).py(8).gap(6).items_center().border_t(1).border_color(t.border)
      .when(Boolean(op), el => el
        .child(div().flex_none().text_size(11).text_color(t.dim).child("Last:"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(snapshot ? t.dim : t.muted)
          .child(snapshot ? "snapshot of file changes (not undoable here)" : op.description))
        .child(this.btn(t, "jj-undo", "Undo", ready && !snapshot, cx => this.undo(cx)))
        .when(op.description.startsWith("undo"), el => el.child(this.btn(t, "jj-redo", "Redo", ready, cx => this.act(cx, ["redo"])))))
      .when(!op, el => el.child(div().flex_1()))
      .child(this.btn(t, "jj-push", this.remote ? `Push → ${this.remote}` : "Push", ready && this.remotes.length > 0, cx => this.openPush(cx)));
  }

  // A dialog over the panel's bottom: push confirmation or an agent's task.
  modalView(t) {
    const m = this.modal;
    const card = v_flex().id("jj-modal").absolute().left(10).right(10).bottom(10).p(12).gap(8).rounded(10)
      .bg(t.popover).border_1().border_color(t.input).shadow_lg();
    let body;
    if (m.kind === "push") {
      const color = l => /^(Error|Warning)/.test(l) ? t.ansi1 : /^Hint/.test(l) ? t.dim : /^Changes to push/.test(l) ? t.muted : t.foreground;
      body = card
        .child(h_flex().gap(6).items_center()
          .child(div().font_semibold().child("Push to"))
          .children(this.remotes.map(r => div().id(`jj-remote-${r}`).px(7).py(1).rounded(6).text_size(12).cursor_pointer()
            .bg(r === m.remote ? t.selected : t.background).text_color(r === m.remote ? t.foreground : t.muted)
            .hover(s => s.bg(t.hover)).on_click((_e, cx) => { m.remote = r; this.dryRun(cx); }).child(r)))
          .when(this.remotes.length > 1, el => el.child(div().text_size(11).text_color(t.dim).child("⇥ switch"))))
        .child(v_flex().id("jj-push-lines").max_h(180).overflow_y_scroll().font_family(mono()).text_size(11)
          .when(Boolean(m.loading), el => el.child(div().text_color(t.dim).child("Checking what would be pushed…")))
          .children((m.lines ?? []).map(l => div().text_color(color(l)).child(l))))
        .child(h_flex().gap(8).justify_end()
          .child(this.btn(t, "jj-push-cancel", "Cancel", true, cx => { this.modal = null; cx.notify(); }))
          .child(this.btn(t, "jj-push-go", "Push  ⏎", Boolean(m.ok && !m.loading), cx => this.push(cx), true)));
    } else if (m.kind === "bookmark") {
      body = card
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().font_semibold().flex_none().child("Move bookmark to"))
          .child(this.changeId(t, m.rev, 12)))
        .when(Boolean(m.error), el => el.child(div().text_size(12).text_color(t.ansi1).child(m.error)))
        .when(Boolean(m.loading), el => el.child(div().text_size(12).text_color(t.dim).child("Loading bookmarks…")))
        .child(v_flex().id("jj-bookmarks").max_h(220).overflow_y_scroll().children(m.list.map((b, i) => h_flex().id(`jj-bookmark-${b.name}`).h(28).px(8).gap(8).items_center().rounded(7)
          .when(i === m.index, e => e.bg(t.selected)).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => this.moveBookmark(i, cx))
          .child(div().w(12).text_size(11).text_color(t.dim).child(i < 9 ? String(i + 1) : ""))
          .child(this.pill(t, b.name, t.ansi2))
          .child(div().flex_1())
          .child(div().text_size(11).text_color(t.dim).font_family(mono()).child(b.at === m.rev.change ? "already here" : `now at ${b.at}`)))))
        .child(div().text_size(11).text_color(t.dim).child("⏎ moves it · jj refuses to move a bookmark backwards or sideways"));
    } else {
      const rev = m.rev;
      body = card
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().font_semibold().flex_none().child(`Ask ${m.agent?.name ?? "an agent"} about`))
          .child(this.changeId(t, rev, 12)))
        .when(Boolean(m.error), el => el.child(div().text_size(12).text_color(t.ansi1).child(m.error)))
        .when(!m.error && !m.agent, el => el.child(div().text_size(12).text_color(t.dim).child("Checking installed agents…")))
        .children(m.tasks.map(([label], i) => h_flex().id(`jj-task-${i}`).h(28).px(8).gap(8).items_center().rounded(7)
          .when(i === m.index, e => e.bg(t.selected)).when(Boolean(m.agent), e => e.cursor_pointer().hover(s => s.bg(t.hover)))
          .on_click((_e, cx) => this.startAgent(i, cx))
          .child(div().w(12).text_size(11).text_color(t.dim).child(String(i + 1)))
          .child(div().text_size(12).text_color(m.agent ? t.foreground : t.dim).child(label))))
        .child(div().text_size(11).text_color(t.dim).child("Opens a new tab at the repository root."));
    }
    return div().absolute().inset_0().bg(t.background + "aa").child(body);
  }

  helpView(t) {
    return div().absolute().inset_0().bg(t.background + "aa").child(v_flex().absolute().left(10).right(10).bottom(10).p(12).gap(4)
      .rounded(10).bg(t.popover).border_1().border_color(t.input).shadow_lg()
      .child(div().font_semibold().mb(4).child("Keys"))
      .children(KEYS.map(([keys, what]) => h_flex().gap(10).text_size(12)
        .child(div().w(96).flex_none().text_color(t.foreground).font_family(mono()).child(keys))
        .child(div().text_color(t.muted).child(what))))
      .child(div().mt(4).text_size(11).text_color(t.dim).child("⌘⇧J: in and out of the panel · any key closes this")));
  }

  render(cx) {
    if (this.viewer) return this.viewerView(theme());
    if (key() !== this.context?.key) this.refresh(cx, true);
    const described = shared("ax-jj.described") ?? 0;
    if (described !== this.described) { this.described = described; this.prefill = null; this.reload(cx); }
    // The editor this copy opened closed: take the keyboard back once Herdr
    // has given it to the pane.
    const closed = shared("ax-jj.editorClosed") ?? 0;
    if (this.editorOpen && closed !== this.editorClosed) {
      this.editorOpen = false; this.editorClosed = closed;
      cx.spawn(async (cx) => { await cx.sleep(100); this.handle.focus(); cx.notify(); });
    }
    const t = theme(), keyboard = this.shownKeyboard = this.handle.is_focused();
    const detail = this.view === "log" ? this.detail : null;
    this.forgetHovers(`${this.view}:${detail ? "detail" : "list"}`);
    const shown = this.view === "status" ? this.wcSet : detail;
    const add = shown?.files.reduce((n, f) => n + f.add, 0) ?? 0, del = shown?.files.reduce((n, f) => n + f.del, 0) ?? 0;
    const tab = (id, label) => div().id(`jj-tab-${id}`).px(8).py(2).rounded(6).text_size(12).cursor_pointer()
      .bg(this.view === id ? t.selected : t.background).text_color(this.view === id ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => this.showView(id, cx)).child(label);
    const ready = Boolean(this.root && !this.busy), rev = this.selected();
    // Bare (the props, as for Files and Changes): no frame of its own and a
    // 32 px header without a line. With the keyboard it gets an accent
    // outline, as a focused pane does. `.focus()` is applied as GPUI paints,
    // so the outline goes as soon as the keyboard does; a render-time
    // `is_focused()` would stay until the next refresh. Its fields aren't
    // the tracked handle: their own focus/blur events re-render.
    const bare = props()?.bare === true;
    const typing = Boolean(this.typing) || Boolean(this.revsetTyping);
    // The outline follows the layout's 11 px corner cut, which would clip a
    // square one: the sheet's right-hand corners, or all four when the Pane
    // gaps option makes the panel a card of its own.
    const card = (layoutOptions().pane_gaps ?? "off") !== "off";
    // Below this width the header drops its file count, so the line counts
    // still fit next to the tabs.
    const narrow = (this.width ?? Infinity) < 340;
    return v_flex().id("jj").relative().size_full().min_h(0).overflow_hidden()
      .on_size_change((size, cx) => {
        const width = size.width / (Number(settings().zoom) || 1);
        if (Math.abs(width - (this.width ?? 0)) < 1) return;
        this.width = width;
        cx.notify();
      })
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border).focus(s => s.border_color(t.accent)))
      .when(bare, el => el.border_1().border_color(typing ? t.accent : t.accent + "00").focus(s => s.border_color(t.accent))
        .rounded_tr(11).rounded_br(11).when(card, e => e.rounded_tl(11).rounded_bl(11)))
      .text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_mouse_down("left", () => { if (!this.typing && !this.revsetTyping && !this.modal) this.handle.focus(); })
      .on_key_down((e, cx) => this.onKey(e, cx, detail))
      .child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(6).items_center()
        .when(!bare, el => el.border_b(1).border_color(t.border))
        .when(Boolean(detail), el => el.child(div().id("jj-back").w(20).cursor_pointer().text_color(t.muted).hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => this.closeDetail(cx)).child("←")))
        .child((bare ? div().font_medium().text_size(12.5) : div().font_semibold()).mr(4).child("Jujutsu"))
        .when(Boolean(this.root), el => el.child(tab("status", "Status")).child(tab("log", "Log")))
        .child(div().flex_1())
        .when(Boolean(shown) && Boolean(this.root), el => el
          .when(!narrow, e => e.child(div().flex_none().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(`${shown.files.length} files`)))
          .child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${add}`)).child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${del}`))))
      // Empty states fill the panel, so the footer stays at its bottom.
      .when(Boolean(this.error), el => el.child(v_flex().flex_1().min_h(0).p(14).gap(4)
        .child(div().text_color(t.dim).child(this.error))
        .when(Boolean(this.folder), e => e.child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(tilde(this.folder, this.context?.on))))
        .when(Boolean(this.initAt), e => e.child(v_flex().mt(10).gap(8).items_start()
          .child(div().text_size(12).text_color(t.muted).child(!this.gitRoot ? "Create a jj repository here, colocated with a new Git repository."
            : this.gitRoot === this.folder ? "Add jj to this Git repository, colocated."
            : `Add jj to the Git repository ${this.gitRoot.split("/").pop()}, colocated.`))
          .child(this.btn(t, "jj-init", this.busy ? "…" : "Init jj", !this.busy, cx => this.initJj(cx), true))))))
      .when(!this.error && !this.root, el => el.child(div().flex_1().min_h(0).p(14).text_color(t.dim).child(this.loading ? "Loading…" : "No folder")))
      // While a revision is shown, the log stays laid out underneath (hidden),
      // so it keeps its scroll position for the way back.
      .when(!this.error && Boolean(this.root), el => el.child(this.view !== "log" ? this.statusView(t)
        : v_flex().flex_1().min_h(0).relative()
          .child(this.logView(t).when(Boolean(detail), e => e.invisible()))
          .when(Boolean(detail), e => e.child(v_flex().absolute().inset_0().bg(t.background).child(this.detailView(t))))))
      .when(Boolean(this.note), el => el.child(div().px(10).py(6).text_size(11).text_color(t.ansi1).child(this.note)))
      .when(Boolean(this.info) && !this.note, el => el.child(div().px(10).py(6).text_size(11).text_color(t.done).child(this.info)))
      // The revision's group (its bar and the one-line field), then the
      // repository's operations.
      .when(!this.error && Boolean(this.root) && Boolean(rev) && !(detail?.error), el => el.child(this.revBar(t, rev))
        .child(h_flex().flex_none().px(12).pb(8).gap(6)
          .child(rev?.multiline && !this.typing
            ? h_flex().id("jj-message").flex_1().min_w(0).h(CONTROL).px(10).gap(6).items_center().rounded(8).border_1().border_color(t.border)
              .cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => this.openEditor(rev, cx))
              .child(div().min_w(0).truncate().text_size(12).text_color(t.muted).child((rev.description ?? "").split("\n")[0]))
              .child(div().flex_none().text_size(11).text_color(t.dim).child("· multi-line"))
            : div().id("jj-message").flex_1().min_w(0).h(CONTROL).px(10).flex().items_center().rounded(8).border_1()
              .border_color(this.typing ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
          .child(this.btn(t, "jj-describe", this.busy ? "…" : "Set", this.canDescribe(), cx => this.describe(cx), true))
          .child(this.btn(t, "jj-rev-describe", "Describe…", ready && !rev.immutable, cx => this.openEditor(rev, cx)))))
      .when(!this.error && Boolean(this.root) && !detail, el => el.child(this.opRow(t)))
      // Always one line, so the footer never moves when the keyboard comes and goes.
      .child(div().h(18).flex_none().px(12).pb(4).min_w(0).truncate().text_size(10.5).text_color(t.dim)
        .child(this.copied ? `Copied ${this.copied}` : !this.root ? "" : !keyboard ? "⌘⇧J: keyboard" : this.modal || this.help ? ""
          : detail ? "j k files · ⏎ large · ⇧J ⇧K scroll · ⇧D describe · a agent · ⎋ back · ? keys" : "1 2 views · j k move · ⏎ open · ⇧D describe · p push · a agent · ⎋ terminal · ? keys"))
      .when(Boolean(this.modal), el => el.child(this.modalView(t)))
      .when(this.help, el => el.child(this.helpView(t)));
  }
}
