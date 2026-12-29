import "./style.css";
import { createStory } from "./story.js";
import { createTerminal } from "./terminal.js";
import { createWindow } from "./window.js";
import { playSound, played, settings } from "./sounds.js";
import * as programs from "./programs.js";

// ?skin=boxes picks a look; ?at=4.2 starts at a challenge and step; ?name=sam skips the question; ?rate=50 is for tests.
const ask = new URLSearchParams(location.search);
const rate = Number(ask.get("rate")) || 1;
const $ = (id) => document.getElementById(id);

const terminal = createTerminal($("terminal"));
const story = createStory($("story"));
story.rate = terminal.rate = settings.rate = rate;
settings.muted = ask.has("mute");
const ART = "/game/linux_story/ascii_assets/story_files/";
const window_ = createWindow(terminal, (name) => programs.readFile(`${ART}${name}_tooltip`));

let game, titles, python;
const SAVE = "terminal-quest";
const statePath = (name) => `/home/${name}/.kanoprofile/apps/linux-story/state.json`;
const saved = () => { try { return JSON.parse(localStorage.getItem(SAVE)) ?? {}; } catch { return {}; } };

// ---- The window's side. Messages are shown one after another, and the terminal waits while they are typed.

let telling = Promise.resolve(), queued = 0;

function tell(message) {
  queued++;
  terminal.lock(true);
  telling = telling.then(() => show(message)).catch(report).finally(() => { if (--queued === 0) { terminal.lock(false); terminal.term.focus(); } });
}

async function show(m) {
  if ("dark" in m) return window_.dark(m.dark);
  if ("hint" in m) return story.type(m.hint);
  if ("exit" in m) return;
  const title = titles[m.challenge];
  story.clear();
  window_.head({ challenge: m.challenge, title: title ? `Challenge ${m.challenge}: ${title}` : "Introduction" });
  if (window_.header === "original")
    story.print(`\n-------------------\n\n${m.challenge === "0" ? "INTRODUCTION" : `CHALLENGE ${m.challenge}`}\n\n-------------------\n\n`);
  else if (window_.header) story.heading(title ? `Challenge ${m.challenge}: ${title}` : "Introduction");
  if (m.xp) await story.type(m.xp);
  if (m.print_text) story.print(`${m.print_text}\n\n`);
  await story.type(m.story);
  window_.open();
  window_.teach(m.spells, m.highlighted);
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

const frames = (name) => programs.readFile(ART + name).replace(/\n$/, "").split(/^---\n?/m).map((f) => f.replace(/\n$/, "").split("\n"));

async function openNano(e) {
  await programs.runNano(e, {
    size: terminal.term,
    write: (data, done) => terminal.term.write(data, done),
    onData: (fn) => { const l = terminal.listen(fn); terminal.lock(terminal.locked); return l; },
    onReport: (text) => { for (const m of JSON.parse(game.nano(text))) if (m.kind === "message") tell(m); },
  });
}

let over = false, asking = false, turns = 0;
async function finish() {
  over = true;
  await telling;
  $("game").classList.add("ended");
  story.clear();
  story.print(programs.readFile(ART + "finished_terminal_quest") ?? "");
}

async function quest(name, challenge, step) {
  await play(game.start(challenge, step));
  while (!over) {
    const line = await terminal.readLine(game.prompt(), { complete: (text, at) => JSON.parse(game.complete(text, at)) });
    try {
      await play(game.run(line));
      await programs.ready();
      await play(game.finish());
    } catch (error) { asking = false; report(error); } // a fault in one line should cost that line, not the game
    turns++;
    localStorage.setItem(SAVE, JSON.stringify({ ...saved(), name, state: programs.readFile(statePath(name)) }));
  }
}

// ---- Starting

const clean = (text) => text.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20);

async function main() {
  await window_.wear(ask.get("skin") ?? "original");
  const loading = Promise.all([programs.loadPython(), programs.loadPrograms()]);
  const save = saved();
  let name = clean(ask.get("name") ?? save.name ?? "");
  if (!name) {
    window_.open();
    terminal.term.focus();
    while (!name) name = clean(await terminal.readLine("What's your name? "));
    terminal.write("\x1b[2J\x1b[H");
    $("game").classList.add("alone");
  }
  const [py] = await loading;
  python = py;
  await programs.startPrograms(name);
  py.globals.set("home", `/home/${name}`);
  py.runPython(`
import os, sys
os.makedirs(home, exist_ok=True); os.environ["HOME"] = home
sys.path[:0] = ["/game", "/game/web"]
import warnings; warnings.simplefilter("ignore")
import bridge`);
  const bridge = py.pyimport("bridge");
  bridge.Popen.run = (args, cwd) => py.toPy(programs.runCommand(JSON.parse(args), cwd));
  if (save.state && save.name === name) programs.writeFile(statePath(name), save.state);
  game = bridge.game;
  game.load(name);
  titles = JSON.parse(py.runPython("import json; from linux_story.titles import challenges; json.dumps({k: v['title'] for k, v in challenges.items()})"));

  const level = save.name === name && save.state ? JSON.parse(save.state).level ?? 0 : 0;
  const [challenge, step] = (ask.get("at") ?? (level ? `${Math.min(level + 1, 46)}.1` : "0.1")).split(".").map(Number);
  window.addEventListener("keydown", (e) => window_.capsLock(e.getModifierState("CapsLock")));
  terminal.term.focus();
  $("game").classList.add("ready");
  quest(name, challenge, step || 1).catch(report);
}

function report(error) {
  console.error(error);
  (window.quest.errors ??= []).push(String(error.stack ?? error));
}

// What the tests look at.
window.quest = {
  terminal, story, window: window_, programs, played, errors: [],
  get at() { return game?.at?.toJs?.() ?? null; },
  get game() { return game; },
  python: (code) => python.runPython(code),
  get idle() { return queued === 0 && terminal.waiting; },
  get over() { return over; },
  get asking() { return asking; },
  get turns() { return turns; },
};
main().catch(report);
