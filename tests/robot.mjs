// A player made of code. It sees only what a person sees, types on the real keyboard, and follows the game's hints.
import { readFileSync } from "node:fs";

const helper = readFileSync(new URL("player.py", import.meta.url), "utf8");

export async function open(browser, url, query = "", { width = 1280, height = 800, scale = 1 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  const page = await context.newPage(), problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("requestfailed", (r) => problems.push(`failed to load ${r.url()}`));
  await page.goto(`${url}/?${query}`);
  const robot = {
    page, problems,
    idle: (timeout = 15000) => page.waitForFunction(() => window.quest?.idle || window.quest?.over, null, { timeout }),
    async type(line) {
      const before = await page.evaluate(() => quest.turns);
      await page.keyboard.type(line);
      await page.keyboard.press("Enter");
      await page.waitForFunction((n) => quest.over || ((quest.turns > n || quest.asking) && quest.idle), before, { timeout: 20000 });
    },
    see: async () => JSON.parse(await page.evaluate(() => quest.python("import bridge; look(bridge.game)"))),
    screen: () => page.evaluate(() => new Promise((done) => quest.terminal.term.write("", () => done(quest.terminal.text())))),
    story: () => page.evaluate(() => quest.story.text()),
    over: () => page.evaluate(() => quest.over),
    errors: async () => [...problems, ...(await page.evaluate(() => quest.errors))],
  };
  await robot.idle(40000);
  await page.evaluate((code) => quest.python(code), helper);
  return robot;
}

/** Writes the wanted text in nano and saves it, checking the hints on the way. */
export async function useNano(robot, line, { name, text }) {
  const { page } = robot;
  const hint = (words) => page.waitForFunction((w) => quest.story.text().trimEnd().split("\n").slice(-2).join(" ").includes(w) && !quest.terminal.locked, words, { timeout: 10000 });
  await page.keyboard.type(line);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /GNU nano/.test(quest.terminal.text()) && !quest.terminal.locked, null, { timeout: 10000 });
  if (!text) { await page.keyboard.press("Control+x"); return; }
  await page.waitForTimeout(150);
  for (let i = 0; i < 40; i++) await page.keyboard.press("Delete");
  await page.keyboard.type(text);
  await hint("Ctrl X");
  await page.keyboard.press("Control+x");
  await hint("Y");
  await page.keyboard.press("y");
  await hint("Enter");
  const before = await page.evaluate(() => quest.turns);
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => quest.over || (quest.turns > n && quest.idle), before, { timeout: 10000 });
}

/** Plays from wherever the game is until `stop` or the end. Returns the steps passed. */
export async function play(robot, stop = Infinity, each = async () => {}) {
  const { page } = robot, passed = [];
  while (true) {
    const step = await robot.see(), at = step.at.join(".");
    if (step.at[0] >= stop || (await robot.over())) return passed;
    await each(step);
    const tries = [...step.commands];
    if (!step.commands.length && step.end && step.end !== step.here) tries.push(`cd ${step.end}`);
    const tried = [];
    for (let i = 0; ; i++) {
      if (i > 30) throw new Error(`stuck at ${at}, having tried ${tried.join(" / ")}\n${(await robot.story()).slice(-400)}`);
      let line = tries.shift();
      if (line === undefined) { // ask for a hint by pressing Enter, then do what the yellow words say
        const yellow = await page.evaluate(() => [...document.querySelectorAll("#story .c-y")].map((e) => e.textContent));
        line = (i % 3 === 2 ? yellow.at(-2) : yellow.at(-1)) ?? "";
      }
      tried.push(line);
      if (/^nano\b/.test(line)) await useNano(robot, line, step.nano);
      else await robot.type(line);
      if (await page.evaluate(() => quest.asking)) await robot.type("kano");
      const now = (await robot.over()) ? "over" : (await robot.see()).at.join(".");
      if (now !== at) { passed.push(at); break; }
    }
  }
}
