// How the window around the game looks. The story, terminal and colours of the words are the same in every skin.
// A skin places the panes, and may draw ASCII art behind them on the same character grid as the text.
const r = String.raw;

/** Pictures for each spell, seven letters wide, after the original icons. */
const ICONS = {
  ls: [r` .---. `, r`( (@) )`, r` '---' `],
  cat: [r`  .-.  `, r` (   ) `, r` /'-'  `],
  cd: [r`    oO `, r` Oo (_)`, r`(_)    `],
  mv: [r`.--.   `, r`|  |==>`, r`'--'   `],
  echo: [r`  _.-| `, r`=[_  |)`, r`   '-| `],
  mkdir: [r` .---. `, r` '-+-' `, r`   |   `],
  nano: [r`    // `, r`   //  `, r`~~V'   `],
  chmod: [r` _     `, r`(o)--. `, r` ~  '' `],
  rm: [r` .-=-. `, r`  |||  `, r`  '-'  `],
  sudo: [r`|\/^\/|`, r`|     |`, r`'-----'`],
};
export const POWERS = {
  ls: "look around", cat: "examine", cd: "move", mv: "carry", echo: "speak", mkdir: "build",
  nano: "write", chmod: "unlock", rm: "remove", sudo: "command",
};
const centre = (text, width) => text.padStart(Math.ceil((width + text.length) / 2)).padEnd(width).slice(0, width);

/** A grid of letters, each with a style. */
class Art {
  constructor(cols, rows) {
    Object.assign(this, { cols, rows });
    this.cells = Array.from({ length: rows }, () => Array(cols).fill(null));
  }
  put(x, y, text, style = "line") {
    [...text].forEach((c, i) => { if (this.cells[y]?.[x + i] !== undefined) this.cells[y][x + i] = [c, style]; });
  }
  across(x, y, n, c, style) { this.put(x, y, c.repeat(Math.max(0, n)), style); }
  down(x, y, n, c, style) { for (let i = 0; i < n; i++) this.put(x, y + i, c, style); }
  render(element) {
    const nodes = [];
    this.cells.forEach((row, y) => {
      let style, text = "";
      const end = () => { if (text) { const s = document.createElement("span"); s.className = `a-${style}`; s.textContent = text; nodes.push(s); } text = ""; };
      for (const cell of row) {
        const [c, s] = cell ?? [" ", "line"];
        if (s !== style) { end(); style = s; }
        text += c;
      }
      end();
      if (y < this.rows - 1) nodes.push("\n");
    });
    element.replaceChildren(...nodes);
  }
}

const picture = (name) => { const img = new Image(); img.src = `${import.meta.env.BASE_URL}images/${name}.png`; img.alt = ""; return img; };
const drawn = (lines) => { const pre = document.createElement("pre"); lines.forEach((l, i) => {
  // Letters are lit; the drawing around them is not.
  for (const part of l.split(/([a-z]{2,})/)) pre.append(/^[a-z]{2,}$/.test(part) ? Object.assign(document.createElement("b"), { textContent: part }) : part);
  if (i < lines.length - 1) pre.append("\n");
}); return pre; };
const label = (text, name) => { const s = document.createElement("span"); s.className = name; s.textContent = text; return s; };

export const skins = {
  // Kano's window, to the pixel where the browser allows.
  original: {
    font: "DejaVu Mono", fixed: true, size: 16.61, line: 22, header: "original", slots: 10,
    place({ W, H }) {
      const half = Math.round(W / 2 + 11), bar = 100;
      return {
        story: [0, 0, half, H - bar], terminal: [half, 0, W - half, H - bar], spells: [0, H - bar, W, bar],
        inset: { story: [10, 10], terminal: [11, 11] },
      };
    },
    spell: (name) => [picture(name ?? "padlock"), label(name ?? "...", "name")],
  },

  // The same window with more air, one calmer set of greys, and a spellbook that says what each spell does.
  polished: {
    font: "DejaVu Mono", size: 16.61, wide: 10, line: 25, header: "heading", slots: 10,
    place({ W, H, scale: k }) {
      const bar = Math.round(104 * k), half = Math.round(W / 2);
      return {
        story: [0, 0, half, H - bar], terminal: [half, 0, W - half, H - bar], spells: [0, H - bar, W, bar],
        inset: { story: [40 * k, 32 * k], terminal: [32 * k, 32 * k] },
      };
    },
    spell: (name) => name ? [picture(name), label(name, "name"), label(POWERS[name], "power")] : [],
  },

  // The window drawn in the same dashes and pipes as the game's own signs and boxes.
  boxes: {
    font: "Iosevka", size: 18, wide: 9, line: 23, header: false, slots: 10,
    place({ cols: C, rows: R, title }) {
      const art = new Art(C, R), foot = 8, split = Math.floor(C / 2), top = R - foot;
      for (const y of [0, top - 1]) { art.across(1, y, C - 2, "-"); }
      art.put(0, 0, "."); art.put(C - 1, 0, "."); art.put(split, 0, ".");
      art.put(0, top - 1, "'"); art.put(C - 1, top - 1, "'"); art.put(split, top - 1, "'");
      for (const x of [0, split, C - 1]) art.down(x, 1, top - 2, "|");
      if (title) { art.put(3, 0, `[ ${title} ]`); art.put(5, 0, title, "title"); }
      return {
        art, story: [3, 2, split - 5, top - 4], terminal: [split + 3, 2, C - split - 5, top - 4], spells: [1, top, C - 2, foot],
      };
    },
    spell: (name) => {
      if (!name) return [drawn([". - - - - .", "           ", "|         |", "           ", "|         |", "' - - - - '"])];
      return [drawn([".---------.", ...ICONS[name].map((l) => `| ${l} |`), `|${centre(name, 9)}|`, "'---------'"]), label(POWERS[name], "power")];
    },
  },

  // The whole window is the spellbook. New spells hang from it as ribbons.
  book: {
    font: "DejaVu Mono", size: 14.95, wide: 9, line: 20, header: false, slots: 10,
    place({ cols: C, rows: R, title }) {
      const width = Math.min(C - 8, 150) | 1, x0 = Math.floor((C - width) / 2), foot = 7, last = R - foot - 3;
      const half = (width - 1) / 2, mid = x0 + half, end = x0 + width - 1, art = new Art(C, R);
      // The cover, showing at the edges
      art.put(x0, 2, ".--", "cover"); art.put(end - 2, 2, "--.", "cover");
      for (const x of [x0, end]) art.down(x, 3, last - 1, "|", "cover");
      art.put(x0, last + 2, `'${"=".repeat(half - 1)}'${"=".repeat(half - 1)}'`, "cover");
      // Two pages, curling into the spine
      art.put(x0 + 3, 1, `.${"-".repeat(half - 6)}.`); art.put(mid + 2, 1, `.${"-".repeat(half - 6)}.`);
      art.put(mid - 1, 2, r`\ /`);
      for (const x of [x0 + 3, end - 3]) art.down(x, 2, last - 1, "|");
      art.down(mid, 3, last - 2, "|", "spine");
      art.put(x0 + 3, last + 1, `'${"-".repeat(half - 5)}.`); art.put(mid + 1, last + 1, `.${"-".repeat(half - 5)}'`);
      if (title) art.put(x0 + 7, 3, title, "title");
      return {
        art, sheets: [[x0 + 3.5, 1.5, width - 7, last]],
        story: [x0 + 7, 5, half - 10, last - 5], terminal: [mid + 4, 5, half - 10, last - 5],
        spells: [x0 + 6, last + 3, width - 12, foot],
      };
    },
    spell: (name) => name ? [drawn([...ICONS[name].map((l) => `| ${l} |`), `|${centre(name, 9)}|`, r`|   .'.   |`, r`| .'   '. |`, r`|'       '|`])] : [],
  },

  // One terminal, one column. The bars come from nano, which the player meets later.
  column: {
    font: "Departure Mono", pixels: true, size: 16.5, line: 24, header: false, slots: 0,
    place({ cols: C, rows: R, title }) {
      const width = Math.min(C, 82), x = Math.floor((C - width) / 2), foot = 3, art = new Art(C, R);
      const cut = Math.round((R - foot) * 0.46);
      art.put(x, 0, `  Terminal Quest${(title ?? "").padStart(width - 18)}  `, "bar");
      art.across(x, cut, width, "-");
      return {
        art, story: [x + 2, 2, width - 4, cut - 3], terminal: [x + 2, cut + 2, width - 4, R - foot - cut - 3], spells: [x, R - foot + 1, width, foot - 1],
      };
    },
    spell: (name) => name ? [label(name, "name"), label(POWERS[name], "power")] : [],
  },
};
