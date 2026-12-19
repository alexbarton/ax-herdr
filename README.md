# AX-Herdr

**See every repository's `jj` state and every machine's health at a
glance.** AX-Herdr is a calm layout for the [Herdr](https://herdr.dev)
desktop app, made for working in
[Jujutsu](https://jj-vcs.github.io/jj/) repositories on many machines,
in [AX-Monokai](https://github.com/alexbarton/ax-monokai) colors.

![AX-Herdr](preview.png)

To get it, ask the coding agent in Herdr:

```text
Add the layout herdr.dev/layouts/alexbarton/ax-herdr
```

It runs programs on your machines, so read [Install](#install) first. It
also has the steps to add it by hand.

## Features

- **Jujutsu panel:** log, status and diffs of the focused repository,
  local or remote. Create, describe, bookmark, undo and push from there,
  or ask an agent to review a change or solve its conflicts.
- **`jj` state for every space:** the sidebar shows the change ID,
  unpushed commits and conflicts instead of "(detached)".
- **Go to** (`⌘P`): find any pane on any machine by typing; `⌘P` `⏎`
  goes back and forth between the last two.
- **Machine health:** full disks, high load, failed systemd units,
  pending updates and reboots show up in the sidebar. A healthy machine
  shows only its name.
- **Danger machines:** mark production servers, and a `⚠` warns you in
  the sidebar, the tab bar and the pane headers.
- **JJ workspaces:** create, open and remove them, each in its own space.
- **Move tab to space…:** move a tab to another space on its machine
  while its programs keep running.

The sidebar, with a conflict and an unpushed commit in one space, a disk
filling up on `build`, and `prod` marked as a danger machine:

![Spaces on three machines in the sidebar](assets/sidebar.png)

The Jujutsu panel's actions for the selected change:

![Buttons to create, describe, bookmark, undo and push](assets/jj-actions.png)

Go to lists the pane you were in before first, then the ones that need
you:

![The Go to dialog with panes on three machines](assets/go-to.png)

With one local terminal and the side panel closed, it's just the theme:

![AX-Herdr with a single local terminal](assets/calm.png)

See [`RECIPE.md`](RECIPE.md) for what it shows, how it behaves and how
it's built.

## Install

Before adding it, know that it runs programs on your machines: Fleet
runs `mods/ax-fleet/probe.sh` on every machine Herdr knows, and the JJ
panel runs `jj` (including `jj git push`, after you confirm a dry run)
and can start agents. See "Watch out" in the recipe.

The easy way is to ask the coding agent in Herdr, as shown at the top.
Or add it by hand, with Herdr running:

1. Copy `layouts/*`, `themes/*` and `mods/*` into the same folders of
   `~/.config/herdr-app`. Don't overwrite anything there: rename on a
   name clash.
2. Merge `keys.json` into your `~/.config/herdr-app/keys.json`.
3. Run `herdr-app check ~/.config/herdr-app/mods/<name>` for each mod.
4. Switch to it: `herdr-app do layout.switch '{"name":"AX-Herdr"}'`.
   `ctrl-shift-l` switches back.

To color your machines, put per-computer entries in
`mods/ax-machines/machines.local.json`, e.g.
`{ "db1": { "danger": true }, "backup": { "disk": [92, 97] } }`;
`mods/ax-machines/machines.json` holds the defaults.

## Update

Herdr doesn't update layouts added from herdr.dev: fetch this repository
again and replace the files. Ask the coding agent in Herdr:

```text
Update the layout herdr.dev/layouts/alexbarton/ax-herdr: replace my
AX-Herdr layout, ax-monokai theme and ax-* mods with the new ones, keep
mods/ax-machines/machines.local.json, and merge the new keys.json.
```

Or by hand:

1. Replace `layouts/AX-Herdr.json`, `layouts/AX-Herdr.svg` and
   `themes/ax-monokai.json` with the new ones.
2. Replace each `mods/ax-*` folder as a whole, so that files removed
   upstream go too. Keep `mods/ax-machines/machines.local.json`.
3. Merge `keys.json` into yours again: new keys only arrive this way.
4. Run `herdr-app check` for each mod.

Sizes, folds and options you set in the window are kept. Changes made in
the files themselves are lost, so put your machine colors in
`machines.local.json`, not `machines.json`. See the
[commit log](https://github.com/alexbarton/ax-herdr/commits/main) for
what changed.

## Theme

The layout brings its colors: `themes/ax-monokai.json` is the Herdr build
of [AX-Monokai](https://github.com/alexbarton/ax-monokai), a Monokai color scheme with matching
themes for terminals (Ghostty, Kitty, foot, iTerm2), VS Code and more.
Build it from there for a newer version; see its
[Herdr app](https://github.com/alexbarton/ax-monokai#herdr-app) section.

## Requirements

- Herdr 0.1.21 or later, on macOS (the keys use `cmd`; rebind them on
  Linux).
- [Jujutsu](https://jj-vcs.github.io/jj/) (`jj`) for the JJ panel and the
  sidebar's `jj` state; Git repositories work without it.

## License

MIT, see [`LICENSE`](LICENSE).
