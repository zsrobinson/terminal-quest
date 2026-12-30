import assert from "node:assert/strict";
import { test, expect } from "@playwright/test";
import { open, play, useNano } from "./robot.js";

const clean = async (robot) => assert.deepEqual(await robot.errors(), []);

test("the whole game, from introduction to ending", async ({ page }) => {
  const robot = await open(page, "name=sam&at=0.1");
  const passed = await play(robot);
  assert.ok(await robot.over(), "the ending should be on screen");
  assert.equal(new Set(passed.map((p) => p.split(".")[0])).size, 47, "the introduction and all 46 challenges");
  await clean(robot);
  expect(await robot.story()).toContain("|______|");
  await clean(robot);
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter"); // the banner waits for a key, then goes back to the menu
  await expect(page.getByRole("button", { name: "CONTINUE STORY" })).toBeFocused({ timeout: 60_000 });
});

test("mistakes are answered and never freeze the game", async ({ page }) => {
  const robot = await open(page, "name=sam&at=4.1");
  const says = async (line, words) => { await robot.type(line); assert.match(await robot.screen(), words, line); };
  await says("dance", /\*\*\* Unknown syntax: dance/);
  await says("LS", /\*\*\* Unknown syntax: LS/);
  await says("cat nothing", /cat: nothing: No such file or directory/);
  await says("ls nowhere", /ls: cannot access 'nowhere': No such file or directory/);
  await robot.type("cat"); // real cat would wait for more
  await says("cat bed bed", /bed/);
  await says("cd /", /unexpected destination/);
  await says('cat "', /cat: /);
  await says("   ", /./);
  await robot.type("x".repeat(300));
  assert.equal((await robot.see()).at.join("."), "4.1", "nothing wrong should count as right");
  await robot.type("cd ..");
  assert.equal((await robot.see()).at.join("."), "4.2");
  await clean(robot);
});

test("editing keys, history and Tab", async ({ page }) => {
  const robot = await open(page, "name=sam&at=4.2");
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
});

test("nano: giving up, then getting it right", async ({ page }) => {
  const robot = await open(page, "name=sam&at=27.2"), line = "nano best-horn-in-the-world.sh";
  const wait = (re) => page.waitForFunction((s) => new RegExp(s).test(quest.terminal.text()) && !quest.terminal.locked, re, { timeout: 10000 });
  await page.keyboard.type(line); await page.keyboard.press("Enter"); await wait("GNU nano"); await page.waitForTimeout(150);
  await page.keyboard.type("it's \"wrong\" {x} "); await page.waitForTimeout(150); // quotes and braces must not break the hint reader
  await page.keyboard.press("Control+x"); await wait("Save modified");
  await page.keyboard.press("n"); await page.waitForFunction(() => quest.turns === 1 && quest.idle);
  assert.equal((await robot.see()).at.join("."), "27.2");
  assert.equal(await page.evaluate(() => quest.terminal.term.buffer.active.type), "normal", "nano puts the terminal back as it was");
  await useNano(robot, line, { name: "", text: 'echo "Honk!"' });
  assert.equal((await robot.see()).at.join("."), "27.3");
  await clean(robot);
});

test("nano: resizing the window, and tapping its shortcuts as on a phone @phone", async ({ page }) => {
  const robot = await open(page, "name=sam&at=27.2");
  const wait = (words) => page.waitForFunction((w) => quest.terminal.text().includes(w) && !quest.terminal.locked, words, { timeout: 10000 });
  const tap = async (words) => {
    const [x, y] = await page.evaluate((w) => {
      const { term } = quest.terminal, box = document.querySelector(".xterm-screen").getBoundingClientRect(), b = term.buffer.active;
      for (let row = 0; row < term.rows; row++) {
        const at = b.getLine(b.viewportY + row).translateToString().indexOf(w);
        if (at >= 0) return [box.left + ((at + 1.5) / term.cols) * box.width, box.top + ((row + 0.5) / term.rows) * box.height];
      }
    }, words);
    await page.mouse.click(x, y);
  };
  await page.keyboard.type("nano best-horn-in-the-world.sh"); await page.keyboard.press("Enter"); await wait("^X Exit");
  const { width, height } = page.viewportSize();
  const letters = () => page.evaluate(() => quest.terminal.term.options.fontSize), usual = await letters();
  await page.setViewportSize({ width, height: height - 200 });
  await expect.poll(letters).toBeLessThan(usual);
  await page.setViewportSize({ width, height }); await expect.poll(letters).toBe(usual);
  await page.setViewportSize({ width, height: height - 200 }); await expect.poll(letters).toBeLessThan(usual);
  assert.doesNotMatch(await page.evaluate(misfits), /out of its pane|off the side/);
  await page.keyboard.type("honk"); await wait("honk");
  await tap("^X"); await wait("Save modified");
  await tap("^C"); await wait("Cancelled");
  await tap("^X"); await wait("Save modified");
  await tap("N No"); await page.waitForFunction(() => quest.turns === 1 && quest.idle);
  await expect.poll(() => page.evaluate(misfits), { timeout: 5000 }).not.toMatch(/out of its pane|off the side|wrong font/);
  assert.equal((await robot.see()).at.join("."), "27.2");
  await clean(robot);
});

test("locked folders stay locked", async ({ page }) => {
  const robot = await open(page, "name=sam&at=33.1");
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
});

test("the beginning: rain, a name, the password and the rabbit @phone", async ({ page }) => {
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/?mute&rate=20");
  const says = (words) => page.waitForFunction((w) => quest.terminal.text().includes(w) && quest.terminal.waiting, words, { timeout: 60_000 });
  const enter = async (line, words) => { await page.keyboard.type(line); await page.keyboard.press("Enter"); await says(words); };
  await says("Your name:");
  await enter("", "Type a cool name.");
  await enter("sam!", "Just one word, letters or numbers! Try again.");
  await enter("Sam", "Press [ENTER] to see them spark.");
  await enter("", "Press [ENTER] to go deeper.");
  await enter("", "Type the password in human letters.");
  await enter("mum", "Not the correct password, keep trying!");
  await enter("KANO", "then [ENTER]");
  assert.match(await page.evaluate(() => quest.terminal.text()), /Sam, follow the white rabbit/);
  await enter("cd home", "There's no rabbit here, try again!");
  await enter("ls", "rabbithole");
  await page.keyboard.type("cd rabbithole"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => quest.at && quest.idle, null, { timeout: 60_000 });
  assert.match(await page.evaluate(() => quest.story.text()), /^INTRODUCTION.*Hello Sam/s);
  assert.doesNotMatch(await page.evaluate(misfits), /out of its pane|under the spells/); // sized again after the intro
  assert.deepEqual([...problems, ...(await page.evaluate(() => quest.errors))], []);
});

test("coming back: progress is kept, and the menu goes where it says @phone", async ({ page }) => {
  await page.goto("/icon.png");
  await page.evaluate(() => localStorage.setItem("terminal-quest", JSON.stringify({ name: "sam", state: '{"level": 12}' })));
  await page.goto("/?mute&rate=2000");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await expect(button("CONTINUE STORY")).toBeFocused({ timeout: 60_000 });
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  await expect(page.locator("#menu")).toContainText("Chapter 1: Start exploring");
  await page.keyboard.press("ArrowRight"); await expect(button("2")).toBeFocused();
  await expect(page.locator("#menu")).toContainText("Challenge 10 to Challenge 16");
  await expect(button("3")).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(button("13")).toBeEnabled(); await expect(button("14")).toBeDisabled();
  await button("<- BACK").click(); await button("<- BACK").click(); await button("CONTINUE STORY").click();
  await page.waitForFunction(() => quest.idle && quest.at, null, { timeout: 30_000 });
  assert.equal((await page.evaluate(() => quest.at)).join("."), "13.1");
});

test("finishing a challenge is remembered", async ({ page }) => {
  const robot = await open(page, "name=sam&at=1.1");
  await play(robot, 3);
  await page.goto("/?mute&rate=2000");
  await page.getByRole("button", { name: "CONTINUE STORY" }).click({ timeout: 60_000 });
  await page.waitForFunction(() => quest.idle && quest.at, null, { timeout: 30_000 });
  assert.equal((await page.evaluate(() => quest.at)).join("."), "3.1");
});

const keep = (page, save) => page.goto("/icon.png").then(() => page.evaluate((s) => localStorage.setItem("terminal-quest", s), save));
const level = (page) => page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem("terminal-quest")).state).level);

test("progress survives playing the beginning again, and an older tab", async ({ page }) => {
  await keep(page, JSON.stringify({ name: "sam", state: '{"level": 12}' }));
  await page.goto("/?intro&mute&rate=50");
  for (const [words, line] of [["Your name:", "sam"], ["see them spark.", ""], ["go deeper.", ""], ["human letters.", "kano"], ["then [ENTER]", "cd rabbithole"]]) {
    await page.waitForFunction((w) => window.quest?.terminal.text().includes(w) && quest.terminal.waiting, words, { timeout: 60_000 });
    await page.keyboard.type(line); await page.keyboard.press("Enter");
  }
  await page.waitForFunction(() => quest.at && quest.idle, null, { timeout: 60_000 });
  assert.equal(await level(page), 12);
  await page.evaluate(() => localStorage.setItem("terminal-quest", JSON.stringify({ name: "sam", state: '{"level": 20}' })));
  await page.keyboard.type("lx"); await page.locator("#story").click(); // typing still reaches the terminal
  await page.keyboard.press("Backspace"); await page.keyboard.type("s"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => quest.turns === 1);
  assert.match(await page.evaluate(() => quest.terminal.text()), /\$ ls(\n|$)/);
  assert.equal(await level(page), 20);
});

test("a damaged save starts afresh, and a failed download says so", async ({ page }) => {
  await keep(page, JSON.stringify({ name: "sam", state: '{"lev' }));
  await page.route("**/coreutils.wasm", (route) => route.fulfill({ status: 503 }));
  await page.goto("/?mute&rate=50");
  await page.waitForFunction(() => window.quest?.terminal.text().includes("Your name:") && quest.terminal.waiting, null, { timeout: 60_000 });
  await page.keyboard.type("sam"); await page.keyboard.press("Enter");
  await expect(page.getByText("Couldn't load.")).toBeVisible({ timeout: 60_000 });
  await page.unrouteAll();
  await page.route("**/pyodide.asm.wasm", (route) => route.abort());
  await page.goto("/?mute&name=sam");
  await expect(page.getByText("Couldn't load.")).toBeVisible({ timeout: 60_000 });
});

test("the story is typed at the original's speed", async ({ page }) => {
  await page.goto("/?mute&name=sam&at=2.2");
  await page.waitForFunction(() => window.quest?.idle, null, { timeout: 60_000 });
  await page.keyboard.type("ls wardrobe"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => quest.at[1] === 3 && quest.terminal.locked);
  const begun = Date.now();
  await page.keyboard.type("early"); // typed while the story is still being told
  await page.waitForFunction(() => quest.idle, null, { timeout: 20_000 });
  const took = Date.now() - begun, text = (await page.evaluate(() => quest.story.text())).replace("CHALLENGE 2", "");
  const wanted = text.replace(/\n/g, "").length * 25 + (text.split("\n").length - 1) * 150;
  assert.ok(Math.abs(took - wanted) < wanted * 0.2, `typing took ${took}ms; the original takes about ${wanted}ms`);
  assert.doesNotMatch(await page.evaluate(() => quest.terminal.text()), /early/, "keys wait until the story is told");
});

/** What doesn't fit in the window, in words. */
const misfits = () => {
  const box = (s) => document.querySelector(s).getBoundingClientRect(), { cols, rows } = quest.terminal.term;
  const spells = [...document.querySelectorAll(".spell")].map((e) => e.getBoundingClientRect()), screen = box(".xterm-screen"), story = box("#story");
  const letter = document.createElement("span");
  letter.textContent = "x".repeat(50); letter.style.cssText = "position:absolute;white-space:pre";
  document.querySelector("#story").append(letter);
  const width = letter.getBoundingClientRect().width / 50; letter.remove();
  return [
    spells.length < 9 && "spells are missing", Math.max(...spells.map((r) => r.right)) > innerWidth && innerWidth > 860 && "spells run off the side",
    Math.max(...spells.map((r) => r.bottom)) > innerHeight && "spells run off the bottom", screen.right > innerWidth && "the terminal runs off the side",
    Math.max(screen.bottom, ...[...document.querySelectorAll(".xterm .scrollbar.visible")].map((e) => e.getBoundingClientRect().bottom)) > box("#terminal").bottom && "the terminal runs out of its pane", story.bottom > box("#spells").top + 1 && "the story runs under the spells",
    (cols < 46 || rows < 14) && `the terminal is only ${cols} by ${rows}`, Math.abs(screen.width / cols - width) > 0.6 && "the terminal measured the wrong font",
  ].filter(Boolean).join(", ");
};

test("everything fits, from a small laptop to a big screen", async ({ page }) => {
  const robot = await open(page, "name=sam&at=44.1");
  await expect.poll(() => page.evaluate(misfits), { message: "as it starts", timeout: 5000 }).toBe("");
  for (const [width, height] of [[1024, 600], [1280, 720], [1366, 650], [1920, 1080], [2560, 1300], [800, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(misfits), { message: `${width} by ${height}`, timeout: 5000 }).toBe("");
  }
  await clean(robot);
});

test("caps lock warning", async ({ page }) => {
  await open(page, "name=sam&at=1.1");
  const press = (on) => page.evaluate((modifierCapsLock) => dispatchEvent(new KeyboardEvent("keydown", { key: "a", modifierCapsLock })), on);
  await press(true); await expect(page.getByText("Watch out, Caps Lock is activated")).toBeVisible();
  await press(false); await expect(page.getByText("Watch out, Caps Lock is activated")).toBeHidden();
});
