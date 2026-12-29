# Terminal Quest on the web

Kano's [Terminal Quest](https://github.com/KanoComputing/terminal-quest) running in a browser: its own Python game, the real
GNU commands and Kano's nano, all compiled to WebAssembly. No server and no virtual machine. This is an unofficial fan project.

    npm install
    npm run build
    npm run preview

`?skin=` picks a look: `original`, `polished`, `boxes`, `book` or `column`. Progress is kept in the browser.

- `game/` is Kano's code, unchanged. `game/web/bridge.py` connects it to the page.
- `src/` is the page. `wasm/build.sh` rebuilds the commands and nano; the results are in `wasm/dist/`.
- `npm test` has a robot play every challenge, then checks mistakes, keys, nano, saving, timing and layout.
  It needs Playwright. `tests/browsers.sh` does the same in Firefox and WebKit.

The game is GPL-2.0 (`game/LICENSE`); nano and coreutils are GPL-3.0. Sound credits are in `game/media/`.
