# AX-Herdr

A Herdr layout for working in Jujutsu repositories, in AX-Monokai colors.
A JJ side panel shows the focused repository's log and status and acts on
it: new change, describe, bookmark, undo, push. The spaces sidebar shows
each space's `jj` change instead of "(detached)". Panes on other machines
are tinted in that machine's color, and a fleet panel shows every
machine's health.

![AX-Herdr](preview.png)

## What you see

Left to right:

- **Sidebar** (`sidebar`, 268 px, 44–480 px; folds to a rail), on the
  theme's `chrome` (`#1e1f1c` in `ax-monokai`):
  - **Top bar** (46 px): sidebar toggle and the search/palette field, as
    in the shipped layout.
  - **Spaces** and **Agents** (equal share, at least 90 px each), split by
    a 1 px `border` line that turns `accent` on hover and while dragging.
    Spaces are grouped by machine. A space in a colocated Jujutsu
    repository shows, after its name, `@`'s change ID with its unique
    prefix in magenta (`ansi5`), `●` when the working copy has changes
    (nothing when it's empty), `↑N` for commits below `@` not pushed to
    any remote, and red "conflict" or "divergent" pills. Git repositories
    look as in the shipped sidebar. Only the shown space gets a row
    background; the focused agent is marked by bright text, the others
    are muted. Every agent section heading has a fold chevron.
  - **Fleet** (190 px, at least 60 px): one 24 px row per machine, this
    computer first: a dot in the machine's color and its name (muted;
    bright for the shown space's machine), then only what needs
    attention. Its heading matches the Agents heading.
  - **Footer** (32 px): the shipped sidebar footer.
- **Work area**, to the right:
  - **Tab bar** (46 px): the shipped sheet tab bar with panel buttons at
    its right: Files, Changes and an always-shown **JJ**. Each tab shows
    the key that selects it (`⌘1`…`⌘9`, from `keys.json`'s
    `tab.select:N`) as a small outlined key cap after its name.
  - **The tab's panes** on the terminal background, each with a 32 px
    header. Panes are framed even when alone, 1 px apart; the focused one
    gets a 1 px `accent` frame, the others fade by 15% (`veil`).
  - **Side panel** (428 px, 280–900 px, hidden until a panel button is
    used): Files, Changes or JJ, drawn without their own border.
  - An 8 px margin right of the panes and below the work area.

**Pane headers:** program icon, title, folder (`~` for that machine's home)
and git branch, as in the shipped header. A pane on another machine gets
a pill with the machine's name and a header tinted in its color. A machine
marked `danger` gets a red header and a warning sign in its pill.

**JJ panel** (`ax-jj`), top to bottom:

- A head with "JJ", the tabs **Status** and **Log**, and the working
  copy's file count and `+added −removed` lines.
- **Status:** the working-copy change and its parents (change ID with its
  unique prefix in magenta, commit ID, bookmarks as green outlined pills,
  description), the changed files (20 px rows, status letter, folder dimmed,
  line counts), and the selected file's diff in the terminal font, with
  added and removed lines tinted.
- **Log:** the `jj log` graph drawn with real lines and curves, 40
  revisions at a time ("Load more"), a revset field with the quick picks
  Default, Ancestors (`::@`) and All (`all()`). Pills mark the working
  copy, immutable, conflict, divergent, WIP (a subject starting with
  "WIP") and empty revisions; a cyan `⌂ name` pill marks another
  workspace's working copy. Clicking a revision shows its IDs, author,
  date, full description, files and diffs.
- At the bottom, the selected revision's group: its change ID with
  **New**, **Bookmark** and **Ask agent**, then a one-line description
  field with **Set** and **Describe…**. Below, the last operation with
  **Undo** (and **Redo** after an undo) and **Push → remote**. Every
  control there is 28 px high.

**Describe dialog** (`ax-jj-describe`): about 100 columns wide, the
revision's whole description in the terminal font, no wrapping, a guide
line after column 75, and a subject counter that turns orange past 50
and red past 72 characters.

**Theme** `ax-monokai`: Monokai colors on `#272822`, chrome `#1e1f1c`,
working `#fd971f`, blocked `#f92672`, done `#a6e22e`. It's the Herdr build
(`out/herdr-app.json`) of [AX-Monokai](https://github.com/alexbarton/ax-monokai), which
has matching themes for other terminals and editors.

## How it behaves

- **Agent status** works as in the shipped layout: in the Agents list,
  working agents spin in `working` (orange), blocked ones are red
  (`blocked`), done ones green (`done`), idle ones dim (`idle`). The Dock
  icon's badge counts the agents that are blocked or done; it clears
  when none are.
- **Fleet:** every 30 seconds, while the window is shown, each machine
  reports its load, CPU count, uptime, fullest local disk, failed
  systemd units and whether a reboot is required; every 15 minutes it
  also counts pending updates (`apt` on Debian, `brew` on macOS).
  "offline" and "N failed" are red pills; a required reboot (`⟳`) and
  pending updates (`↑N`) are dim marks, as routine chores. `disk N%`
  shows from 80% (orange; red from 90%), `load N` once the load reaches
  the number of CPUs (red). Hovering a row shows all numbers; clicking
  it selects that machine's first space, or starts one there. In the
  sidebar's rail only a dot per machine shows, in its color, or red when
  it's offline or has failed units.
- **Machine colors:** the fleet dot and the pane tint use the same color.
  A machine without an entry in `mods/ax-pane/machines.js` gets one from
  `AUTO`, picked by a hash of its name, so it's the same everywhere.
  `mods/ax-pane/machines.local.json` (optional) adds or overrides entries
  on one computer: `{ "db1": { "danger": true } }`.
- **Folded sidebar:** on macOS the window buttons take the rail's top
  row, so the expand button is the first row below them.
- **Side panel:** a panel button shows that panel, or hides the side
  panel if it shows it already. The panel is remembered per space; a new
  space keeps the panel as the previous space had it.
- **JJ panel:** follows the focused pane's folder, local or remote. Local
  repositories are watched, remote ones polled. Clicking a file shows its
  diff; clicking a revision opens it; the arrow (or Log again) goes back.
  **Set** runs `jj describe -r <rev> -m`; a multi-line description locks
  the one-line field and opens the dialog instead. **New** runs `jj new`
  on the revision. **Bookmark** moves an existing local bookmark to it
  (`jj bookmark set`), preselecting the nearest one below; it doesn't
  create bookmarks or move them backwards. **Undo** is not offered while
  the last operation is a snapshot of file changes. **Push** runs
  `jj git push --dry-run` first and asks to confirm its output; the
  remote is jj's `git.push` setting, else `origin`. **Ask agent** starts
  Claude (else the first installed agent) in a new tab at the repo root
  with a task about the revision: review it, write its commit message, or
  explain it. Hovering a change or commit ID shows a copy icon after it;
  the footer says "Copied <id>" for 2 seconds.
- **Keys:** `cmd-shift-j` shows the JJ panel and gives it the keyboard;
  inside, `cmd-shift-j` goes back to the pane. `cmd-alt-j`, `cmd-alt-f`
  and `cmd-alt-c` toggle the JJ, Files and Changes panels without taking
  the keyboard. In the panel, `?` lists its keys: `1` `2` Status/Log,
  `j` `k` or arrows to move, `⏎` to open, `d` set, `⇧D` describe…, `n`
  new, `u` `⇧U` undo/redo, `b` bookmark, `y` `⇧Y` copy change/commit ID,
  `p` push, `a` ask an agent, `/` revset, `r` refresh, `⎋` back, then to
  the terminal. In the dialog, `⌘⏎` saves and `Esc` cancels.
  `cmd-w` and `cmd-shift-w` close any dialog or popup that has the
  keyboard, rather than the tab or pane behind it.
- **Palette:** "New worktree…", "Open worktree…" (the shipped dialog),
  and "New JJ workspace…", "Open JJ workspace…", "Remove JJ workspace…"
  (`ax-jj-workspace`). New runs `jj workspace add` into
  `<worktrees.directory>/<repo>/<name>` and opens a space there; Open
  lists the repo's workspaces; Remove closes the shown space and runs
  `jj workspace remove` from the main workspace.
- **Settings > Look** offers the shipped layout's options: pane gaps
  (off, 4, 8, 12), sidebar button (rail or hide), space marks (color or
  letter) and helpers (shown or folded).

## Built from

- **Layout** `layouts/AX-Herdr.json`, cloned from `main` 0.1.20:
  `root` row (`chrome`, own title bar, traffic lights at 12, 16;
  `terminal_padding` `[6, 4]`) → `sidebar` column (`sidebar-top`,
  `sidebar-lists` column with `spaces`, `agents` and `fleet`,
  `sidebar-footer`) and `work` column (`tabs`, `work-body` row with the
  `sheet` row of `main` (the tab block) and `panel` column with the
  `panel-body` stack of `files`, `changes` and `jj`, then `work-bottom`).
  One floating block, `badge` (`ax-badge`), renders an empty `div()` and
  so never shows. Its preview is `layouts/AX-Herdr.svg`.
- **Theme** `themes/ax-monokai.json`, generated by `make` in
  [alexbarton/ax-monokai](https://github.com/alexbarton/ax-monokai) as `out/herdr-app.json`.
- **Mods:**
  - `ax-side` (clone of `sheet-side`), props `part`: `top`, `spaces`,
    `agents`, `foot`. `spaces.js` adds `jjInfo()`, which runs one
    `jj log --ignore-working-copy` per detached-HEAD repository;
    `agents.js` drops the focused agent's row background; `main.js`
    moves the rail's expand button to the top (`railToggleBelow()`).
  - `ax-tabs` (clone of `sheet-tabs`), props `panels` (`files`,
    `changes`, `jj`): wins over the shared `workspace.panels`; JJ is
    always offered, last. Commands `ax-tabs.jj`, `ax-tabs.toggle-jj`,
    `-files`, `-changes`, and the palette entries in its `mod.json`.
  - `ax-pane` (clone of `sheet-pane`): the pane header. Publishes its
    machine table as shared `ax.machines`; reads each machine's home once
    (`exec ... { on }`) into shared `ax-pane.homes`.
  - `ax-fleet`: runs `probe.sh` (POSIX `sh`, Linux and macOS) on each
    machine with `exec("sh", ["-c", ...], { on })`; colors from shared
    `ax.machines`.
  - `ax-badge`: `setBadge()` from `agents()`.
  - `ax-jj`, `ax-jj-describe` (dialog), `ax-jj-workspace` (dialog): run
    `jj` with `exec`; the dialog sets shared `ax-jj.described` and
    `ax-jj.editorClosed`.
- **Shipped mods used:** `files`, `changes`, `worktree`, `menu`,
  `new-menu`, `machine-add`, `agents`, and icons from `workspace-chrome`
  and `pane`.
- **Keys** in `keys.json`: the `ax-tabs.*` bindings and the `mod:ax-jj`
  section; for the dialogs and popups (`ax-jj-describe`,
  `ax-jj-workspace`, and the shipped `confirm`, `help`, `machine-add`,
  `menu`, `new-menu`, `picker`, `prompt`, `worktree`), a `mod:<name>`
  section each that maps `cmd-w` and `cmd-shift-w` to `overlay.close`.
  A key in a `mod:<name>` section applies only while that mod has the
  keyboard, so these never change keys elsewhere.

## Watch out

- **It runs programs:** `ax-fleet` runs `probe.sh` on every machine
  Herdr knows (`df`, `uptime`, `nproc` or `sysctl`, `systemctl`,
  `apt list --upgradable` or `brew outdated`, both from local package
  data), `ax-side` and `ax-jj` run
  `jj` and `git`, `ax-jj` pushes with `jj git push` (after a dry run you
  confirm) and starts agents. No mod calls `fetch`; besides the
  repositories (and their `.jj/repo` link), they read only files in
  Herdr's home (`settings.json`, `probe.sh`, `machines.local.json`).
- Needs `jj` on every machine whose repositories you open; without it the
  JJ panel and the sidebar's `jj` state stay empty, Git repos are fine.
- Mods can't import each other's files, so `ax-pane` publishes its
  machine table as shared `ax.machines` and `ax-fleet` reads it; both
  have the same small `specFor()`. Without `ax-pane` shown, every fleet
  dot is `accent`.
- A mod only runs while its block is shown; a hidden block never starts.
  `ax-badge` therefore floats and renders an empty `div()`.
- An element removed under the pointer never reports that it was left:
  `ax-jj` drops its hover state whenever the view changes, or copy icons
  stick.
- `ax-jj`'s diff rows assume the terminal font's line height of 1.2 em
  (`TERMINAL_LINE`); adjust it for a font with other metrics.
- WIP commits get a pill but aren't refused by the panel: set jj's
  `git.private-commits = 'subject(glob:"WIP*")'` for that.
- The worktree palette entries only work while `ax-tabs` is shown.
- Shipped `main` updates don't reach this clone; compare with the new
  `main`, `sheet-tabs`, `sheet-pane` and `sheet-side` after a Herdr update.
- The keys are macOS keys (`cmd-…`); on Linux, rebind them.

## Done when

- `herdr-app check` passes for each of the eight mods.
- `layout.switch {"name": "AX-Herdr"}` shows the sidebar with Spaces,
  Agents, Fleet and the footer, and `herdr-app status` lists no errors.
- A pane on another machine has a tinted header with the machine's name;
  the same machine's fleet dot has that color.
- The fleet lists this computer first; a machine whose disk is at least
  80% full shows `disk N%` within 30 seconds, others only their name.
- An agent that becomes blocked puts "1" on the Dock icon.
- A space in a Jujutsu repository shows `@`'s change ID, and `●` once
  its working copy has changes.
- The JJ button opens the panel; `cmd-shift-j` focuses it and back; the
  log shows the graph; Describe… opens the dialog, and saving updates the
  panel.
- With the Describe dialog or the worktree dialog open, `cmd-w` closes
  only the dialog; the tab behind it stays.
