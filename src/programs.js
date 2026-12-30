// The real programs behind the terminal, all sharing one set of files: Python's.
import { Bash, defineCommand } from "just-bash/browser";
import { openpty } from "xterm-pty";

const asset = (path) => new URL(import.meta.env.BASE_URL + path, location.href).href;
const module = (path) => import(/* @vite-ignore */ asset(path));
async function download(path) {
  const response = await fetch(asset(path));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.arrayBuffer();
}
const compile = async (path) => WebAssembly.compile(await download(path));

let py, files, coreutils, nano, user = "you";
const spares = [];
const STARTING = ["pyodide/pyodide.mjs", "pyodide/pyodide.asm.mjs", "pyodide/pyodide.asm.wasm", "pyodide/python_stdlib.zip", "game.tgz",
  "wasm/coreutils.js", "wasm/coreutils.wasm", "wasm/nano.js", "wasm/nano.wasm"];

/** Downloads everything into the browser's cache while the player is busy with something else. */
export const fetchEarly = () => STARTING.forEach((path) => download(path).catch(() => {})); // it is asked for again when it is needed

export async function loadPython() {
  const [{ loadPyodide }, game] = await Promise.all([
    module("pyodide/pyodide.mjs"),
    download("game.tgz"),
    download("pyodide/pyodide.asm.wasm"), // Pyodide never says when this fails. It takes it from the cache next.
  ]);
  py = await loadPyodide({ indexURL: asset("pyodide/") });
  files = py.FS;
  py.unpackArchive(game, "gztar", { extractDir: "/game" });
  // Emscripten ignores permissions unless asked. The later chapters need locked folders to stay locked.
  files.ignorePermissions = false;
  return py;
}

export async function loadPrograms() {
  const [c, cw, n, nw] = await Promise.all([
    module("wasm/coreutils.js"), compile("wasm/coreutils.wasm"), module("wasm/nano.js"), compile("wasm/nano.wasm"),
  ]);
  coreutils = { make: c.default, wasm: cw };
  nano = { make: n.default, wasm: nw };
}

export async function startPrograms(name) {
  user = name;
  await stock();
}

export const readFile = (path) => (files.analyzePath(path).exists ? files.readFile(path, { encoding: "utf8" }) : null);
export const writeFile = (path, text) => {
  files.mkdirTree(path.slice(0, path.lastIndexOf("/")));
  files.writeFile(path, text);
};

export const makeFolder = (path) => files.mkdirTree(path);
export const removeFolder = (path) => { try { files.rmdir(path); } catch { /* the player put something in it */ } };

const instantiate = (wasm) => (imports, done) => {
  WebAssembly.instantiate(wasm, imports).then((instance) => done(instance, wasm));
  return {};
};

function share(FS, PROXYFS) {
  FS.ignorePermissions = false;
  if (!FS.analyzePath("/home").exists) FS.mkdir("/home");
  FS.mount(PROXYFS, { root: "/home", fs: files }, "/home");
}

// ---- GNU coreutils. A program instance runs once, so a few are kept ready and `ls` can answer at once.

async function makeCoreutils() {
  const out = [], err = [];
  const m = await coreutils.make({
    noInitialRun: true,
    thisProgram: "coreutils",
    instantiateWasm: instantiate(coreutils.wasm),
    stdin: () => null,
    stdout: (c) => c !== null && out.push(c & 255),
    stderr: (c) => c !== null && err.push(c & 255),
    preRun: [(m) => { Object.assign(m.ENV, { USER: user, LANG: "C", TZ: "UTC" }); share(m.FS, m.PROXYFS); }],
  });
  return { m, out, err };
}

async function stock() {
  while (spares.length < 4) spares.push(await makeCoreutils());
}

const decode = (bytes) => new TextDecoder().decode(new Uint8Array(bytes));

export function runCommand(args, cwd) {
  const spare = spares.shift();
  if (!spare) throw new Error("no program ready");
  const { m, out, err } = spare;
  m.FS.chdir(cwd);
  try { m.callMain([`--coreutils-prog=${args[0]}`, ...args.slice(1)]); } catch (e) { if (e.name !== "ExitStatus") throw e; }
  // All the commands are one program, which signs its complaints "coreutils".
  return [decode(out), decode(err).replace(/(^|')coreutils(?=[: ])/gm, `$1${args[0]}`)];
}
export const ready = stock;

// ---- Nano, as patched by Kano to report what is on its screen

export async function runNano({ file, cwd }, { size, onData, write, onReport }) {
  const { master, slave } = openpty();
  let drawing = false;
  const draw = (data, done) => { drawing = true; write(data, () => { drawing = false; done(); }); }; // done() may draw more
  master.activate({ write: draw, onData, onBinary: () => ({ dispose() {} }), onResize: () => ({ dispose() {} }) }); // see fit() in window.js
  master.notifyResize(size.rows, size.cols);
  let closed;
  const exit = new Promise((resolve) => (closed = resolve)); // callMain returns as soon as nano first waits for a key
  const m = await nano.make({
    pty: slave,
    onExit: closed,
    noInitialRun: true,
    instantiateWasm: instantiate(nano.wasm),
    preRun: [(m) => {
      Object.assign(m.ENV, { TERM: "xterm-256color", USER: user });
      share(m.FS, m.PROXYFS);
      const device = m.FS.makedev(80, 0);
      let text = [];
      m.FS.registerDevice(device, {
        write(_, buffer, offset, length) { text.push(...buffer.subarray(offset, offset + length)); return length; },
        // Nano opens the pipe, writes one report and closes it.
        close() { if (text.length) { onReport(decode(text)); text = []; } },
      });
      m.FS.mkdev("/tmp/linux-story-nano-pipe", device);
      m.FS.chdir(cwd);
    }],
  });
  try {
    Promise.resolve(m.callMain(file.split(" ").filter(Boolean))).catch(closed);
  } catch (e) { if (e.name !== "ExitStatus") throw e; }
  await exit;
  while (drawing) await new Promise((next) => setTimeout(next)); // nano's last words put the terminal back as it was
  master.dispose();
}

// ---- Shell lines: `echo` with quotes and arrows, `mv` with stars, and the scripts the player writes

const ERRORS = { 2: "EACCES", 20: "EEXIST", 31: "EISDIR", 44: "ENOENT", 54: "ENOTDIR", 55: "ENOTEMPTY", 63: "EPERM" };
const guard = (path, action) => {
  try { return action(); } catch (e) {
    if (e.errno === undefined) throw e;
    const code = ERRORS[e.errno] ?? "EIO";
    throw Object.assign(new Error(`${code}: ${code === "EACCES" ? "permission denied" : code === "ENOENT" ? "no such file or directory" : "failed"}, '${path}'`), { code });
  }
};
const real = (names) => names.filter((n) => n !== "." && n !== "..");
const about = (s) => ({
  isFile: files.isFile(s.mode), isDirectory: files.isDir(s.mode), isSymbolicLink: files.isLink(s.mode),
  mode: s.mode & 0o7777, size: s.size, mtime: s.mtime,
});

const shellFiles = {
  readFile: async (p) => guard(p, () => files.readFile(p, { encoding: "utf8" })),
  readFileBuffer: async (p) => guard(p, () => files.readFile(p)),
  writeFile: async (p, text) => guard(p, () => files.writeFile(p, text)),
  appendFile: async (p, text) => guard(p, () => files.writeFile(p, text, { flags: "a" })),
  exists: async (p) => files.analyzePath(p).exists,
  stat: async (p) => guard(p, () => about(files.stat(p))),
  lstat: async (p) => guard(p, () => about(files.lstat(p))),
  mkdir: async (p, o) => guard(p, () => (o?.recursive ? files.mkdirTree(p) : files.mkdir(p))),
  readdir: async (p) => guard(p, () => real(files.readdir(p))),
  rm: async (p, o) => guard(p, () => {
    if (o?.force && !files.analyzePath(p).exists) return;
    const remove = (q) => {
      if (!files.isDir(files.lstat(q).mode)) return files.unlink(q);
      if (o?.recursive) real(files.readdir(q)).forEach((n) => remove(`${q}/${n}`));
      files.rmdir(q);
    };
    remove(p);
  }),
  cp: async (a, b) => guard(a, () => files.writeFile(b, files.readFile(a))),
  mv: async (a, b) => guard(a, () => files.rename(a, b)),
  chmod: async (p, mode) => guard(p, () => files.chmod(p, mode)),
  readlink: async (p) => guard(p, () => files.readlink(p)),
  realpath: async (p) => guard(p, () => files.lookupPath(p, { follow: true }).path),
  symlink: async (a, b) => guard(b, () => files.symlink(a, b)),
  link: async (a, b) => { throw new Error(`EPERM: operation not permitted, '${b}'`); },
  utimes: async () => {},
  getAllPaths: () => [],
  resolvePath(base, path) {
    const parts = [];
    for (const p of (path.startsWith("/") ? path : `${base}/${path}`).split("/"))
      if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p);
    return "/" + parts.join("/");
  },
};

/** Runs a shell line. Resolves to its text and the name of the animation it asked for, if any. */
export async function runShell({ line, cwd }) {
  let animation = null;
  // The one script that is not plain shell starts Python to play an animation.
  const python = defineCommand("python3", async (_, { stdin }) => {
    animation = /Animation\("([\w-]+)"\)/.exec(String(stdin))?.[1] ?? null;
    return { stdout: "", stderr: "", exitCode: 0 };
  });
  const shell = new Bash({ fs: shellFiles, cwd, env: { USER: user, HOME: `/home/${user}` }, customCommands: [python] });
  const { stdout, stderr } = await shell.exec(line);
  return { text: stdout + stderr.replace(/^bash: line \d+: /gm, "sh: "), animation };
}
