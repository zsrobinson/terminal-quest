// npm test [chromium firefox webkit] [name of a check]   Plays the whole game and checks the parts a playthrough does not reach.
import { createRequire } from "node:module";
import { preview } from "vite";
import * as checks from "./checks.mjs";

const playwright = createRequire(import.meta.url)("playwright");
const names = process.argv.slice(2).filter((a) => /^(chromium|firefox|webkit)$/.test(a));
const only = process.argv.slice(2).filter((a) => !names.includes(a));
const server = await preview({ preview: { port: 0 }, logLevel: "error" });
const url = `http://localhost:${server.httpServer.address().port}`;
let failed = 0;
for (const name of names.length ? names : ["chromium"]) {
  const browser = await playwright[name].launch();
  const jobs = Object.entries(checks).filter(([n]) => !only.length || only.some((o) => n.includes(o)));
  while (jobs.length) { // three at a time: each one is a whole copy of the game
    await Promise.all(jobs.splice(0, 3).map(async ([check, run]) => {
      const start = Date.now();
      try {
        const note = await run(browser, url, name);
        console.log(`ok    ${name}  ${check}  ${((Date.now() - start) / 1000).toFixed(1)}s  ${note ?? ""}`);
      } catch (e) {
        failed++;
        console.log(`FAIL  ${name}  ${check}\n      ${String(e.message).split("\n").slice(0, 12).join("\n      ")}`);
      }
    }));
  }
  await browser.close();
}
await server.close();
process.exit(failed ? 1 : 0);
