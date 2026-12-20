# AX-Herdr

A calm Herdr layout for working in Jujutsu repositories, in AX-Monokai
colors. A side panel shows the focused repository's log and status and
acts on it: new change, describe, bookmark, undo, push. The sidebar shows
each space's `jj` change and conflicts, and what needs attention on each
machine, like a full disk or failed units. `cmd-p` goes to any pane on
any machine, or back to the last one.

![AX-Herdr](preview.png)

## What you see

Left to right:

- **Sidebar** (`sidebar`, 268 px, 44–480 px; folds to a rail), on the
  theme's `chrome` (`#1e1f1c` in `ax-monokai`):
  - **Top bar** (46 px): sidebar toggle and a "Go to…" field (a 1 px
    `border` outline, no fill) with a magnifier and its shortcut (⌘P); a
    click opens the Go to dialog over the field, its top left on the
    field's, not the command palette.
  - **Spaces** and **Agents** (equal share, at least 90 px each), split by
    a 1 px `border` line that turns `accent` on hover and while dragging.
    Spaces are grouped by machine. A space in a colocated Jujutsu
    repository shows, after its name, `@`'s change ID with its unique
    prefix in magenta (`ansi5`), `●` when the working copy has changes
    (nothing when it's empty), `↑N` for commits below `@` not pushed to
    any remote, and red "conflict" or "divergent" pills. Git repositories
    look as in the shipped sidebar. A space whose agents need you ends
    its row with a filled badge (15 px high, 10 px semibold count): pink
    (`blocked`, white text) while one is blocked, else green (`done`,
    text in `chrome`) for done ones. A space with two or more tabs then
    shows the count in a small outlined box (10 px, dim; a lighter
    outline on the shown space's row). When a row is full, the repository
    and branch give way together with the name, then the change ID down to
    its unique prefix; only a very narrow sidebar cuts off the marks after
    it. The badge and the tab count stay. The shown space gets the `selected`
    row background and a 2 px pink (`ansi1`) bar at its left, inset 3 px
    and 8 px from top and bottom; the focused agent has bright text on a
    softer fill (the terminal's `background`), the others are muted. The
    Agents heading shows "N need(s) you" as a filled pink badge (16 px
    high, 10.5 px semibold) when agents are grouped by space. Every agent
    section heading has a fold chevron.
  - **Machine headers** in Spaces (once Herdr knows another machine):
    section labels, not rows: 11 px semibold, the shipped dim server or
    monitor icon at 11 px, and 10 px above every group but the first.
    After the name, in the machine's color (this computer's and a
    disconnected machine's dim): a red `⚠` for a `danger` machine, then
    Fleet's marks, only what needs attention (see How it behaves). `+`
    and the fold chevron sit at the right and show only while the pointer
    is on the header; a folded group keeps its chevron. A machine without
    spaces shows only its header. Its hover background has 7 px corners,
    as the space rows'.
  - **Footer** (32 px): the shipped sidebar footer, plus a lightning bolt
    button left of Settings that opens the command palette (tooltip "Run a
    command ⇧⌘P"; not on the rail).
- **Work area**, to the right:
  - **Tab bar** (46 px): the shipped sheet tab bar with panel buttons at its
    right: Files, Changes and an always-shown **Jujutsu** (icons only when
    the bar is narrow). The open one has no fill, only bright text and a 2
    px pink (`ansi1`) line inset 9 px from its sides, level with the active
    tab's top edge. Before the tabs, a breadcrumb: for a space on another
    machine a 7 px dot in the machine's color, its name (muted) and `›`
    (dim); a `danger` machine is a solid pill in its color with `⚠` and its
    name instead. Then the space's name in the foreground color. Each tab
    ends with the key that selects it as dim text (`⌘1`…`⌘9`, from
    `keys.json`'s `tab.select:N`); before it, a split tab has a 12 px split
    icon and its pane count, in the same color. An unnamed shell tab is
    named after its folder: nothing at the space's root (its key tells it
    apart), the path below the root, else the folder with `~`. The active
    tab's `×` shows only while the pointer is on the tab. Inactive tabs are
    outlined in `border`, open at the bottom, 4 px apart, with dim labels
    and icons at 40%; the active tab is semibold and the only filled one,
    joining the terminal below, with a 1 px pink (`ansi1`) top edge that
    follows its rounded corners. A hovered inactive tab gets an orange
    (`ansi3`) top edge instead of its outline; the sides' 1 px becomes
    padding, so nothing moves. Tabs scrolled out of view show as a count at
    that end of the bar, which opens a list of them.
  - **The tab's panes** on the terminal background, 1 px apart. Only
    split panes are framed and get a 24 px header; a tab's only pane has
    neither. The focused split pane gets a 1 px `#51584e` frame, the others
    fade by 15% (`veil`).
  - **Side panel** (428 px, 280–900 px, hidden until a panel button is
    used): Files, Changes or Jujutsu, drawn without their own border.
  - An 8 px margin right of the panes and below the work area.

**Pane headers:** program icon, title, folder (`~` for that machine's home)
and git branch, on the terminal's own background. The focused pane's name
is in the foreground color, the others' dim. Only a pane on a `danger`
machine is marked here, with a tint and a `⚠` pill in the machine's
color; other machines are marked once, in the tab bar.

**Jujutsu panel** (`ax-jj`), top to bottom:

- A head with "Jujutsu", the tabs **Status** and **Log**, and the working
  copy's file count and `+added −removed` lines.
- **Status:** the working-copy change and its parents (change ID with its
  unique prefix in magenta, commit ID, bookmarks as green outlined pills,
  description), the changed files (20 px rows, status letter, folder dimmed,
  line counts; the shown file's row ends with an expand icon), and the
  selected file's diff in the terminal font, with
  added and removed lines tinted.
- **Log:** the `jj log` graph drawn with real lines and curves, 40
  revisions at a time ("Load more"), a revset field with the quick picks
  Default, Ancestors (`::@`) and All (`all()`). Pills mark the working
  copy, immutable, conflict, divergent, WIP (a subject starting with
  "WIP") and empty revisions (dim); a yellow "no description" pill marks a
  revision with changes but no description, a cyan `⌂ name` pill another
  workspace's working copy. Clicking a revision shows its IDs, author,
  date, full description, files and diffs.
- Outside a jj repository: the folder it checked and **Init jj**, which
  makes a colocated repository at the root of the Git repository the
  folder is in, or in the folder itself.
- At the bottom, the selected revision's group: its change ID with
  **New**, **Bookmark** and **Ask agent**, then a one-line description
  field with **Set** and **Describe…**. Below, the last operation with
  **Undo** (and **Redo** after an undo) and **Push → remote**. Every
  control there is 28 px high.

**Describe dialog** (`ax-jj-describe`): about 100 columns wide, the
revision's whole description in the terminal font, no wrapping, a guide
line after column 75, and a subject counter that turns orange past 50
and red past 72 characters.

**Diff dialog** (`ax-jj` again): 92% × 90% of the window, a header with
the change ID, the file and its place (`3/7`), at most 8 file rows, then
the file's diff as in the panel.

**Go to dialog** (`ax-picker`, `cmd-p`): a popup 640 px wide, 84 px below
the window's top (opened from the sidebar field: over the field, its top
left on the field's), with its own frame (14 px corners, 1 px `border`,
`popover` background, a large shadow). A search field, then one 48 px row
per pane, seven rows before the list scrolls, then a footer of keycaps
(↑ ↓ Navigate, ↩ Go, Esc Close, ⌘P ↩ Back and forth) on a faint wash.
Each row has the space's mark on the left, as the sidebar draws it (same
color; a dot, or the letter square with "letter" space marks), then two
lines:

- The pane's title: the name someone gave it; a shell's folder (`~` for
  that machine's home); else the program's own title when it tells more
  than its name (an agent's task, tmux's window); else the program's
  name.
- Below, 12 px and dim: the program's icon and name (a shell's icon
  alone, and no name when it's already the title), a server icon and the
  machine for a space on another machine (nothing for this computer),
  then the space (for a worktree space, its checkout's space first, with
  the sidebar's branch icon `⑂`) and, in a space with several tabs,
  `› tab N` or the tab's name.

On the right, a spinner for a working agent, a red "needs you" pill for
a blocked one, a green dot for a done one. The selected row has the
`selected` background, and its space mark a light ring. After the panes,
"New tab" (in the shown space) and "New space" (on the shown space's
machine), each with a `+` and where it goes.

**Theme** `ax-monokai`: Monokai colors on `#272822`, chrome `#1e1f1c`,
selected `#3e3d32`, working `#fd971f`, blocked `#f92672`, done `#a6e22e`.
As in AX-Monokai's VS Code theme, signal colors are thin lines and
badges, never fills: pink (`ansi1`, `#f92672`, also `blocked`) marks
where you are and what needs you, orange (`ansi3`, `#fd971f`) a hover.
They're taken from the theme, so another theme brings its own. It's the
Herdr build (`out/herdr-app.json`) of [AX-Monokai](https://github.com/alexbarton/ax-monokai), which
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
  The machine's header shows only what needs attention: "offline" (when
  Herdr is connected but the machine doesn't answer) and "N failed" are
  red pills; `disk N%` shows from the machine's levels (default 80%
  orange, red from 90%), `load N` once the load reaches the number of
  CPUs (red); a required reboot (`⟳`) and pending updates (`↑N`) are dim
  marks, as routine chores. Hovering the header shows all numbers. On
  the sidebar's rail, the machine icon gets a dot only when something is
  wrong (dim when disconnected, else orange or red), and its tooltip has
  the numbers.
- **Machine colors:** the sidebar's machine header and the tab bar's
  breadcrumb use the same color. A machine without an entry in
  `mods/ax-machines/machines.json` gets one from its `auto` list, picked
  by a hash of its name, so it's the same everywhere.
  `mods/ax-machines/machines.local.json` (optional) adds or overrides
  entries on one computer, merged per machine:
  `{ "db1": { "danger": true }, "backup": { "disk": [92, 97] } }`.
  `disk` is `[orange from, red from]` in percent; `disk` at the top of
  `machines.json` is the default (`[80, 90]` without it), which this
  computer always uses. Saving either file applies it at once. A
  `danger` machine keeps its own color, so several stay apart; the `⚠`
  marks it. Red is left out of the colors: it means trouble.
- **Folded sidebar:** on macOS the window buttons take the rail's top
  row, so the expand button is the first row below them.
- **Side panel:** a panel button shows that panel, or hides the side
  panel if it shows it already. The panel is remembered per space; a new
  space keeps the panel as the previous space had it.
- **Jujutsu panel:** follows the focused pane's folder, local or remote. Local
  repositories are watched, remote ones polled. Clicking a file shows its
  diff (again: hides it); `⏎`, a double-click or the expand icon opens it
  in the diff dialog, where `j` `k` switch files, `⇧J` `⇧K` and Space
  scroll, and `⏎` or `Esc` close it. Clicking a revision opens it; the
  arrow (or Log again) goes back.
  **Set** runs `jj describe -r <rev> -m`; a multi-line description locks
  the one-line field and opens the dialog instead. **New** runs `jj new`
  on the revision. **Bookmark** moves an existing local bookmark to it
  (`jj bookmark set`), preselecting the nearest one below; it doesn't
  create bookmarks or move them backwards. **Undo** is not offered while
  the last operation is a snapshot of file changes. **Push** runs
  `jj git push --dry-run` first and asks to confirm its output; the
  remote is jj's `git.push` setting, else `origin`. **Ask agent** starts
  Claude (else the first installed agent) in a new tab at the repo root
  with a task about the revision: review it, write its commit message,
  explain it or, if it has a conflict, solve that. Hovering a change or
  commit ID shows a copy icon after it; the footer says "Copied <id>" for
  2 seconds.
- **Go to:** opens on the pane you were in before, so `cmd-p`, `↩`
  goes back and forth. Then panes that need you (blocked, then done), the
  other panes you were in lately (newest first), the rest in sidebar
  order; the pane you're in isn't listed. Typing filters: every word must
  appear in the pane's machine ("this computer" or "local" for this one),
  space, tab name, title, program or folder; rows whose title matches
  come first, and the first row is selected. "New tab" stays only while
  the filter matches the shown space's name or machine. A filter naming
  machines shows "New space" for each of them instead, marked
  "connecting…" or "unavailable" when it isn't ready. When no pane
  matches, the other words name the new space: `prod notes` offers New
  space "notes" on the machine prod. ↑ ↓ move (round the ends), hovering
  selects, ↩ or a click goes there (zooming the pane first if another
  pane of its tab is zoomed), Esc closes.
- **Keys:** `cmd-p` opens Go to, and closes it while it's open. `cmd-shift-j` shows the Jujutsu panel and
  gives it the keyboard; inside, `cmd-shift-j` goes back to the pane.
  `cmd-alt-j`, `cmd-alt-f` and `cmd-alt-c` toggle the Jujutsu, Files and
  Changes panels without taking the keyboard. In the panel, `?` lists
  its keys: `1` `2` Status/Log, `j` `k` or arrows to move, `⏎` to open
  (a revision, or the shown file's diff in the dialog),
  `d` set, `⇧D` describe…, `n` new, `u` `⇧U` undo/redo, `b` bookmark,
  `y` `⇧Y` copy change/commit ID, `p` push, `a` ask an agent, `/`
  revset, `r` refresh, `⎋` back, then to the terminal. In the dialog,
  `⌘⏎` saves and `Esc` cancels. `cmd-w` and `cmd-shift-w` close any
  dialog or popup that has the keyboard, rather than the tab or pane
  behind it.
- **Palette:** "New worktree…", "Open worktree…" (the shipped dialog),
  and "New JJ workspace…", "Open JJ workspace…", "Remove JJ workspace…"
  (`ax-jj-workspace`). New runs `jj workspace add` into
  `<worktrees.directory>/<repo>/<name>` and opens a space there; Open
  lists the repo's workspaces; Remove closes the shown space and runs
  `jj workspace remove` from the main workspace. "Move tab to space…"
  (`ax-move-tab`) lists the other spaces on the tab's machine and "New
  space"; typing filters them and names a new one. The tab moves there
  with its programs running and is shown. Split panes end up side by
  side, pane names are lost, and mod panes stay in the old tab.
- **A space ends:** when the shown space ends, the one above it in the
  sidebar is shown, not the next one (Herdr's own choice), unless only
  the next one is on the same machine.
- **Space menu:** in a jj repository the sidebar's space menu offers New
  and Open JJ workspace (and Remove JJ workspace in a secondary
  workspace) instead of the worktree items.
- **+ menu** (tab bar): Terminal, the agents, then New space and, in a
  jj repository (the focused pane's folder), New and Open JJ workspace
  instead of New and Open worktree. Those two rows stay empty until the
  check is done, so they never swap while you look. `cmd-shift-t` opens
  it in the middle of the window (again: closes it); Terminal is chosen
  at first, `↑` `↓` or `k` `j` choose a row, `⏎` runs it, `1`–`9` start
  an agent, `Esc` closes.
- **New spaces start at home:** every New space (the sidebar's `+` and
  machine rows, the + menu, Go to, `cmd-n` on the shown space's machine,
  `cmd-shift-n` on this computer) opens the space in its machine's home
  folder, not where the focused terminal is. New tabs still start in the
  focused terminal's folder.
- **Settings > Look** offers the shipped layout's options: pane gaps
  (off, 4, 8, 12), sidebar button (rail or hide), space marks (color or
  letter) and helpers (shown or folded).

## Built from

- **Layout** `layouts/AX-Herdr.json`, cloned from `main` 0.1.20: `root`
  row (`chrome`, own title bar, traffic lights at 12, 16;
  `terminal_padding` `[6, 4]`; the tab block's pane focus line
  `#51584e`) → `sidebar` column (`sidebar-top`,
  `sidebar-lists` column with `spaces` and `agents`, `sidebar-footer`) and
  `work` column (`tabs`, `work-body` row with the `sheet` row of `main`
  (the tab block) and `panel` column with the `panel-body` stack of
  `files`, `changes` and `jj`, then `work-bottom`). Three floating blocks,
  `badge` (`ax-badge`), `machines` (`ax-machines`) and `fleet`
  (`ax-fleet`), render an empty `div()` and so never show. Its preview is
  `layouts/AX-Herdr.svg`.
- **Theme** `themes/ax-monokai.json`, generated by `make` in
  [alexbarton/ax-monokai](https://github.com/alexbarton/ax-monokai) as `out/herdr-app.json`.
- **Mods:**
  - `ax-side` (clone of `sheet-side`), props `part`: `top`, `spaces`,
    `agents`, `foot`. `spaces.js` adds `jjInfo()`, which runs one
    `jj log --ignore-working-copy` per detached-HEAD repository (or one
    whose HEAD is under `refs/jj/`, before its first commit), and
    publishes which space is a worktree of which as shared
    `space.parents` (in `ordered()`); `agents.js` gives the focused
    agent the `background` fill instead of `selected`; `spaces.js`'s
    `needsBadge()` (from `agents()`) and `tabCount()` end each space row,
    and the selected row gets the pink bar; `main.js` draws the Agents
    heading's badge; `menus.js` offers
    the JJ workspace items where `jj root` succeeds; `sidebar.js` has
    `newSpace(machine)`, which runs `space.new {machine, folder}` with
    `home()` here or the machine's `home` from `ax-machines.table`
    there (no folder while that is unknown), used by every
    New space in the sidebar and by the commands `ax-side.new-space` and
    `ax-side.new-local-space` (a `nextCommand()` loop in the `spaces`
    copy); `main.js` moves the
    rail's expand button to the top (`railToggleBelow()`). `fleet.js`
    draws the machine headers' additions (name color, `⚠`, Fleet's marks
    and tooltip, the rail's dot); `grouped()` in `spaces.js` calls it in
    lines marked `AX`, and drops the shipped "New space there" row and
    green connected dot.
  - `ax-tabs` (clone of `sheet-tabs`), props `panels` (`files`,
    `changes`, `jj`): wins over the shared `workspace.panels`; Jujutsu is
    always offered, last. Commands `ax-tabs.jj`, `ax-tabs.toggle-jj`,
    `-files`, `-changes`, and the palette entries in its `mod.json`.
    `move.js` moves a tab: `terminal.park` for each terminal, wait until
    its `herdr.space` label is gone, then `hc label` with the target
    `herdr.space` and a new `herdr.tab` (an unknown space ID makes a new
    space). The `ax-move-tab` dialog passes its choice in shared
    `ax-tabs.move` and runs `ax-tabs.move-tab-go`, as a move inside the
    dialog would stop when it closes.
    `spaceAbove()`, run on every render, compares `spaces()` with the last
    render's: if the shown space is gone and Herdr went on to the next
    one, it selects the one above. It does nothing while the gone space's
    machine isn't `ready` in `machines()`: that space hasn't ended.
    Adds `breadcrumb()`, `tabName()` (with `shellPlace()`; the space's
    root is `git rev-parse --show-toplevel` of its first pane's folder,
    asked once per folder) and `paneCount()` (from `panes()`, with the
    shipped `mods/pane/split-right.svg`). `signal()` takes pink and orange
    from the theme's `ansi1` and `ansi3`. Its
    `keepRecent()`, run on every render, keeps the panes you were in
    (newest first, up to 30) in shared `ax-tabs.recent` for Go to; a pane
    of a machine whose layout hasn't loaded yet (ids `<machine>/<pane>`)
    stays in it. The list of tabs scrolled out of view is `ax-tabs`
    opened as a popup of itself.
  - `ax-picker`, the Go to dialog, opened with `mod.open`: a popup
    (`frame: "none"`) that draws its own frame. Reads `panes()`,
    `spaces()`, `machines()`, `focused()` and the shared `space.colors`
    (assigned by `ax-side`; the picker only reads them),
    `space.parents` and `ax-tabs.recent`; runs `pane.zoom`, `pane.focus`,
    `tab.new` and `space.new {machine, name, folder}` (the machine's home,
    as `ax-side`'s `newSpace()`). `list.js` draws the rows
    absolutely placed in a clipped strip that keeps the selected row in
    view.
  - `ax-machines`: publishes shared `ax-machines.table`, `{ color, label,
    danger, home, disk }` for every machine in `machines()` and in its
    files, plus `""` for this computer with only `disk`;
    asks each machine's `$HOME` once it's reachable (`exec ... { on }`).
  - `ax-pane` (clone of `sheet-pane`): the pane header; machine marks and
    homes from `ax-machines.table`.
  - `ax-fleet`: runs `probe.sh` (POSIX `sh`, Linux and macOS) on each
    machine with `exec("sh", ["-c", ...], { on })` and publishes shared
    `ax-fleet.status`: per machine `{ marks, worst, tip }`, marks as
    `{ text, level, kind }` with kind `pill`, `text` or `quiet`. Disk
    levels from `ax-machines.table`.
  - `ax-new-menu` (clone of `new-menu`), opened by `ax-tabs`' `+`:
    `init()` runs `jj --ignore-working-copy root` in the focused pane's
    folder; the JJ rows run `ax-tabs.jj-workspace-new` and `-open`, New
    space runs `ax-side.new-space`. `row()` collects the enabled rows'
    actions in render order for the arrow keys (`this.sel`, 0 at first).
    Changed lines are marked `AX`.
  - `ax-badge`: `setBadge()` from `agents()`.
  - `ax-jj`, `ax-jj-describe` (dialog), `ax-jj-workspace` (dialog): run
    `jj` with `exec`; the dialog sets shared `ax-jj.described` and
    `ax-jj.editorClosed`. The diff dialog is `ax-jj` opened with
    `props.diff`, so it reuses the panel's diff code.
- **Shipped mods used:** `files`, `changes`, `worktree`, `menu`,
  `machine-add`, `agents`, and icons from `workspace-chrome`
  and `pane`.
- **Keys** in `keys.json`: the `ax-tabs.*` bindings, `cmd-p`
  (`mod.open:ax-picker`), `cmd-shift-t` (`mod.open:ax-new-menu`),
  `cmd-n` (`ax-side.new-space`), `cmd-shift-n`
  (`ax-side.new-local-space`) and the `mod:ax-jj` section; for the
  dialogs and popups (`ax-jj-describe`, `ax-jj-workspace`, `ax-move-tab`,
  `ax-picker`, `ax-new-menu`, and the shipped `confirm`, `help`, `machine-add`,
  `menu`, `prompt`, `worktree`), a `mod:<name>` section each that maps
  `cmd-w` and `cmd-shift-w` to `overlay.close`.
  A key in a `mod:<name>` section applies only while that mod has the
  keyboard, so these never change keys elsewhere.

## Watch out

- **It runs programs:** `ax-fleet` runs `probe.sh` on every machine
  Herdr knows (`df`, `uptime`, `nproc` or `sysctl`, `systemctl`,
  `apt list --upgradable` or `brew outdated`, both from local package
  data), `ax-machines` runs `sh` there for `$HOME`, `ax-side` and
  `ax-jj` run `jj` and `git`, `ax-tabs` runs `git rev-parse`, `ax-jj`
  pushes with `jj git push` (after a dry run you
  confirm) and starts agents. No mod calls `fetch`; besides the
  repositories (and their `.jj/repo` link), they read only files in
  Herdr's home (`settings.json`, `probe.sh`, `machines.json`,
  `machines.local.json`).
- Needs `jj` on every machine whose repositories you open; without it the
  Jujutsu panel and the sidebar's `jj` state stay empty, Git repos are fine.
- Mods can't import each other's files, so `ax-machines` publishes the
  machine table and `ax-fleet` its findings as shared state; `ax-tabs`,
  `ax-pane`, `ax-side` and `ax-fleet` only read them. Until then, a
  remote space's breadcrumb shows its name only, machine names in the
  sidebar are dim, and headers show no marks.
- A mod only runs while its block is shown; a hidden block never starts.
  `ax-badge`, `ax-machines` and `ax-fleet` therefore float and render
  an empty `div()`.
- GPUI allows one `.tooltip()` per element: the rail's machine tooltip
  (Fleet's numbers, or Herdr's own for a login or a disconnected
  machine) is chosen inside the shipped call, not set a second time.
- Machine headers exist only once another machine is known (shipped
  behavior): with this computer alone, its Fleet marks don't show.
- An element removed under the pointer never reports that it was left:
  `ax-jj` drops its hover state whenever the view changes, or copy icons
  stick.
- `ax-jj`'s diff rows assume the terminal font's line height of 1.2 em
  (`TERMINAL_LINE`); adjust it for a font with other metrics.
- WIP commits get a pill but aren't refused by the panel: set jj's
  `git.private-commits = 'subject(glob:"WIP*")'` for that.
- `space.new` without a folder starts in the focused terminal's folder,
  and neither `"~"` (not expanded: the shell fails to start) nor `""`
  (starts in `/`) means home: pass the home path itself.
- `cmd-n`, `cmd-shift-n` and the + menu's New space go through
  `ax-side`'s `spaces` copy, so they do nothing while the sidebar is
  hidden (folded to the rail is fine).
- A tab can't move to a space on another machine. If a move fails halfway,
  its terminals keep running, possibly without a pane: `hc ls` lists them
  and `terminal.keep` brings one back.
- The worktree palette entries only work while `ax-tabs` is shown, and
  so does Go to's recent order: in another layout `cmd-p` lists the panes
  in sidebar order.
- Go to takes a filter word as a machine when it's part of a machine's
  name, so with a machine `db1` the word `db` picks it rather than
  naming a new space.
- Go to's emoji pattern for space marks is a copy of `ax-side`'s; keep
  them alike, or a space named with an emoji gets different marks.
- Shipped `main` updates don't reach this clone; compare with the new
  `main`, `sheet-tabs`, `sheet-pane` and `sheet-side` after a Herdr update.
- The keys are macOS keys (`cmd-…`); on Linux, rebind them.

## Done when

- `herdr-app check` passes for each of the ten mods.
- `layout.switch {"name": "AX-Herdr"}` shows the sidebar with Spaces,
  Agents and the footer, and `herdr-app status` lists no errors.
- A space on another machine shows a dot and the machine's name before
  the tabs; the same machine's header in Spaces has its name in that
  color.
- Splitting a pane gives both panes a header and the tab a split icon
  with `2`;
  closing one removes them. A space with two tabs shows `2` in the
  sidebar.
- With another machine added, a machine whose disk is at least 80% full
  shows `disk N%` after its name in its Spaces header within 30 seconds;
  a healthy one shows only its name. A `danger` machine shows a red `⚠`
  after its name, which keeps its own color, as does its tab bar pill.
- An agent that becomes blocked puts "1" on the Dock icon and a pink
  `1` badge on its space's row.
- The active tab has a pink top edge; hovering another tab gives it an
  orange one without moving any tab.
- A space in a Jujutsu repository shows `@`'s change ID, and `●` once
  its working copy has changes.
- The Jujutsu button opens the panel and gets a pink line;
  `cmd-shift-j` focuses it and back; the log shows the graph; Describe…
  opens the dialog, and saving updates the panel.
- On the Status tab, `⏎` opens the shown file's diff in a large dialog;
  `Esc` closes it and the panel has the keyboard again.
- With the Describe dialog or the worktree dialog open, `cmd-w` closes
  only the dialog; the tab behind it stays.
- "Move tab to space…" moves the shown tab to the chosen space, and its
  program keeps running.
- Closing the middle one of three spaces on this computer, while it's
  shown, shows the one above it.
- In this repository the + menu shows New and Open JJ workspace; in a
  plain git repository New and Open worktree. `cmd-shift-t` then `⏎`
  opens a new terminal tab; `↓` moves the choice and skips agents that
  aren't installed. `cmd-n` opens a space
  whose terminal is in `~`, from any folder.
- `cmd-p`, `↩` goes to the pane you were in before; doing it again comes
  back. A space on another machine shows its machine on its panes' rows;
  typing that machine's name leaves only its panes and a "New space" on
  it.
