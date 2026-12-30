// The terminal pane: a prompt with editing, history and Tab, plus raw access for nano and animations.
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";

const HIDE = "\x1b[?25l", SHOW = "\x1b[?25h";
const visible = (text) => text.replace(/\x1b\[[\d;]*m/g, "").length;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createTerminal(element) {
  const term = new Terminal({ convertEol: true, cursorBlink: true, allowTransparency: true, scrollback: 2000, lineHeight: 1.28, theme: { background: "#00000000", foreground: "#ffffff", cursor: "#ffffff", cursorAccent: "#262626", selectionBackground: "#ffffff40" } });
  term.open(element);
  const history = [];
  let locked = false, listener = null;

  // Like the original window, keys typed while the story is still being told are dropped.
  term.onData((data) => { if (!locked) listener?.(data); });
  const listen = (fn) => { listener = fn; return { dispose() { if (listener === fn) listener = null; } }; };
  const cursor = () => term.write(locked || !listener ? HIDE : SHOW);

  function readLine(prompt, { secret = false, complete } = {}) {
    let text = "", at = 0, row = 0, back = history.length, draft = "", tabbed = false;
    const width = visible(prompt);

    const draw = () => {
      const shown = secret ? "" : text, end = width + shown.length, spot = width + (secret ? 0 : at);
      let out = (row ? `\x1b[${row}A` : "") + "\r\x1b[J" + prompt + shown;
      if (end % term.cols === 0) out += "\r\n";
      const endRow = Math.floor(end / term.cols);
      row = Math.floor(spot / term.cols);
      if (endRow > row) out += `\x1b[${endRow - row}A`;
      out += "\r" + (spot % term.cols ? `\x1b[${spot % term.cols}C` : "");
      term.write(out);
    };
    const set = (value, position = value.length) => { text = value; at = position; draw(); };
    const insert = (s) => set(text.slice(0, at) + s + text.slice(at), at + s.length);
    const recall = (to) => {
      if (secret || to < 0 || to > history.length) return;
      if (back === history.length) draft = text;
      back = to;
      set(to === history.length ? draft : history[to]);
    };
    const tab = () => {
      if (!complete || secret) return;
      const [begin, found] = complete(text, at);
      if (!found.length) return;
      let common = found[0];
      for (const f of found) while (!f.startsWith(common)) common = common.slice(0, -1);
      if (common.length > at - begin) set(text.slice(0, begin) + common + text.slice(at), begin + common.length);
      else if (found.length > 1 && tabbed) { term.write("\r\n" + found.join("  ") + "\r\n"); row = 0; draw(); }
      tabbed = true;
    };

    draw();
    return new Promise((resolve) => {
      const done = (value) => {
        at = text.length;
        draw();
        input.dispose();
        cursor();
        term.write("\r\n");
        if (!secret && value.trim() && history.at(-1) !== value) history.push(value);
        resolve(value);
      };
      const keys = {
        "\r": () => done(text), "\t": tab,
        "\x7f": () => at && set(text.slice(0, at - 1) + text.slice(at), at - 1),
        "\b": () => at && set(text.slice(0, at - 1) + text.slice(at), at - 1),
        "\x1b[3~": () => set(text.slice(0, at) + text.slice(at + 1), at),
        "\x1b[D": () => at && set(text, at - 1), "\x1b[C": () => at < text.length && set(text, at + 1),
        "\x1b[A": () => recall(back - 1), "\x1b[B": () => recall(back + 1),
        "\x1b[H": () => set(text, 0), "\x1b[F": () => set(text), "\x01": () => set(text, 0), "\x05": () => set(text),
        "\x15": () => set(text.slice(at), 0), "\x0b": () => set(text.slice(0, at)),
        "\x17": () => { const cut = text.slice(0, at).replace(/\S+\s*$/, ""); set(cut + text.slice(at), cut.length); },
        "\x03": () => { at = text.length; draw(); term.write("^C\r\n"); row = 0; set(""); },
        "\x0c": () => { term.write("\x1b[2J\x1b[H"); row = 0; draw(); },
      };
      const input = listen((data) => {
        if (data !== "\t") tabbed = false;
        if (keys[data]) return void keys[data]();
        if (data.startsWith("\x1b")) return;
        const [first, ...rest] = data.split(/[\r\n]/); // a paste may hold several lines; only the first is used
        const clean = first.replace(/[\x00-\x1f\x7f]/g, "");
        if (clean) insert(clean);
        if (rest.length && data.length === 1) done(text);
      });
      cursor();
    });
  }

  /** Plays Kano's ASCII animations: in place, or across the pane. */
  async function animate({ frames, across, cycles, speed, direction }) {
    const { cols, rows } = term;
    const height = Math.max(...frames.map((f) => f.length)), width = Math.max(...frames.flat().map((l) => l.length));
    const top = () => (across ? Math.floor(Math.random() * Math.max(1, rows - height)) : 0);
    term.write("\x1b[?1049h" + HIDE);
    let x = across ? (direction === "left-to-right" ? -width : cols) : 0, y = top(), step = direction === "left-to-right" ? speed : -speed;
    const total = across ? Math.ceil((cols + width) / speed) : frames.length;
    for (let cycle = 0; cycle < Math.max(1, cycles); cycle++) {
      for (let i = 0; i <= total - (across ? 0 : 1); i++) {
        const lines = frames[i % frames.length].map((line) => {
          const padded = line.padEnd(width);
          return (x < 0 ? padded.slice(-x) : " ".repeat(x) + padded).slice(0, cols);
        });
        term.write("\x1b[2J" + lines.slice(0, rows).map((l, n) => `\x1b[${y + n + 1};1H${l}`).join(""));
        await sleep(150 / (api.rate || 1));
        if (across) x += step;
      }
      step = -step; y = top();
    }
    term.write("\x1b[?1049l");
    cursor();
  }

  // Phones have no Ctrl key, so the shortcuts nano lists along the bottom ("^X Exit", " Y Yes") can be tapped.
  element.addEventListener("click", (e) => {
    if (!api.nano || term.hasSelection()) return;
    const screen = element.querySelector(".xterm-screen").getBoundingClientRect();
    const x = Math.floor(((e.clientX - screen.left) / screen.width) * term.cols), y = Math.floor(((e.clientY - screen.top) / screen.height) * term.rows);
    if (y < term.rows - 3) return;
    const line = term.buffer.active.getLine(term.buffer.active.viewportY + y)?.translateToString(true) ?? "";
    for (const m of line.matchAll(/(?:\^([A-Z])|^ ([YN])) [A-Z]\S*(?: [A-Z]\S*)*/g))
      if (x >= m.index && x < m.index + m[0].length) term.input(m[1] ? String.fromCharCode(m[1].charCodeAt(0) - 64) : m[2]);
  });

  const api = {
    term, readLine, animate, listen, rate: 1, nano: false,
    forget() { history.length = 0; },
    write: (text) => term.write(text),
    lock(value) { locked = value; cursor(); },
    get locked() { return locked; },
    get waiting() { return !!listener && !locked; },
    /** The text on screen, for tests. */
    text() {
      const b = term.buffer.active, lines = [];
      for (let i = 0; i < b.length; i++) lines.push(b.getLine(i).translateToString(true));
      return lines.join("\n").trimEnd();
    },
  };
  return api;
}
