// The first thing a new Kano showed: the rain, your name, and the white rabbit. After kano-init's tasks/flow.py,
// ascii_art/matrix.py, binary.py and rabbit.py, Copyright (C) 2014-2016 Kano Computing Ltd., GNU GPL v2.
import FACE from "./face.txt?raw";

const random = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const colour = (hex) => `\x1b[38;2;${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(";")}m`;
const AMBER = ["#ff842a", "#e88809", "#9c876b"].map(colour), HEAD = colour("#ffe78a"), WHITE = colour("#ffffff");
const [RED, GREEN, YELLOW, BLUE] = ["31", "32", "38;5;226", "38;5;69"].map((n) => `\x1b[${n}m`), OFF = "\x1b[0m"; // the page's palette
const at = (x, y, text) => `\x1b[${y + 1};${x + 1}H${text}`;
const CLEAR = "\x1b[2J\x1b[3J\x1b[H";
const PASSWORD = "01101011 01100001 01101110 01101111";

/** One falling line of letters: it writes itself, rewrites itself, then rubs itself out. */
class Drop {
  constructor(cols, rows, letters) {
    Object.assign(this, { letters, length: random(5, rows - 1), x: random(0, cols - 1), slow: random(1, 2), at: 0, phase: 0, cycle: 0 });
    this.y = random(0, rows - this.length - 1);
    this.colours = [AMBER[random(0, 2)], AMBER[random(0, 2)]];
  }
  next() {
    if (this.at >= this.length) { this.phase++; this.at = 0; }
    if (this.phase > 2) return null;
    if (this.cycle++ % this.slow) return "";
    const { x, y } = this, i = this.at++;
    if (this.phase === 2) return at(x, y + i, " ");
    const out = at(x, y + i, this.colours[this.phase] + this.letters(this.phase));
    return this.phase === 0 && i + 1 < this.length - 1 ? out + at(x, y + i + 1, HEAD + this.letters(0)) : out;
  }
  hurry() {
    if (this.phase === 2) return;
    if (this.phase === 0) this.length = this.at + 1;
    Object.assign(this, { at: 0, phase: 2, slow: 1 });
  }
}

export async function intro({ terminal, view, frames, load }) {
  const { term } = terminal, pace = terminal.rate;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms / pace));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  async function matrix(seconds, letters, face) {
    view.bleed(true);
    term.write(CLEAR + "\x1b[?25l");
    const { cols, rows } = term, lines = FACE.split("\n"), wide = Math.max(...lines.map((l) => l.length));
    const x = Math.floor((cols - wide) / 2), y = Math.floor((rows - lines.length) / 2), hidden = lines.map((_, i) => i), shown = [];
    let drops = [], ticks = still ? 1 : seconds * 40;
    if (face && (x < 0 || y < 0)) face = false;
    do {
      let out = "";
      if (--ticks > 0) drops.push(new Drop(cols, rows, letters), new Drop(cols, rows, letters));
      else {
        drops.forEach((d) => d.hurry());
        if (face && hidden.length) shown.push(...hidden.splice(random(0, hidden.length - 1), 1));
      }
      drops = drops.filter((d) => { const text = d.next(); out += text ?? ""; return text !== null; });
      for (const i of shown) out += at(x, y + i, WHITE + lines[i].padEnd(wide));
      term.write(out);
      await sleep(25);
    } while (drops.length || (face && hidden.length));
    if (face) await sleep(1000);
    term.write(OFF + CLEAR);
    view.bleed(false);
  }

  const wrap = (text) => { // whole words, on narrow screens
    let used = 0;
    return text.split(" ").map((word, i) => {
      const fits = used + word.length + 1 <= term.cols;
      used = i && fits ? used + word.length + 1 : word.length;
      return i ? (fits ? " " : "\n") + word : word;
    }).join("");
  };

  async function type(text, { after = 0, lines = 2, code = "" } = {}) {
    terminal.lock(true);
    const [before, rest] = code ? text.split(code) : [text, ""];
    const letters = [...wrap(before + code + rest)];
    for (const [i, c] of letters.entries()) {
      await sleep(c === " " || c === "\n" ? 75 : ".,?!".includes(c) ? 50 : 25);
      term.write(code && i >= before.length && i < before.length + code.length ? YELLOW + c + OFF : c);
    }
    await sleep(after + 300);
    term.write("\n".repeat(lines));
    terminal.lock(false);
  }

  async function askName() {
    while (true) {
      await type("Your name: ", { lines: 0 });
      const name = (await terminal.readLine("Your name: ")).replace(/\s+/g, "");
      let wrong;
      if (!name) wrong = "Type a cool name.";
      else if (!/^[a-zA-Z0-9]+$/.test(name)) wrong = "Just one word, letters or numbers! Try again.";
      else if (name.length > 25) wrong = `This one is too long by ${name.length - 25} characters! Try again.`;
      if (!wrong) return name;
      term.write("\n");
      await type(wrong);
    }
  }

  async function switches() {
    const words = ["Switches speak in code, 1s and 0s. 1 means yes. 0 means no. This is binary.", "Press [ENTER] to go deeper."];
    const { cols, rows } = term, size = Math.min(10, Math.floor(rows / 4), Math.floor(cols / 4));
    const x = Math.floor((cols - size * 4 + 3) / 2), y = Math.floor((rows - size * 2) / 2);
    const middle = (row, text) => text.split("\n").map((l, i) => at(Math.max(0, Math.floor((cols - l.length) / 2)), row + i, l)).join("");
    const top = wrap(words[0]);
    term.write(CLEAR + "\x1b[?25l" + middle(Math.max(0, y - 1 - top.split("\n").length), top) + middle(y + size * 2 + 1, words[1]));
    for (let r = 1; r < size; r++) term.write(at(x, y + r * 2 - 1, Array(size).fill("|").join(" - ")));
    let going = true;
    const key = terminal.listen(() => { going = false; });
    terminal.lock(false);
    term.write("\x1b[?25l");
    while (going) {
      for (let r = 0; r < size; r++)
        term.write(at(x, y + r * 2, Array.from({ length: size }, () => (random(0, 1) ? `${GREEN}1` : `${RED}0`) + OFF).join(" - ")));
      await sleep(125);
    }
    key.dispose();
    term.write(CLEAR);
  }

  // ---- The story itself

  await matrix(2, (phase) => String.fromCharCode(random(97, 122) - phase * 32), true);
  await type("Hello!");
  await type("I'm Kano, thanks for bringing me to life.", { after: 500 });
  await type("What should I call you?");
  const name = await askName();
  // The original made the player's account here, and paused for it. Loading the game takes its place.
  await sleep(50);
  const shell = await load(name);

  term.write(CLEAR);
  await type(`Welcome to the inside of your computer, ${name}.`);
  await type("Did you know my brain is made of millions of electric switches?");
  await type("Press [ENTER] to see them spark.");
  await terminal.readLine("", { secret: true });
  await switches();

  await type("Words, sounds, and pictures all get stored as binary code.");
  await type("So does your computer's secret password");
  await type("   k        a        n        o    ", { lines: 1 });
  await type(PASSWORD);
  await type("Type the password in human letters.");
  for (let tries = 1; ; tries++) {
    const typed = (await terminal.readLine(`${name}@kano ~ $ `)).toLowerCase();
    if (typed === "kano" || typed.replaceAll(" ", "") === PASSWORD.replaceAll(" ", "")) break;
    if (typed === "class") { // for teachers: straight past the rabbit
      await type("Ok! Taking you to the Dashboard...", { after: 500, lines: 1 });
      return name;
    }
    if (tries >= 3) {
      await type("The secret password is kano");
      await terminal.readLine("Press [ENTER] to keep exploring.", { secret: true });
      break;
    }
    await type("Not the correct password, keep trying!");
  }

  term.write(CLEAR);
  view.bleed(true);
  if (!still) await terminal.animate({ frames: frames(), across: true, cycles: 1, speed: 10, direction: "left-to-right" });
  view.bleed(false);
  term.write(CLEAR);
  await type(`${name}, follow the white rabbit`);
  await type("Type cd rabbithole, then [ENTER]", { code: "cd rabbithole" });
  const no = /^(exit|reboot|logout|halt|sudo|startx|su|rm|find|bc|htop|top|head|tail|if)$/;
  while (true) {
    const line = await terminal.readLine(`${YELLOW}${name}@kano ${BLUE}~ $ ${OFF}`), [command, where = ""] = line.trim().split(/\s+/);
    if (command === "cd" && /rabbithole\/?$/i.test(where)) break;
    if (command === "cd" || no.test(command)) term.write("There's no rabbit here, try again!\n");
    else if (command) term.write(await shell(line));
  }
  await matrix(1, () => String(random(0, 1)), false);
  return name;
}
