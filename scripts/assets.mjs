// Collects everything the page loads at run time into public/. What it puts there is not committed.
import { execFileSync as run } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
for (const d of ["pyodide", "wasm", "sounds", "images"]) {
  rmSync(`public/${d}`, { recursive: true, force: true });
  mkdirSync(`public/${d}`, { recursive: true });
}
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"])
  if (existsSync(`node_modules/pyodide/${f}`)) cpSync(`node_modules/pyodide/${f}`, `public/pyodide/${f}`);
for (const f of ["coreutils.js", "coreutils.wasm", "nano.js", "nano.wasm"]) cpSync(`wasm/dist/${f}`, `public/wasm/${f}`);
cpSync("game/media/images", "public/images", { recursive: true });
cpSync("game/media/sounds/ATTRIBUTION", "public/sounds/ATTRIBUTION");
for (const f of readdirSync("game/sounds-mp3")) cpSync(`game/sounds-mp3/${f}`, `public/sounds/${f}`);
// The game reads its rules, story and ASCII art as files. Sounds and pictures are fetched by the page instead.
run("tar", ["--exclude=__pycache__", "--exclude=gtk3", "--exclude=sounds", "--exclude=images", "--sort=name", "--mtime=2018-06-01",
  "-czf", "public/game.tgz", "-C", "game", "linux_story", "kano", "kano_profile", "media", "rules", "web"]);
