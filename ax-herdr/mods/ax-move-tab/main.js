// "Move tab to space…" dialog: { tab }. Lists the spaces on the tab's
// machine (a terminal can't leave it), filtered, then "New space", named after
// the filter text. ax-tabs does the move (its move.js).

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, ScrollHandle } from "gpui-base";
import { run, props, closeOverlay, theme, spaces, setShared } from "herdr";

export default class MoveTab extends View {
  init(_props, cx) {
    this.text = "";
    this.at = 0;
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ value: "", placeholder: "filter spaces, or name a new one" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.at = 0; cx.notify(); });
    this.input.on("submit", () => this.go(this.rows()[this.at]));
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.input.focus();
  }

  from() {
    return spaces().find((s) => s.tabs.some((c) => c.id === props()?.tab));
  }

  rows() {
    const from = this.from(), f = this.text.trim().toLowerCase();
    if (!from) return [];
    return [...spaces().filter((s) => s.id !== from.id && s.machine === from.machine && s.name.toLowerCase().includes(f)), null];
  }

  // A space, or null for a new one.
  go(s) {
    if (s === undefined || this.gone) return;
    this.gone = true;
    setShared("ax-tabs.move", { id: props().tab, to: s?.id ?? null, name: this.text.trim() });
    closeOverlay(props().overlay);
    run("ax-tabs.move-tab-go");
  }

  key(e, cx) {
    const n = this.rows().length;
    if (e.key === "escape") return closeOverlay(props().overlay);
    if ((e.key !== "down" && e.key !== "up") || !n) return;
    this.at = (this.at + (e.key === "down" ? 1 : n - 1)) % n;
    this.scroll.scroll_to_item(this.at);
    cx.stop_propagation();
    cx.notify();
  }

  render() {
    const t = theme(), from = this.from(), tab = from?.tabs.find((c) => c.id === props()?.tab);
    const name = this.text.trim();
    const row = (s, i) => h_flex().id(`space-${i}`).flex_none().h(32).px(10).gap(8).items_center().rounded(7).cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.selected))
      .when(i !== this.at, (el) => el.hover((h) => h.bg(t.hover)))
      .on_click(() => this.go(s))
      .child(div().flex_1().min_w(0).truncate().text_color(s ? t.foreground : t.accent)
        .child(s ? s.name : name ? `New space “${name}”` : "New space"))
      .when(Boolean(s), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim)
        .child(`${s.tabs.length} ${s.tabs.length === 1 ? "tab" : "tabs"}`)));
    return v_flex().id("move-tab").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().p(16).gap(10).bg(t.popover).text_size(13)
      .child(div().truncate().font_semibold().text_color(t.foreground)
        .child(tab ? `Move tab “${tab.name}” of ${from.name} to…` : "The tab is gone."))
      .child(Input.new(this.input).h(32).px(10).items_center().rounded(6).border(1)
        .border_color(t.accent).bg(t.background).text_color(t.foreground))
      .child(div().relative().flex_1().min_h(0)
        .child(v_flex().id("move-list").size_full().overflow_y_scroll().track_scroll(this.scroll).children(this.rows().map(row)))
        .child(Scrollbar.vertical("move-list").absolute().inset_0()))
      .child(h_flex().justify_end().text_size(11).text_color(t.dim).child("↑↓ choose · ↵ move · esc cancel"));
  }
}
