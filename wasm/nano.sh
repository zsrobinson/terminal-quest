#!/bin/bash
# Runs inside the emscripten/emsdk image; see build.sh. Produces out/nano.{js,wasm} from Kano's patched nano 2.2.6.
set -e; mkdir -p /b/nc; tar xzf /w/src/ncurses-6.5.tar.gz -C /b/nc --no-same-owner --strip-components=1; cd /b/nc
emconfigure ./configure --host=wasm32-unknown-emscripten --without-cxx --without-cxx-binding --without-ada --without-progs --without-tests --without-manpages --without-debug --disable-stripping --with-fallbacks=xterm,xterm-256color --disable-widec --prefix=/b/p CFLAGS="-Os -w" > /w/out/nc-configure.log 2>&1
emmake make -j3 > /w/out/nc-make.log 2>&1; make install.includes install.libs >> /w/out/nc-make.log 2>&1
cp -r /w/src/nano-2.2.6 /b/nano; cd /b/nano; (make distclean || true) >/dev/null 2>&1
emconfigure ./configure --host=i686-pc-linux-gnu --disable-nls --disable-utf8 CFLAGS="-Os -std=gnu89 -w -fcommon -I/b/p/include -I/b/p/include/ncurses" LDFLAGS="-L/b/p/lib" LIBS="-lncurses" > /w/out/nano-configure.log 2>&1
emmake make -C src LDFLAGS="-L/b/p/lib -sASYNCIFY -sASYNCIFY_STACK_SIZE=65536 -sALLOW_MEMORY_GROWTH -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker -sEXPORTED_RUNTIME_METHODS=ENV,FS,callMain,TTY,PROXYFS -sFORCE_FILESYSTEM -lproxyfs.js --js-library=/w/src/emscripten-pty.js -sEXIT_RUNTIME -sINVOKE_RUN=0" > /w/out/nano-make.log 2>&1 || true
cp src/nano /w/out/nano.js; cp src/nano.wasm /w/out/
