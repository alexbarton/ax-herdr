// AX: what the machine headers show beyond the shipped ones: the machine's
// color on its name (a danger machine's own one too, so several stay apart),
// a red warning sign after a danger machine's name, and what ax-fleet found
// that needs attention (shared "ax-fleet.status"), with all of its numbers
// as the header's tooltip. Colors and which machines are danger ones come
// from ax-machines (shared "ax-machines.table"). Kept out of spaces.js so
// the shipped code changes only in lines marked AX.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared } from "herdr";

const spec = (m) => (m ? shared("ax-machines.table")?.[m] : null);
const status = (m) => shared("ax-fleet.status")?.[m ?? ""];

// The name's color: the machine's, as in the tab bar; none for this
// computer and while the machine isn't connected (dim, as shipped). The icon
// stays dim: colored, it sat right above the spaces' colored marks and read
// as one more of them.
export function nameColor(t, m, connected) {
  const c = connected ? spec(m)?.color : null;
  return c?.startsWith("#") ? c : t[c] ?? null;
}

// A warning sign after the name, so all names stay in line.
export function attention(t, m) {
  if (!spec(m)?.danger) return null;
  return div().id(`machine-danger-${m}`).flex_none().text_color(t.blocked)
    .tooltip(`${spec(m).label ?? m}: careful, a danger machine`).child("⚠");
}

// The marks after the name, in the header's 11 px: red pills for trouble,
// colored text for a full disk or a high load, dim marks for routine chores.
// "offline" only while the header doesn't say so itself (Herdr is
// connected, the probe failed).
export function fleetMarks(t, m, connected) {
  const marks = (status(m)?.marks ?? []).filter((w) => connected || w.text !== "offline");
  if (!marks.length) return null;
  return h_flex().flex_none().gap(5).items_center().children(marks.map((w) =>
    w.kind === "pill"
      ? div().flex_none().px(5).h(16).flex().items_center().rounded(5).bg(t[w.level] + "26")
        .font_semibold().text_color(t[w.level]).child(w.text)
      : div().flex_none()
        .text_color(w.kind === "quiet" ? t.dim : t[w.level]).child(w.text)));
}

export function fleetTip(m) {
  return status(m)?.tip ?? null;
}

// The rail's badge on the machine icon: only when something is wrong.
export function railBadge(t, m, connected) {
  if (!connected) return m ? t.dim : null;
  const worst = status(m)?.worst;
  return worst ? t[worst] : null;
}
