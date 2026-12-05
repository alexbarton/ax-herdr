// Dock badge: the number of agents waiting for the person (blocked, or done
// while they weren't looking). It draws nothing: the layout floats it, and a
// floating block that renders an empty div() doesn't show.

import { View, div } from "gpui-kit";
import { agents, checking, setBadge } from "herdr";

export default class Badge extends View {
  init(_props, cx) {
    this.badge = undefined;
    if (checking()) return;
    // render() doesn't run while the window isn't drawn (another macOS
    // Space, minimized), but timers do: keep the badge current then.
    cx.timer.every(2000, () => this.update());
  }

  // Set only on change, not on every render.
  update() {
    const waiting = agents().filter((a) => a.status === "blocked" || a.status === "done").length;
    const text = waiting > 0 ? String(waiting) : null;
    if (text === this.badge || checking()) return;
    this.badge = text;
    setBadge(text);
  }

  async close() {
    setBadge(null);
  }

  render() {
    this.update();
    return div();
  }
}
