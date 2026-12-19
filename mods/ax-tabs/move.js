// AX: "Move tab to space…": Herdr has no command for it, so this takes the
// tab's terminals out of their panes (terminal.park, they keep running) and
// labels them into a new tab of the target space, side by side. It runs in
// the tab bar, not in the dialog: closing a dialog would stop it halfway.

import { spaces, panes, terminals, run, hc } from "herdr";

const uid = (prefix) => prefix + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

async function until(cx, what, test) {
  for (let i = 0; i < 100; i++) {
    if (test()) return;
    await cx.sleep(50);
  }
  throw new Error(`Timed out: ${what}.`);
}

// Moves tab `id` to space `to`, or to a new space called `name` ("": Herdr's
// own name) without one, and shows it there. Mod panes stay behind.
export async function moveTab({ id, to, name }, cx) {
  const from = spaces().find((s) => s.tabs.some((t) => t.id === id));
  const tab = from?.tabs.find((t) => t.id === id);
  const moving = panes().filter((p) => p.tab === id && p.terminal).map((p) => p.terminal);
  if (!moving.length) throw new Error("The tab has no terminal to move.");
  // Labels use the machine's own IDs; an unknown one makes a new space or tab.
  const prefix = from.machine ? `${from.machine}/` : "";
  const space = to ?? prefix + uid("sp"), dest = prefix + uid("tb");
  const labels = [`herdr.space=${space.slice(prefix.length)}`, `herdr.tab=${dest.slice(prefix.length)}`];

  for (const terminal of moving) run("terminal.park", { terminal });
  // Parking ends in the background and drops the labels: set them after that.
  await until(cx, "the terminals are still in the old tab", () =>
    !terminals().some((t) => moving.includes(t.address) && t.labels?.["herdr.space"]));
  // One that fails (its program just ended, say) must not keep the others from
  // getting their panes back: report it at the end.
  const moved = [], failed = [];
  for (const terminal of moving) {
    try {
      const r = await hc(["label", terminal, ...labels]);
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
      moved.push(terminal);
    } catch (error) { failed.push(`${terminal}: ${error?.message ?? error}`); }
  }
  const failure = `Not moved, without a pane if still running: ${failed.join("; ")}`;
  if (!moved.length) throw new Error(failure);
  await until(cx, "the terminals didn't show up in the space", () =>
    moved.every((m) => panes().some((p) => p.terminal === m && p.tab === dest)));
  if (!to && name) run("space.rename", { id: space, name });
  if (tab.named) run("tab.rename", { id: dest, name: tab.name });
  run("tab.select", { id: dest });
  if (failed.length) throw new Error(failure);
}
