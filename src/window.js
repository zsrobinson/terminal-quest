// The window: sizes the letters, draws the spellbook, and says which scene is showing.
import { FitAddon } from "@xterm/addon-fit";

const $ = (id) => document.getElementById(id);
const FONT = '"DejaVu Mono"';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function createWindow(terminal, tooltip) {
  const game = $("game"), { term } = terminal, sizer = new FitAddon();
  term.loadAddon(sizer);

  /** Whole-pixel letters, sized so the terminal is wide enough for Kano's ASCII art. */
  function fit() {
    const W = innerWidth, H = visualViewport?.height ?? innerHeight, phone = W <= 860;
    game.style.height = `${H}px`;
    const wide = phone ? (W < 500 ? 7 : 9) : Math.min(16, Math.max(8, Math.floor(Math.min(W / 142, H / 80))));
    const size = wide / 0.602; // DejaVu Mono's letters are 0.602 as wide as they are tall
    game.style.fontSize = `${size}px`;
    term.options.fontSize = game.dataset.scene === "intro" && !phone ? size * 1.2 : size;
    if (!terminal.nano) sizer.fit();
    const line = term.element.querySelector(".xterm-screen").getBoundingClientRect().height / term.rows;
    if (game.dataset.scene === "quest") game.style.setProperty("--line", `${line}px`); // so both panes keep the same lines
    if (terminal.nano) shrink();
  }

  /** Nano can't survive being resized in WebAssembly, so until it closes its letters shrink instead. */
  function shrink() {
    for (let room; term.options.fontSize > 3; term.options.fontSize -= 0.5) {
      room = sizer.proposeDimensions();
      if (!room || (room.cols >= term.cols && room.rows >= term.rows)) return;
    }
  }

  /** The terminal measures its letters on a canvas, which can be given a font later than the page is. */
  async function loadFonts() {
    for (let i = 0; i < 60; i++) {
      const found = await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 100px ${FONT}`).catch(() => [])));
      const pen = document.createElement("canvas").getContext("2d");
      pen.font = `100px ${FONT}, serif`;
      if (found.every((f) => f.length) && Math.abs(pen.measureText("i").width - 60.2) < 1) break;
      await sleep(50);
    }
    term.options.fontFamily = `${FONT}, monospace`;
    fit();
  }

  /** The game names its terminal colours by number. They are taken from the page's palette. */
  function paint() {
    const css = getComputedStyle(game), is = (name) => css.getPropertyValue(`--${name}`).trim(), extendedAnsi = [];
    for (const [number, name] of [[226, "yellow"], [231, "text"], [69, "blue"], [118, "green"]]) extendedAnsi[number - 16] = is(name);
    term.options.theme = {
      ...term.options.theme, extendedAnsi, foreground: is("text"), cursor: is("text"), cursorAccent: is("deep"), red: is("red"), green: is("green"),
      scrollbarSliderBackground: is("raised"), scrollbarSliderHoverBackground: is("edge"), scrollbarSliderActiveBackground: is("edge"),
    };
  }
  paint();

  addEventListener("resize", fit);
  new ResizeObserver(() => requestAnimationFrame(fit)).observe($("terminal")); // and when a scene gives it more or less room
  visualViewport?.addEventListener("resize", () => { fit(); scrollTo(0, 0); }); // a phone's keyboard opening
  $("spells").addEventListener("mousedown", (e) => e.preventDefault()); // keep the keyboard in the terminal

  function picture(name) {
    const img = new Image();
    img.src = `${import.meta.env.BASE_URL}images/${name}.png`;
    img.alt = "";
    return img;
  }
  function tip(name) { // the tooltips use the original's markup
    const box = document.createElement("div");
    box.className = "tip";
    for (const part of (tooltip(name) ?? "").trimEnd().split(/(<span[^>]*>[^<]*<\/span>)/)) {
      const marked = /^<span[^>]*>([^<]*)</.exec(part);
      box.append(marked ? Object.assign(document.createElement("em"), { textContent: marked[1] }) : part);
    }
    return box;
  }
  function teach(names, fresh = []) {
    $("spells").replaceChildren(...Array.from({ length: Math.max(10, names.length) }, (_, i) => {
      const name = names[i], box = document.createElement("div");
      box.className = `spell${name ? "" : " locked"}${fresh.includes(name) ? " fresh" : ""}`;
      box.append(picture(name ?? "padlock"));
      if (name) box.append(Object.assign(document.createElement("span"), { textContent: name }), tip(name));
      return box;
    }));
  }

  return {
    loadFonts, fit, teach,
    scene(name) { game.dataset.scene = name; fit(); },
    dark(on) { game.classList.toggle("dark", on); paint(); },
    /** The original opens with the story alone, then brings in the terminal and spellbook. */
    alone: (on) => game.classList.toggle("alone", on),
    /** The intro's pictures use the whole screen; its words keep away from the edges, as on a television. */
    bleed(on) { game.classList.toggle("bleed", on); fit(); },
    capsLock(on) { $("caps").hidden = !on; $("spells").classList.toggle("away", on); },
  };
}
