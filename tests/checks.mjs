import assert from "node:assert/strict";
import { open, play, useNano } from "./robot.mjs";

const fast = (more) => `mute&name=sam&rate=2000&${more}`;
const clean = async (robot) => assert.deepEqual(await robot.errors(), []);

export async function wholeGame(browser, url) {
  const robot = await open(browser, url, fast("at=0.1"));
  const passed = await play(robot);
  assert.ok(await robot.over(), "the ending should be on screen");
  assert.equal(new Set(passed.map((p) => p.split(".")[0])).size, 47, "the introduction and all 46 challenges");
  await clean(robot);
  return `${passed.length} steps, introduction to ending`;
}

export async function mistakes(browser, url) {
  const robot = await open(browser, url, fast("at=4.1")), { page } = robot;
  const says = async (line, words) => { await robot.type(line); assert.match(await robot.screen(), words, line); };
  await says("dance", /\*\*\* Unknown syntax: dance/);
  await says("LS", /\*\*\* Unknown syntax: LS/);
  await says("cat nothing", /cat: nothing: No such file or directory/);
  await says("ls nowhere", /ls: cannot access 'nowhere': No such file or directory/);
  await says("cat", /Unknown|cat/).catch(() => {}); // must not freeze
  await says("cat bed bed", /bed/);
  await says("cd /", /unexpected destination/);
  await says('cat "', /cat: /);
  await says("   ", /./);
  await robot.type("x".repeat(300));
  assert.equal((await robot.see()).at.join("."), "4.1", "nothing wrong should count as right");
  await robot.type("cd ..");
  assert.equal((await robot.see()).at.join("."), "4.2");
  await clean(robot);
}

export async function keyboard(browser, url) {
  const robot = await open(browser, url, fast("at=4.2")), { page } = robot;
  const line = async () => (await robot.screen()).split("\n").at(-1).split("$ ")[1] ?? "";
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); await page.waitForTimeout(60); };
  await page.keyboard.type("cat gar"); await press("Tab");
  assert.equal(await line(), "cat garden/");
  await press("Control+u"); await page.keyboard.type("cd k"); await press("Tab");
  assert.equal(await line(), "cd kitchen/");
  await press("Control+u"); await page.keyboard.type("lx"); await press("ArrowLeft", "Delete"); await page.keyboard.type("s -a");
  assert.equal(await line(), "ls -a");
  await press("Enter"); await robot.idle(); await press("ArrowUp");
  assert.equal(await line(), "ls -a", "up arrow brings back the last line");
  await press("Control+c"); await page.keyboard.type("echo"); await press("Backspace", "Backspace", "Home"); await page.keyboard.type("z");
  assert.equal(await line(), "zec");
  await press("Control+u");
  const cols = await page.evaluate(() => quest.terminal.term.cols);
  await page.keyboard.type("y".repeat(cols + 9)); await press("ArrowLeft", "Backspace", "Home", "End");
  assert.equal((await robot.screen()).match(/y/g).length - (await robot.screen()).replace(/y{3,}/g, "").match(/y/g).length, cols + 8, "a wrapped line edits cleanly");
  await clean(robot);
}

export async function nanoTrouble(browser, url) {
  const robot = await open(browser, url, fast("at=27.2")), { page } = robot, line = "nano best-horn-in-the-world.sh";
  const wait = (re) => page.waitForFunction((s) => new RegExp(s).test(quest.terminal.text()) && !quest.terminal.locked, re, { timeout: 10000 });
  await page.keyboard.type(line); await page.keyboard.press("Enter"); await wait("GNU nano"); await page.waitForTimeout(150);
  await page.keyboard.type("it's \"wrong\" {x} "); await page.waitForTimeout(150); // quotes and braces must not break the hint reader
  await page.keyboard.press("Control+x"); await wait("Save modified");
  await page.keyboard.press("n"); await robot.idle();
  assert.equal((await robot.see()).at.join("."), "27.2");
  await useNano(robot, line, { name: "", text: 'echo "Honk!"' });
  assert.equal((await robot.see()).at.join("."), "27.3");
  await clean(robot);
}

export async function lockedFolders(browser, url) {
  const robot = await open(browser, url, fast("at=33.1")), { page } = robot;
  const run = (args) => page.evaluate(([a, d]) => quest.programs.runCommand(a, d).join(""), [args, "/home/sam/.linux-story/~/my-house"]);
  await run(["mkdir", "vault"]);
  assert.equal(await run(["chmod", "a-rwx", "vault"]), "");
  assert.match(await run(["ls", "vault"]), /Permission denied/);
  await page.evaluate(() => quest.programs.ready());
  assert.match(await run(["mkdir", "vault/x"]), /Permission denied/);
  assert.equal(await run(["chmod", "u+rwx", "vault"]), "");
  assert.equal(await run(["mkdir", "vault/x"]), "");
  assert.match(await run(["ls", "-l"]), /drwx------ +\d+ sam sam /, "ls -l names the player");
  await clean(robot);
}

export async function saveAndReturn(browser, url) {
  const context = await browser.newContext(), page = await context.newPage();
  const idle = () => page.waitForFunction(() => window.quest?.idle, null, { timeout: 40000 });
  await page.goto(`${url}/?mute&rate=2000`);
  await idle();
  await page.keyboard.type("Sam!"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.quest?.idle && quest.at, null, { timeout: 40000 });
  assert.match(await page.evaluate(() => quest.story.text()), /Hello sam/);
  for (const line of ["", "ls", "cat alarm", "ls wardrobe", "cat wardrobe/t-shirt", "cat wardrobe/cap", "cat wardrobe/skirt", "cat wardrobe/cap"]) {
    await page.keyboard.type(line); await page.keyboard.press("Enter"); await page.waitForTimeout(80); await idle();
  }
  assert.equal((await page.evaluate(() => quest.at)).join("."), "3.1");
  await page.reload(); await page.waitForFunction(() => window.quest?.idle && quest.at, null, { timeout: 40000 });
  assert.equal((await page.evaluate(() => quest.at)).join("."), "3.1", "comes back to the challenge it left");
}

export async function realSpeed(browser, url) {
  const robot = open(browser, url, "mute&name=sam&at=2.2");
  const { page } = await robot, start = Date.now();
  await page.keyboard.type("ls wardrobe"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => quest.at[1] === 3 && quest.terminal.locked);
  const begun = Date.now();
  await page.keyboard.type("early"); // typed while the story is still being told
  await page.waitForFunction(() => quest.idle, null, { timeout: 20000 });
  const took = Date.now() - begun, text = (await (await robot).story()).replace(/^[\s\S]*-------------------\s*/, "");
  const letters = text.replace(/\n/g, "").length, lines = text.split("\n").length - 1;
  const wanted = letters * 25 + lines * 150;
  assert.ok(Math.abs(took - wanted) < wanted * 0.2, `typing took ${took}ms; the original takes about ${wanted}ms`);
  assert.doesNotMatch(await (await robot).screen(), /early/, "keys wait until the story is told");
  return `${took}ms, original about ${wanted}ms`;
}

export async function everyLook(browser, url) {
  const wrong = [];
  const look = async (skin) => {
    const robot = await open(browser, url, fast(`skin=${skin}&at=44.1`), { width: 1024, height: 680 }), { page } = robot;
    for (const [width, height] of [[1024, 680], [1280, 800], [1920, 1080], [1366, 650]]) {
      await page.setViewportSize({ width, height });
      let problem;
      for (let i = 0; i < 20; i++) { // give a slow machine time to lay the window out again
        await page.waitForTimeout(150);
        problem = await page.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(), $ = (id) => document.getElementById(id);
        const spells = [...document.querySelectorAll(".spell:not(.locked)")], right = Math.max(...spells.map((e) => box(e).right));
        if (spells.length !== 9) return `${spells.length} spells`;
        if (right > innerWidth) return `spells end at ${right}`;
        if (Math.max(...spells.map((e) => box(e).bottom)) > innerHeight + 24) return "spells below the window";
        if (box($("terminal")).bottom > box($("spells")).top + 1) return "terminal overlaps the spells";
        if (box(document.querySelector(".xterm-screen")).right > innerWidth) return "terminal too wide";
        const pre = document.createElement("span"), cell = box(document.querySelector(".xterm-screen")).width / quest.terminal.term.cols;
        pre.textContent = "x".repeat(50); pre.style.cssText = "position:absolute;white-space:pre"; $("story").append(pre);
        const letter = box(pre).width / 50; pre.remove();
        if (Math.abs(cell - letter) > 0.1) return `story letters are ${letter} wide, terminal letters ${cell}`;
        if (quest.terminal.term.cols < 40 || quest.terminal.term.rows < 7) return `terminal only ${quest.terminal.term.cols}x${quest.terminal.term.rows}`;
        });
        if (!problem) break;
      }
      if (problem) wrong.push(`${skin} at ${width}x${height}: ${problem}`);
    }
    wrong.push(...(await robot.errors()));
    await page.context().close();
  };
  await Promise.all([["original", "polished", "boxes"], ["book", "column"]].map(async (some) => { for (const skin of some) await look(skin); }));
  assert.deepEqual(wrong, []);
}
