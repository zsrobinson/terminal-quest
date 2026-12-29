// The window: puts the panes where the skin wants them, and draws the spellbook.
import { skins } from "./skins.js";

const $ = (id) => document.getElementById(id);
const mark = (text) => { // the tooltips use the original's markup
  const box = document.createElement("div");
  for (const part of text.split(/(<span[^>]*>[^<]*<\/span>)/)) {
    const m = /^<span[^>]*>([^<]*)<\/span>$/.exec(part), span = document.createElement(m ? "em" : "span");
    span.textContent = m ? m[1] : part;
    box.append(span);
  }
  return box;
};

export function createWindow(terminal, tooltip) {
  const game = $("game"), art = $("art"), spells = $("spells");
  let skin, look, scale = 0, natural = 0, known = [], fresh = [], heading = {};

  async function wear(name) {
    look = skins[name] ?? skins.original;
    game.dataset.skin = skins[name] ? name : "original";
    // Some browsers run this before the stylesheet has declared the fonts; then there is nothing to load yet, so ask again.
    for (let i = 0; i < 60; i++) {
      const loaded = await Promise.all([400, 700].map((w) => document.fonts.load(`${w} ${look.size}px "${look.font}"`).catch(() => [])));
      if (loaded.every((faces) => faces.length)) break;
      await new Promise((done) => setTimeout(done, 50));
    }
    // A font can also reach the page before it reaches canvases, which is where the terminal measures its letters.
    Object.assign(game.style, { fontFamily: `"${look.font}", monospace`, fontSize: `${look.size}px` });
    for (let i = 0; i < 60 && Math.abs(onCanvas() - letter()) > 0.1; i++) await new Promise((done) => setTimeout(done, 50));
    const off = () => Math.abs(cell().width - natural) > (devicePixelRatio === 1 ? 0.1 : 0.55 / devicePixelRatio);
    for (let i = 0; i < 10; i++) {
      terminal.term.options.fontSize = look.size + 1; // a changed size makes the terminal measure afresh
      scale = 0;
      fit();
      if (!off()) break;
      await new Promise((done) => setTimeout(done, 50));
    }
    shelve();
  }
  function onCanvas() {
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = `${look.size}px "${look.font}", monospace`;
    return pen.measureText("x".repeat(100)).width / 100;
  }

  /** Letters grow and shrink with the window, so every spell fits on a small laptop and a big screen is not left empty. */
  function fit() {
    let k = Math.min(1.5, Math.max(0.75, Math.min(game.clientWidth / 1280, game.clientHeight / 800)));
    if (look.fixed) k = 1;
    else if (look.pixels) k = k > 1.3 ? 4 / 3 : 1; // pixel letters are only sharp at some sizes
    else k = Math.floor(look.wide * k + 0.01) / look.wide; // whole pixels, or the letters drift apart
    if (k !== scale) { scale = k; skin = { ...look, size: look.size * k, line: Math.round(look.line * k) }; dress(); }
    place();
  }

  function dress() {
    const family = `"${skin.font}", monospace`;
    Object.assign(game.style, { fontFamily: family, fontSize: `${skin.size}px`, lineHeight: `${skin.line}px` });
    Object.assign(terminal.term.options, { fontFamily: family, fontSize: skin.size, theme: { background: "#00000000", foreground: "#ffffff", cursor: "#ffffff", cursorAccent: "#262626" } });
    natural = letter();
    terminal.term.options.lineHeight = 1;
    terminal.term.options.lineHeight = Math.max(1, skin.line / cell().height);
    skin.line = cell().height; // what the browser really gave, so both sides of the window keep the same lines
    game.style.lineHeight = `${skin.line}px`;
    const gap = `${cell().width - natural}px`;
    game.style.letterSpacing = gap;
    game.style.setProperty("--gap", gap);
    game.style.setProperty("--text", `${skin.size}px`);
    game.style.setProperty("--scale", scale);
  }

  function letter() {
    const probe = document.createElement("span");
    probe.textContent = "x".repeat(100);
    probe.style.cssText = "position:absolute;white-space:pre;letter-spacing:0";
    game.append(probe);
    const width = probe.getBoundingClientRect().width / 100;
    probe.remove();
    return width;
  }
  function cell() {
    const box = terminal.term.element.querySelector(".xterm-screen").getBoundingClientRect();
    return { width: box.width / terminal.term.cols, height: box.height / terminal.term.rows };
  }

  function place() {
    const W = game.clientWidth, H = game.clientHeight, { width: cw, height: ch } = cell();
    const cols = Math.floor(W / cw), rows = Math.floor(H / ch);
    const plan = skin.place({ W, H, cols, rows, scale, ...heading });
    const left = plan.art ? (W - cols * cw) / 2 : 0, top = plan.art ? (H - rows * ch) / 2 : 0;
    art.hidden = !plan.art;
    if (plan.art) {
      // The drawing's letters are a touch taller than the text's, so the pipes meet from line to line.
      const grow = skin.pixels ? 1 : Math.max(1, ch / (skin.size * 1.17));
      plan.art.render(art);
      Object.assign(art.style, { left: `${left}px`, top: `${top}px`, fontSize: `${skin.size * grow}px`, letterSpacing: `${cw - natural * grow}px` });
      for (const [x, y, w, h] of plan.sheets ?? []) {
        const sheet = document.createElement("div");
        sheet.className = "sheet";
        sheet.style.cssText = `left:${x * cw}px;top:${y * ch}px;width:${w * cw}px;height:${h * ch}px`;
        art.append(sheet);
      }
    }
    for (const id of ["story", "terminal", "spells"]) {
      let [x, y, w, h] = plan[id];
      if (plan.art) [x, y, w, h] = [left + x * cw, top + y * ch, w * cw, h * ch];
      const [px, py] = plan.inset?.[id] ?? [0, 0];
      Object.assign($(id).style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, padding: `${py}px ${px}px 0` });
      if (id === "terminal") terminal.term.resize(Math.max(20, Math.floor((w - 2 * px + 0.5) / cw)), Math.max(4, Math.floor((h - py + 0.5) / ch)));
    }
  }

  function shelve() {
    const slots = Math.max(skin.slots, known.length);
    spells.replaceChildren(...Array.from({ length: slots }, (_, i) => {
      const name = known[i], box = document.createElement("div");
      box.className = `spell${name ? "" : " locked"}${fresh.includes(name) ? " fresh" : ""}`;
      box.append(...skin.spell(name));
      if (name) {
        const tip = mark(tooltip(name) ?? "");
        tip.className = "tip";
        box.append(tip);
      }
      return box;
    }));
  }

  new ResizeObserver(() => look && fit()).observe(game);
  spells.addEventListener("mousedown", (e) => e.preventDefault()); // keep the keyboard in the terminal

  return {
    wear,
    get header() { return skin.header; },
    head(info) { heading = info; place(); },
    teach(names, highlighted) { known = names; fresh = highlighted; shelve(); },
    dark(on) { game.classList.toggle("dark", on); game.classList.toggle("normal", !on); },
    /** The original opens with the story alone, then brings in the terminal and spellbook. */
    open() { if (game.classList.contains("alone")) { game.classList.remove("alone"); place(); } },
    capsLock(on) { $("caps").hidden = !on; spells.classList.toggle("away", on); },
  };
}
