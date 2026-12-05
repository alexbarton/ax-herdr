import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { props, exec, theme, settings, closeOverlay, setShared, checking } from "herdr";

// The JJ panel's description editor, as a dialog wide enough for a commit
// message: no wrapping, and a guide line where lines should be wrapped.
//
// props: { root, on, id, change, prefix, overlay }: the repository root and
// its machine, the revision (change ID, or commit ID if divergent), and the
// change ID with its unique prefix length for the title.
//
// After saving it sets shared "ax-jj.described", so the panel reloads at
// once; closing sets "ax-jj.editorClosed", so the panel takes the keyboard back.

const GUIDE = 75; // Wrap body lines before this column.
const BASE = ["--color", "never", "--no-pager"];
const PAD = 12; // The text's inset in its frame, left and right.

const mono = () => settings().font_family ?? "JetBrains Mono";
const fontSize = () => Number(settings().font_size) || 13;
// A first guess at a character's width until it's measured: a mod can't
// read font metrics, so render() measures 100 characters of the font.
const guessWidth = () => fontSize() * 0.62;

export default class JjDescribe extends View {
  init(p, cx) {
    this.p = p ?? props() ?? {};
    this.loading = true;
    this.saving = false;
    this.error = null;
    // Without the current description, saving would replace text never seen.
    this.unread = false;
    this.original = "";
    this.editor = TextareaState.new({ placeholder: "Subject line\n\nBody", rows: 14 });
    this.editor.set_soft_wrap(false);
    this.editor.on("change", (_e, cx) => {
      // The text before the latest change, to undo Cmd-Enter's newline.
      this.before = this.now; this.now = this.editor.value();
      const lines = this.now.split("\n");
      const shape = `${lines[0].length}/${Boolean(lines[1]?.trim())}/${lines.some(l => l.length > GUIDE)}`;
      if (shape !== this.shape) { this.shape = shape; cx.notify(); }
    });
    this.editor.on("submit", (e, cx) => { if (e.secondary) this.save(cx); });
    if (checking()) { this.loading = false; return; }
    cx.spawn(async (cx) => {
      try {
        const r = await exec("jj", [...BASE, "--ignore-working-copy", "log", "--no-graph", "-r", this.p.id, "-T", "description"],
          { cwd: this.p.root, on: this.p.on ?? null });
        if (r.code !== 0) throw new Error(r.stderr.trim());
        this.original = r.stdout.replace(/\s+$/, "");
        this.editor.set_value(this.original);
        this.before = this.now = this.original;
      } catch (e) {
        this.error = `Cannot read the description: ${e.message ?? e}`;
        this.unread = true;
      } finally {
        this.loading = false;
        this.editor.focus();
        cx.notify();
      }
    });
  }

  // Cmd-Enter also reaches the textarea as Enter, which inserts a newline
  // at the cursor before the save sees the text. If the latest change was
  // exactly one newline inserted, save the text from before it.
  withoutSubmitNewline() {
    // The change event may come before or after the save: compare with the
    // text before the newline either way.
    const v = this.editor.value(), b = v === this.now ? this.before : this.now;
    if (typeof b !== "string" || v.length !== b.length + 1) return v;
    for (let i = 0; i < v.length; i++)
      if (v[i] !== b[i]) return v[i] === "\n" && v.slice(0, i) + v.slice(i + 1) === b ? b : v;
    return v;
  }

  dismiss() { closeOverlay(this.p.overlay); }

  // However the dialog goes (saved, Esc, Cancel), tell the panel, which
  // takes the keyboard back.
  async close() { setShared("ax-jj.editorClosed", Date.now()); }

  // Cmd-Enter may arrive twice, as the textarea's submit and as a key on
  // the root: only the first counts.
  save(cx) {
    if (this.loading || this.saving || this.unread) return;
    this.saving = true;
    const text = this.withoutSubmitNewline().replace(/\s+$/, "");
    if (text === this.original) { this.dismiss(); return; }
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("jj", [...BASE, "describe", "-r", this.p.id, "-m", text], { cwd: this.p.root, on: this.p.on ?? null, timeout: 60000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        setShared("ax-jj.described", Date.now());
        this.dismiss();
      } catch (e) {
        this.error = `jj describe failed: ${e.message ?? e}`;
        this.saving = false;
      }
      cx.notify();
    });
    cx.notify();
  }

  render() {
    const t = theme(), size = fontSize(), cw = this.cw ?? guessWidth();
    const lines = this.editor.value().split("\n"), n = lines[0].length;
    const long = lines.filter((l, i) => i > 0 && l.length > GUIDE).length;
    const subjectColor = n > 72 ? t.ansi1 : n > 50 ? t.working : t.dim;
    const change = this.p.change ?? this.p.id ?? "", prefix = Number(this.p.prefix) || 0;
    const button = (id, label, enabled, primary, action) => div().id(id).h(28).px(12).flex().flex_none().items_center().rounded(7).text_size(12)
      .bg(enabled && primary ? t.solid : t.raised).text_color(enabled ? (primary ? t.solid_foreground : t.foreground) : t.dim)
      .when(enabled, e => e.cursor_pointer().hover(s => s.bg(t.hover))).on_click((_e, cx) => { if (enabled) action(cx); }).child(label);
    return v_flex().id("jj-describe").size_full().p(14).gap(10).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.keystroke === "cmd-enter") { cx.stop_propagation(); this.save(cx); }
      })
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().child("Describe"))
        .child(h_flex().font_family(mono()).text_size(12)
          .child(div().text_color(t.ansi5).font_semibold().child(change.slice(0, prefix)))
          .child(div().text_color(t.dim).child(change.slice(prefix))))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`Guide at column ${GUIDE}`)))
      // The guide sits in the text's frame, behind the text; the text doesn't
      // wrap, so columns stay where the guide expects them.
      .child(div().flex_1().min_h(0).relative().rounded(8).border_1().border_color(t.accent).bg(t.background).overflow_hidden()
        // 100 characters, invisible, to measure the font's real advance.
        .child(div().id("jj-describe-measure").absolute().top(0).left(0).invisible().font_family(mono()).text_size(size)
          .font_weight(Number(settings().font_weight) || 500).whitespace_nowrap().child("0".repeat(100))
          .on_size_change((s, cx) => {
            const w = s.width / (Number(settings().zoom) || 1) / 100;
            if (w > 0 && Math.abs(w - (this.cw ?? 0)) > 0.01) { this.cw = w; cx.notify(); }
          }))
        .child(div().absolute().top(0).bottom(0).left(PAD + Math.round(GUIDE * cw)).w(1).bg(t.border))
        .child(div().size_full().px(PAD).py(8)
          .child(Textarea.new(this.editor).size_full().font_family(mono()).text_size(size)
            .font_weight(Number(settings().font_weight) || 500).text_color(t.foreground))))
      .child(h_flex().gap(12).text_size(11).items_center()
        .child(div().text_color(subjectColor).child(this.loading ? "Loading…" : `Subject: ${n} characters`))
        .when(Boolean(lines[1]?.trim()), el => el.child(div().text_color(t.working).child("Leave the second line blank")))
        .when(long > 0, el => el.child(div().text_color(t.working).child(`${long} ${long === 1 ? "line" : "lines"} past column ${GUIDE}`)))
        .child(div().flex_1())
        .child(button("jj-describe-cancel", "Cancel  Esc", true, false, () => this.dismiss()))
        .child(button("jj-describe-save", this.saving ? "Saving…" : "Save  ⌘⏎", !this.loading && !this.saving && !this.unread, true, cx => this.save(cx))))
      .when(Boolean(this.error), el => el.child(div().text_size(12).text_color(t.ansi1).child(this.error)));
  }
}
