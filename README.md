# AX-Herdr

A layout for the [Herdr](https://herdr.dev) desktop app, made for working
in [Jujutsu](https://jj-vcs.github.io/jj/) repositories and colored with
[AX-Monokai](https://github.com/alexbarton/ax-monokai): a JJ side panel
for the focused repository, `jj` state in the spaces sidebar,
machine-colored panes and a fleet panel with every machine's health, all
on Herdr's own sheet design.

![AX-Herdr](ax-herdr/preview.png)

With one local terminal and the side panel closed, it's just the theme:

![AX-Herdr with a single local terminal](calm.png)

See [`ax-herdr/RECIPE.md`](ax-herdr/RECIPE.md) for what it shows, how it
behaves and how it's built.

## Install

Ask the coding agent in Herdr to add it:

```text
Add the layout herdr.dev/layouts/alexbarton/ax-herdr
```

Or by hand, with Herdr running:

1. Copy `ax-herdr/layouts/*`, `ax-herdr/themes/*` and `ax-herdr/mods/*`
   into the same folders of `~/.config/herdr-app`. Don't overwrite
   anything there: rename on a name clash.
2. Merge `ax-herdr/keys.json` into your `~/.config/herdr-app/keys.json`.
3. Run `herdr-app check ~/.config/herdr-app/mods/<name>` for each mod.
4. Switch to it: `herdr-app do layout.switch '{"name":"AX-Herdr"}'`.
   `ctrl-shift-l` switches back.

Before adding it, know that it runs programs on your machines: the fleet
panel runs `ax-herdr/mods/ax-fleet/probe.sh` on every machine Herdr knows,
and the JJ panel runs `jj` (including `jj git push`, after you confirm a
dry run) and can start agents. See "Watch out" in the recipe.

To color your machines, edit `mods/ax-pane/machines.js`, or put
per-computer entries in `mods/ax-pane/machines.local.json`.

## Theme

The layout brings its colors: `themes/ax-monokai.json` is the Herdr build
of [AX-Monokai](https://github.com/alexbarton/ax-monokai), a Monokai color scheme with matching
themes for terminals (Ghostty, Kitty, foot, iTerm2), VS Code and more.
Build it from there for a newer version; see its
[Herdr app](https://github.com/alexbarton/ax-monokai#herdr-app) section.

## Requirements

- Herdr 0.1.20 or later, on macOS (the keys use `cmd`; rebind them on
  Linux).
- [Jujutsu](https://jj-vcs.github.io/jj/) (`jj`) for the JJ panel and the
  sidebar's `jj` state; Git repositories work without it.

## License

MIT, see [`LICENSE`](LICENSE).
