# Terminal Quest on the web

Kano's [Terminal Quest](https://github.com/KanoComputing/terminal-quest), and the white rabbit that used to lead to it, running
in a browser at [quest.zsrobinson.com](https://quest.zsrobinson.com). It is Kano's own Python game with the real GNU commands
and Kano's nano, all running as WebAssembly. A small shell in JavaScript handles `echo` and the scripts the player writes. There is no server and no virtual machine. This is an unofficial fan project.

```sh
npm install
npm run build
npm run preview
```

Progress is kept in the browser. `?intro` plays the beginning again without losing it.

- `game/` is Kano's game, taken unchanged from [Brent Gardner's Python 3 port](https://github.com/bggardner/terminal-quest).
  Only `game/web/bridge.py`, which connects it to the page, and `game/sounds-mp3/`, made from Kano's sounds, are new.
- `src/` is the page. `src/intro.js` and `src/menu.js` follow Kano's originals.
- `wasm/build.sh` rebuilds the commands and nano. The results are kept in `wasm/dist/`, so a normal build doesn't need it.

## Tests

`npm test` plays the whole game in Chromium, Firefox and WebKit, then checks the beginning, the menu, mistakes, keys, nano,
saving, timing and layout. It needs `npm run build` first, and `npx playwright install` once.

The tests type every answer, so `tests/` spoils the story.

## Deployment

Pushing to `main` deploys, through [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/):

- Production branch: `main`. Root directory: `/`.
- Build command: `npm run build`. Deploy command: `npx wrangler deploy`.

The addresses are in `wrangler.jsonc`. `worker/index.js` redirects `terminal-quest.zsrobinson.com`. GitHub Actions runs the tests
and needs no Cloudflare credentials.

## Credits

Terminal Quest and the introduction are Copyright Kano Computing Ltd. and licensed under the GNU GPL v2 (`game/LICENSE`), and so
is the rest of this repository. nano and the GNU coreutils are separate programs under the GPL v3; `wasm/` has their sources or
says where they come from. Sound credits are in `game/media/`.

It also stands on [Pyodide](https://pyodide.org) (MPL 2.0), [just-bash](https://www.npmjs.com/package/just-bash) (Apache 2.0),
[xterm.js](https://xtermjs.org) and [xterm-pty](https://www.npmjs.com/package/xterm-pty) (MIT), and the DejaVu Sans Mono and
Nunito fonts.
