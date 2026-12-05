// JJ workspace dialog, modelled on the shipped worktree dialog:
// { space, folder?, action: "new" | "open" | "remove" }.
// New runs `jj workspace add` into <worktrees.directory>/<repo>/<name> and
// opens a space there; Open lists `jj workspace list` and goes to one;
// Remove closes the space and runs `jj workspace remove` on its workspace.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar } from "gpui-base";
import { run, props, closeOverlay, theme, settings, spaces, panes, terminals, exec, home, appHome, readTextFile } from "herdr";

// Where a space is now: its first terminal's live folder, else where it was made.
function place(s, all = panes()) {
  if (!s) return null;
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return all.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder || null;
}

// Same place as the worktree dialog's checkouts (settings.json's
// worktrees.directory), so both kinds sit side by side per repo.
async function root(userHome) {
  const raw = await readTextFile(`${appHome()}/settings.json`);
  const directory = (raw === null ? {} : JSON.parse(raw))?.worktrees?.directory ?? "~/.herdr/worktrees";
  if (typeof directory !== "string" || !directory.trim()) throw new Error("worktrees.directory must be a non-empty path.");
  let path = directory;
  if (path === "~" || path.startsWith("~/")) path = userHome.replace(/\/$/, "") + path.slice(1);
  if (!path.startsWith("/")) throw new Error("worktrees.directory must be an absolute path or start with ~/.");
  return path.replace(/\/+$/, "");
}

const mono = () => settings().font_family ?? "JetBrains Mono";
// The home folder as ~, not any path that starts with its name (/Users/alexander).
const tilde = (path, userHome) => {
  const h = userHome?.replace(/\/+$/, "");
  return h && (path === h || path.startsWith(`${h}/`)) ? `~${path.slice(h.length)}` : path;
};
const slug = (name) => name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "");
const ago = (s) => {
  const d = Date.now() / 1000 - s;
  return d < 3600 ? `${Math.max(1, Math.round(d / 60))}m` : d < 86400 ? `${Math.round(d / 3600)}h` : d < 86400 * 60 ? `${Math.round(d / 86400)}d` : `${Math.round(d / 86400 / 30)}mo`;
};

// "/a/b/../c/./d" -> "/a/c/d"
function normalize(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return "/" + out.join("/");
}

async function jj(cwd, args, on, timeout) {
  const r = await exec("jj", ["--no-pager", "--color", "never", ...args], { cwd, on, ...(timeout === undefined ? {} : { timeout }) });
  return { ok: r.code === 0, out: (r.stdout ?? "").trim(), err: (r.stderr || r.stdout || "").trim() };
}

// The jj repo a folder belongs to: the workspace's root, the repo's own
// folder (where .jj/repo really is) and its name. null outside jj.
async function repoOf(folder, on) {
  const top = await jj(folder, ["--ignore-working-copy", "root"], on);
  if (!top.ok) return null;
  // In a secondary workspace .jj/repo is a file with the (relative) path of
  // the repo's .jj/repo; in the main one it is that folder.
  let main = top.out;
  try {
    const link = await readTextFile(`${top.out}/.jj/repo`, { on });
    if (typeof link === "string" && link.trim()) {
      const target = link.trim();
      main = normalize(`${target.startsWith("/") ? target : `${top.out}/.jj/${target}`}/../..`);
    }
  } catch {} // a folder: this is the main workspace
  return { top: top.out, main, name: main.split("/").at(-1) };
}

// stringify(): a bare name is a symbol, which jj quotes when it has spaces.
const LIST = 'stringify(name) ++ "\\t" ++ root ++ "\\t" ++ target.change_id().shortest(8) ++ "\\t"'
  + ' ++ target.committer().timestamp().format("%s") ++ "\\t" ++ target.description().first_line() ++ "\\n"';

// Every workspace of the repo: { name, path, change, at, subject }, the
// default one first, then the most recently changed.
async function workspaces(repo, on) {
  const r = await jj(repo.top, ["--ignore-working-copy", "workspace", "list", "-T", LIST], on);
  if (!r.ok) throw new Error(r.err || "jj workspace list failed.");
  return r.out.split("\n").filter(Boolean).map((line) => {
    const [name, path, change, at, ...subject] = line.split("\t");
    return { name, path, change, at: Number(at) || 0, subject: subject.join("\t") };
  }).sort((a, b) => (b.name === "default") - (a.name === "default") || b.at - a.at);
}

// The space showing a workspace: its first terminal is in it, and not in
// another workspace nested inside it (the deepest one wins).
function spaceOf(path, all, on, spaceList, paneList) {
  const inside = (p, dir) => p === dir || p.startsWith(dir + "/");
  const nested = all.filter((c) => c.path !== path && inside(c.path, path));
  return spaceList.find((s) => {
    if ((s.machine ?? null) !== (on ?? null)) return false;
    const at = place(s, paneList);
    return Boolean(at) && inside(at, path) && !nested.some((c) => inside(at, c.path));
  });
}

export default class JjWorkspace extends View {
  init(_props, cx) {
    this.on = this.space()?.machine;
    this.userHome = this.on ? null : home();
    this.opening = props()?.action === "open";
    this.removing = props()?.action === "remove";
    this.text = "";
    this.rev = "";
    this.list = undefined; // open: the workspaces, once read
    this.at = 0;
    this.field = "name"; // new: which input has the keyboard
    this.input = InputState.new({ value: "", placeholder: this.opening ? "filter workspaces" : "workspace name" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.error = ""; this.at = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.go(cx));
    this.input.on("focus", (_e, cx) => { this.field = "name"; cx.notify(); });
    this.revInput = InputState.new({ value: "", placeholder: "parent revisions (default: same as @ here)" });
    this.revInput.on("change", (_e, cx) => { this.rev = this.revInput.value(); this.error = ""; cx.notify(); });
    this.revInput.on("submit", (_e, cx) => this.go(cx));
    this.revInput.on("focus", (_e, cx) => { this.field = "rev"; cx.notify(); });
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!this.removing) this.input.focus();
    this.busy = false;
    this.error = "";
    this.repo = undefined; // undefined: looking, null: not in jj
    cx.spawn(async (cx) => {
      try {
        if (this.on) {
          const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: this.on });
          if (r.code !== 0 || !r.stdout.trim()) throw new Error("Could not find the remote home folder.");
          this.userHome = r.stdout.trim();
        }
        if (!this.opening && !this.removing) this.root = await root(this.userHome);
        this.folder = props()?.folder || place(this.space()) || this.userHome;
        const repo = await repoOf(this.folder, this.on);
        if (repo && (this.opening || this.removing)) this.list = await workspaces(repo, this.on);
        // Remove: the workspace whose root this folder is in.
        if (repo && this.removing) this.target = this.list.find((w) => w.path === repo.top) ?? null;
        this.repo = repo;
        cx.notify();
        // The inputs mount only now: move the keyboard there.
        this.handle.focus();
        if (!this.removing) cx.timer.after(100, () => this.input.focus());
      } catch (error) { this.repo = null; this.error = String(error); cx.notify(); }
    });
  }

  // The space the dialog is for. Its folder comes from props first anyway.
  space() {
    return spaces().find((s) => s.id === props()?.space);
  }

  // Not close(): that's the View's cleanup hook, which Herdr calls itself.
  dismiss() {
    closeOverlay(props().overlay);
  }

  go(cx) {
    if (this.busy || !this.repo || this.opening) return;
    cx.spawn(async (cx) => {
      this.busy = true;
      this.error = "";
      // Inputs can't be disabled: take the keyboard away from them, and
      // render() swaps them for locked copies while this runs.
      this.input.blur();
      this.revInput.blur();
      this.handle.focus();
      cx.notify();
      try { this.error = this.removing ? await this.remove(cx) : await this.create(); } catch (error) { this.error = String(error); }
      this.busy = false;
      if (!this.error) return this.dismiss();
      cx.notify();
      if (!this.removing) (this.field === "rev" ? this.revInput : this.input).focus();
    });
  }

  async create() {
    const name = this.text.trim();
    if (!name) return "Type a workspace name.";
    const dir = slug(name);
    if (!dir) return "The name needs a letter or digit.";
    const path = `${this.root}/${this.repo.name}/${dir}`;
    const rev = this.rev.trim();
    // Unlike `git worktree add`, jj doesn't create missing parent folders.
    const parent = path.slice(0, path.lastIndexOf("/"));
    const mk = await exec("mkdir", ["-p", parent], { on: this.on });
    if (mk.code !== 0) return (mk.stderr || mk.stdout || `Couldn't create ${parent}.`).trim();
    const r = await jj(this.repo.top, ["workspace", "add", "--name", name, ...(rev ? ["-r", rev] : []), path], this.on, 600_000);
    if (!r.ok) return r.err || "jj workspace add failed.";
    // Leave the space unnamed so it follows the workspace folder.
    run("space.new", { folder: path, machine: this.on ?? "" });
    return "";
  }

  // The main workspace holds the repo: jj refuses to remove it.
  removable() {
    return Boolean(this.repo && this.target && this.repo.top !== this.repo.main);
  }

  async remove(cx) {
    if (!this.removable()) return "";
    const s = this.space();
    if (s?.id) {
      const tabs = new Set(s.tabs.map((tab) => tab.id));
      this.closingTerminals = new Set(panes().filter((p) => p.terminal && tabs.has(p.tab)).map((p) => p.terminal));
      // Go to the repo's main workspace first (else the space above, on this
      // machine), so closing doesn't move on to whatever comes next.
      const list = spaces(), here = list.findIndex((x) => x.id === s.id);
      const same = (x) => x && x.id !== s.id && (x.machine ?? null) === (this.on ?? null);
      const main = spaceOf(this.repo.main, this.list, this.on, list, panes());
      const back = same(main) ? main : [list[here - 1], list[here + 1]].find(same);
      if (back && s.active) run("space.select", { id: back.id });
      run("space.close", { id: s.id, confirmed: true });
    }
    // Closing the space queues the kills. Wait for its programs to stop writing.
    const deadline = Date.now() + 10_000;
    while (this.closingTerminals?.size && terminals().some((t) => t.state === "live" && this.closingTerminals.has(t.address))) {
      if (Date.now() >= deadline) return "The space's terminals haven't stopped yet. Press Enter to check again.";
      await cx.sleep(50);
    }
    // Run it from the main workspace: this one's folder goes away.
    const r = await jj(this.repo.main, ["workspace", "remove", this.target.name], this.on, 600_000);
    if (!r.ok) return r.err || "jj workspace remove failed.";
    // jj only warns (and exits 0) when it doesn't know the name.
    const left = await exec("test", ["-e", this.target.path], { on: this.on });
    if (left.code === 0) return r.err || `jj didn't remove ${tilde(this.target.path, this.userHome)}.`;
    return "";
  }

  shown() {
    const f = this.text.trim().toLowerCase();
    return (this.list ?? []).filter((c) => !f || `${c.name} ${c.subject} ${c.path}`.toLowerCase().includes(f));
  }

  open(c) {
    if (!c) return;
    this.dismiss();
    const s = spaceOf(c.path, this.list, this.on, spaces(), panes());
    if (s) run("space.select", { id: s.id });
    else run("space.new", { folder: c.path, machine: this.on ?? "" });
  }

  key(e, cx) {
    if (e.key === "escape") return this.dismiss();
    if (this.busy) return cx.stop_propagation();
    if (this.opening) {
      const n = this.shown().length;
      if (e.key === "enter") this.open(this.shown()[this.at]);
      else if ((e.key === "down" || e.key === "up") && n) this.at = (this.at + (e.key === "down" ? 1 : n - 1)) % n;
      else return;
      cx.stop_propagation();
      return cx.notify();
    }
    if (this.removing) {
      if (e.key === "enter") { this.go(cx); cx.stop_propagation(); }
      return;
    }
    if (e.key === "tab" && this.repo) {
      (this.field === "name" ? this.revInput : this.input).focus();
      cx.stop_propagation();
      cx.notify();
    }
  }

  field_(state, focused, t) {
    return Input.new(state).h(32).px(10).items_center().rounded(6).border(1)
      .border_color(focused ? t.accent : t.input).bg(t.background).text_color(t.foreground);
  }

  // A field while go() runs: its value, greyed, not editable.
  locked(value, placeholder, t) {
    return h_flex().h(32).px(10).items_center().rounded(6).border(1).border_color(t.border)
      .bg(t.raised).text_color(value ? t.muted : t.dim).child(div().truncate().child(value || placeholder));
  }

  // The prominent "this is happening" row: spinner, what, where.
  renderProgress(t, title, detail) {
    return h_flex().gap(10).px(12).py(10).items_center().rounded(8).border(1)
      .border_color(t.accent).bg(t.surface)
      .child(svg("mods/workspace-chrome/spinner.svg").size(16).flex_none().text_color(t.accent).spin(900))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_color(t.foreground).font_semibold().child(title))
        .child(div().truncate().font_family(mono()).text_size(11.5).text_color(t.muted).child(detail)));
  }

  footer(t, hint) {
    return h_flex().justify_end().text_size(11).text_color(t.dim).child(hint);
  }

  renderOpen(t) {
    const r = this.repo;
    const rows = this.shown();
    const all = this.list ?? [];
    const spaceList = spaces();
    const paneList = panes();
    const row = (c, i) => {
      const on = i === this.at;
      const there = spaceOf(c.path, all, this.on, spaceList, paneList);
      return v_flex()
        .id(`ws-${i}`)
        .flex_none()
        .h(44)
        .px(10)
        .justify_center()
        .rounded(7)
        .cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click(() => this.open(c))
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(div().flex_none().text_color(t.foreground).child(c.name))
            .child(div().flex_none().font_family(mono()).text_size(11.5).text_color(t.accent).child(c.change))
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(c.subject))
            .when(Boolean(there), (el) => el.child(div().flex_none().text_size(11).text_color(t.accent).child("open")))
            .when(!there && c.at > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(ago(c.at)))),
        )
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(tilde(c.path, this.userHome)));
    };
    const count = rows.length === all.length ? `${all.length} workspaces` : `${rows.length}/${all.length} workspaces`;
    return v_flex()
      .id("jj-workspace")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .child(h_flex().child(div().flex_1().font_semibold().text_color(t.foreground).child(`Open JJ workspace${r ? ` of ${r.name}` : ""}`)).child(div().text_size(11).text_color(t.dim).child(r ? count : "")))
      .when(r === undefined, (el) => el.child(div().text_color(t.muted).child("…")))
      .when(r === null, (el) => el.child(div().text_color(t.muted).child(this.error || `${this.folder ? tilde(this.folder, this.userHome) : "This folder"} is not in a jj repository.`)))
      .when(Boolean(r && this.list), (el) =>
        el
          .child(this.field_(this.input, true, t))
          .child(
            div()
              .relative()
              .flex_1()
              .min_h(0)
              .child(
                v_flex()
                  .id("ws-list")
                  .size_full()
                  .overflow_y_scroll()
                  .children(rows.map(row))
                  .when(rows.length === 0, (el) => el.child(div().p(10).text_color(t.dim).child("No matching workspaces."))),
              )
              .child(Scrollbar.vertical("ws-list").absolute().inset_0()),
          ),
      )
      .child(h_flex().justify_end().text_size(11).text_color(t.dim).child("↑↓ choose · ↵ open · esc close"));
  }

  renderRemove(t) {
    const r = this.repo, w = this.target, ok = this.removable();
    const detail =
      r === undefined
        ? "\u2026"
        : r === null
          ? this.error || `${this.folder ? tilde(this.folder, this.userHome) : "This folder"} is not in a jj repository.`
          : !w
            ? `${tilde(r.top, this.userHome)} is not a workspace root of ${r.name}.`
            : !ok
              ? `"${w.name}" is the repository's main workspace: it can't be removed.`
              : `Closes the space and deletes ${tilde(r.top, this.userHome)}. Changes in it are kept in a snapshot commit; ignored files go with the folder.`;
    return v_flex()
      .id("jj-workspace")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .child(div().font_semibold().text_color(t.foreground).child(`Remove JJ workspace${w ? ` ${w.name}` : ""}?`))
      .child(div().text_color(t.muted).child(detail))
      .when(Boolean(ok && w.subject), (el) => el.child(h_flex().gap(8).text_size(12)
        .child(div().flex_none().font_family(mono()).text_color(t.accent).child(w.change))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(w.subject))))
      .when(this.busy, (el) => el.child(this.renderProgress(t, `Removing workspace \u201c${w.name}\u201d\u2026`, tilde(w.path, this.userHome))))
      .when(Boolean(r && this.error && !this.busy), (el) => el.child(div().text_color(t.blocked).child(this.error)))
      .child(div().flex_1())
      .child(this.footer(t, this.busy ? "esc close" : ok ? "\u21b5 remove \u00b7 esc cancel" : "esc close"));
  }

  render(cx) {
    const t = theme();
    if (this.opening) return this.renderOpen(t);
    if (this.removing) return this.renderRemove(t);
    const r = this.repo;
    const detail =
      r === undefined
        ? "…"
        : r === null
          ? this.error || `${this.folder ? tilde(this.folder, this.userHome) : "This folder"} is not in a jj repository.`
          : `A new space on a workspace in ${tilde(this.root, this.userHome)}/${r.name}/. Its working-copy commit starts on the given revisions, else on the same parents as @ here.`;
    return v_flex()
      .id("jj-workspace")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .child(div().font_semibold().text_color(t.foreground).child(`New JJ workspace${r ? ` of ${r.name}` : ""}`))
      .child(div().text_color(t.muted).child(detail))
      .when(Boolean(r) && !this.busy, (el) => el
        .child(this.field_(this.input, this.field === "name", t))
        .child(this.field_(this.revInput, this.field === "rev", t)))
      .when(Boolean(r) && this.busy, (el) => el
        .child(this.locked(this.text.trim(), "workspace name", t))
        .child(this.locked(this.rev.trim(), "parent revisions: same as @ here", t))
        .child(this.renderProgress(t, `Creating workspace \u201c${this.text.trim()}\u201d\u2026`, tilde(`${this.root}/${r.name}/${slug(this.text.trim())}`, this.userHome))))
      .when(Boolean(r && this.error && !this.busy), (el) => el.child(div().text_color(t.blocked).child(this.error)))
      .child(div().flex_1())
      .child(this.footer(t, !r || this.busy ? "esc close" : "⇥ next field · ↵ create · esc cancel"));
  }
}
