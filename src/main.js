import "./style.css";
import { createStory } from "./story.js";
import { createTerminal } from "./terminal.js";
import { createWindow } from "./window.js";
import { chooseChallenge } from "./menu.js";
import { intro } from "./intro.js";
import { playSound, settings } from "./sounds.js";
import * as programs from "./programs.js";

// ?intro plays the beginning again. The rest are for tests: ?at=4.2 starts at a challenge and step, ?name=sam names the
// player, ?rate=50 hurries the typing and ?mute is silent.
const ask = new URLSearchParams(location.search);
const rate = Number(ask.get("rate")) || 1;
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms / rate));

const terminal = createTerminal($("terminal").firstElementChild);
const story = createStory($("story"));
story.rate = terminal.rate = settings.rate = rate;
settings.muted = ask.has("mute");
const ART = "/game/linux_story/ascii_assets/story_files/";
const view = createWindow(terminal, (name) => programs.readFile(`${ART}${name}_tooltip`));

// ---- What is remembered between visits: the player's name, and Kano's own record of how far they got.

const SAVE = "terminal-quest";
const statePath = (name) => `/home/${name}/.kanoprofile/apps/linux-story/state.json`;
const levelOf = (state) => (state ? JSON.parse(state).level ?? 0 : 0);

function saved() {
  try {
    const { name, state } = JSON.parse(localStorage.getItem(SAVE)) ?? {};
    return { name, state, level: levelOf(state) };
  } catch { return { level: 0 }; } // nothing readable, or a private window
}

function save(name) {
  const state = programs.readFile(statePath(name));
  if (saved().level > levelOf(state)) return; // another tab has got further
  try { localStorage.setItem(SAVE, JSON.stringify({ name, state })); } catch { /* a private window */ }
}

// ---- The window's side. Messages are shown one after another, and the terminal waits while they are typed.

let game, python;
let telling = Promise.resolve(), queued = 0;

function tell(message) {
  queued++;
  terminal.lock(true);
  telling = telling.then(() => show(message)).catch(report).finally(() => { if (--queued === 0) { terminal.lock(false); terminal.term.focus(); } });
}

async function show(m) {
  if ("dark" in m) return view.dark(m.dark);
  if ("hint" in m) return story.type(m.hint);
  if ("exit" in m) return;
  story.clear();
  story.heading(m.challenge === "0" ? "INTRODUCTION" : `CHALLENGE ${m.challenge}`);
  if (m.xp) await story.type(m.xp);
  if (m.print_text) story.print(`${m.print_text}\n\n`);
  await story.type(m.story);
  view.alone(false);
  view.teach(m.spells, m.highlighted);
}

// ---- The terminal's side. Events are played strictly in order.

async function play(json) {
  for (const e of JSON.parse(json)) {
    if (e.kind === "print") terminal.write(e.text);
    else if (e.kind === "message") tell(e);
    else if (e.kind === "sound") { const heard = playSound(e.name); if (e.wait && rate === 1) await heard; }
    else if (e.kind === "anim") await terminal.animate(e);
    else if (e.kind === "nano") await openNano(e);
    else if (e.kind === "shell") {
      const { text, animation } = await programs.runShell(e);
      terminal.write(text);
      if (animation) await terminal.animate({ frames: frames(animation), cycles: 1 });
    } else if (e.kind === "password") {
      asking = true;
      const typed = await terminal.readLine(e.prompt, { secret: true });
      asking = false;
      await play(game.password(typed));
    } else if (e.kind === "end") return finish();
  }
}

const frames = (name) => programs.readFile(ART + name).replace(/(\n---)?\n*$/, "").split(/^---\n/m).map((f) => f.replace(/\n$/, "").split("\n"));

async function openNano(e) {
  terminal.nano = true;
  await programs.runNano(e, {
    size: terminal.term,
    write: (data, done) => terminal.term.write(data, done),
    onData: (fn) => { const l = terminal.listen(fn); terminal.lock(terminal.locked); return l; },
    onReport: (text) => { for (const m of JSON.parse(game.nano(text))) if (m.kind === "message") tell(m); },
  }).finally(() => { terminal.nano = false; view.fit(); });
}

let over = false, asking = false, turns = 0;

/** The banner rises into place a line at a time. The original then closed; here, any key goes back to the menu. */
async function finish() {
  over = true;
  await telling;
  view.scene("end");
  const lines = programs.readFile(ART + "finished_terminal_quest").trimEnd().split("\n");
  for (let i = lines.length; i >= 0; i--) {
    story.clear();
    story.print("\n".repeat(i) + lines.slice(0, lines.length - i).join("\n"));
    await sleep(200);
  }
  await sleep(3000);
  for (const event of ["keydown", "pointerdown"]) addEventListener(event, () => { location.href = location.pathname; }, { once: true });
}

async function quest(name, challenge, step) {
  view.alone(true);
  view.scene("quest");
  terminal.write("\x1b[2J\x1b[3J\x1b[H");
  addEventListener("keydown", (e) => view.capsLock(!!e.getModifierState?.("CapsLock")));
  addEventListener("keyup", (e) => view.capsLock(!!e.getModifierState?.("CapsLock")));
  addEventListener("click", () => { if (getSelection().isCollapsed) terminal.term.focus(); }); // wherever it lands, typing still works
  terminal.forget();
  terminal.term.focus();
  await play(game.start(challenge, step));
  while (!over) {
    const line = await terminal.readLine(game.prompt(), { complete: (text, at) => JSON.parse(game.complete(text, at)) });
    try {
      await play(game.run(line));
      await programs.ready();
      await play(game.finish());
    } catch (error) { asking = false; report(error); } // a fault in one line should cost that line, not the game
    turns++;
    save(name);
  }
}

// ---- Starting

async function load(name, state) {
  [python] = await Promise.all([programs.loadPython(), programs.loadPrograms()]);
  await programs.startPrograms(name);
  python.globals.set("home", `/home/${name}`);
  python.runPython(`
import os, sys
os.makedirs(home, exist_ok=True); os.environ["HOME"] = home
sys.path[:0] = ["/game", "/game/web"]
import warnings; warnings.simplefilter("ignore")
import bridge`);
  const bridge = python.pyimport("bridge");
  bridge.Popen.run = (args, cwd) => python.toPy(programs.runCommand(JSON.parse(args), cwd));
  if (state) programs.writeFile(statePath(name), state);
  game = bridge.game;
  game.load(name);
}

async function main() {
  await view.loadFonts();
  const { name: known, state, level } = saved();
  const name = ask.get("name") ?? known;

  if (!name || ask.has("intro")) {
    view.scene("intro");
    terminal.term.focus();
    programs.fetchEarly();
    const chosen = await intro({
      terminal, view,
      frames: () => frames("rabbit-animation"),
      async load(who) {
        await load(who, state); // whoever plays the beginning again keeps their progress
        const home = `/home/${who}`;
        programs.makeFolder(`${home}/rabbithole`);
        return async (line) => (await programs.runShell({ line, cwd: home })).text;
      },
    });
    programs.removeFolder(`/home/${chosen}/rabbithole`);
    save(chosen);
    return quest(chosen, 0, 1);
  }

  view.scene("splash");
  await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted, 30))); // loading keeps the page busy
  await load(name, state);
  if (ask.has("at")) return quest(name, ...ask.get("at").split(".").map(Number));
  if (!level) return quest(name, 0, 1);
  view.scene("menu");
  const titles = JSON.parse(python.runPython("import json, linux_story.titles as t; json.dumps({'chapters': t.chapters, 'challenges': t.challenges})"));
  return quest(name, await chooseChallenge($("menu"), { ...titles, level }), 1);
}

function report(error) {
  console.error(error);
  window.quest.errors.push(String(error.stack ?? error));
}

// What the tests look at.
window.quest = {
  terminal, story, programs, errors: [],
  get at() { return game?.at?.toJs?.() ?? null; },
  python: (code) => python.runPython(code),
  get idle() { return queued === 0 && terminal.waiting; },
  get over() { return over; },
  get asking() { return asking; },
  get turns() { return turns; },
};
main().catch((error) => {
  report(error);
  view.scene("splash");
  $("splash").querySelector("p").textContent = "Couldn't load. Check your connection and reload the page.";
});
