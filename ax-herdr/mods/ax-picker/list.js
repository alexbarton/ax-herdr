// The picker's list: fixed-height rows in a clipped strip that keeps the
// selected row in view (after the T3 picker's list.js).
import { div } from "gpui-kit";
import { settings } from "herdr";

const zoom = () => Number(settings()?.zoom) || 1;

// ↑/↓, round the ends. The row to move to, or -1 for any other key.
export function step(e, at, n) {
  if (!n || (e.key !== "down" && e.key !== "up")) return -1;
  return e.key === "down" ? (at + 1) % n : (at <= 0 ? n : at) - 1;
}

// `count` rows of `row` px in `height` px; `at` the selected row, scrolled
// into view unless it's the one under the pointer. `wheeled(keep, cx)` moves
// the selection to a row still in view after a wheel, or the next frame would
// scroll back to it.
export function scrollList(view, id, { count, row, at = -1, height, draw, wheeled }) {
  const max = Math.max(0, count * row - height);
  let top = Math.max(0, Math.min(view.scrollTop ?? 0, max));
  const pointed = view.pointerY === undefined ? -1 : Math.floor((view.pointerY + top) / row);
  if (at >= 0 && at < count && at !== pointed) top = Math.max(0, Math.min(top, at * row, max), (at + 1) * row - height);
  view.scrollTop = top;
  const first = Math.floor(top / row), end = Math.min(count, Math.ceil((top + height) / row));
  const rows = [];
  for (let i = first; i < end; i++) rows.push(draw(i).absolute().left(0).right(0).top(i * row - top));
  return div().id(id).relative().overflow_hidden().flex_none().h(height)
    .on_mouse_move((e) => { view.pointerY = e.local_position.y / zoom(); })
    .on_hover((on) => { if (!on) view.pointerY = undefined; })
    .on_scroll_wheel((e, cx) => {
      // Herdr hands a wheel to what's under a popup too.
      cx.stop_propagation();
      const from = view.scrollTop, next = Math.max(0, Math.min(from - e.delta.y / zoom(), max));
      if (next === from) return;
      view.scrollTop = next;
      wheeled(Math.min(Math.max(at, Math.ceil(next / row)), Math.floor((next + height) / row) - 1), cx);
      cx.notify();
    })
    .children(rows);
}
