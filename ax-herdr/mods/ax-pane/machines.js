// How each machine's panes are marked in their header (and in ax-fleet).
// Keys are machine names from `hc machine ls`; this computer gets no mark.
//
//   color:  a theme color name ("ansi4", "accent", ...) or "#rrggbb"
//   label:  text of the pill (default: the machine name)
//   danger: true marks a machine to be careful on (production): the header
//           turns red-tinted and the pill gets a warning sign
//
// A machine without an entry gets a color from AUTO, picked by its name, so
// it is the same on every computer. machines.local.json next to this file
// (not tracked, one per computer) adds or overrides entries, e.g. at work:
//   { "db1": { "danger": true }, "build": { "color": "ansi14" } }
// Red (ansi1, ansi9) is left out on purpose: it is the "blocked" color, and
// `danger` uses it.

export const MACHINES = {
  // A production server: a red header and a warning sign.
  // prod: { color: "ansi11", label: "PROD", danger: true },
};

export const AUTO = ["ansi12", "ansi10", "ansi13", "ansi11", "ansi14"];
