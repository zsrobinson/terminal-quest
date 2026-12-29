#!/bin/bash
# Rebuilds the WebAssembly programs. Needs Docker. The results are committed, so this is only for changes.
# Sources: ftp.gnu.org coreutils-9.5.tar.xz and ncurses-6.5.tar.gz go in src/. nano-2.2.6 is Kano's patched copy.
set -e; cd "$(dirname "$0")"; mkdir -p out
for job in coreutils nano; do docker run --rm --network none --platform linux/amd64 -v "$PWD:/w" --tmpfs /b:exec,size=3g emscripten/emsdk bash "/w/$job.sh"; done
