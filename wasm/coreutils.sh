#!/bin/bash
# Runs inside the emscripten/emsdk image; see build.sh. Produces out/coreutils.{js,wasm}.
set -e; mkdir -p /b/cu; tar xJf /w/src/coreutils-9.5.tar.xz -C /b/cu --no-same-owner --strip-components=1; cd /b/cu
NAMES="-Dgetpwuid=tq_getpwuid -Dgetpwnam=tq_getpwnam -Dgetgrgid=tq_getgrgid -Dgetgrnam=tq_getgrnam"
emcc -Os $NAMES -c /w/user.c -o /b/user.o
export FORCE_UNSAFE_CONFIGURE=1 gl_cv_func_getgroups_works=yes
SKIP=stdbuf,arch,hostname,coreutils,kill,uptime,pinky,users,who,timeout,nohup,nice,chroot,stty,df,su,sort,tail
emconfigure ./configure --build=x86_64-pc-linux-gnu --host=wasm32-unknown-emscripten --disable-nls --disable-threads --without-libgmp --without-openssl --enable-single-binary=symlinks --enable-no-install-program=$SKIP CFLAGS="-Os -w" > /w/out/configure.log 2>&1
emmake make -j3 -k CFLAGS="-Os -w $NAMES" LDFLAGS="/b/user.o -sALLOW_MEMORY_GROWTH -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker -sEXPORTED_RUNTIME_METHODS=ENV,FS,callMain,PROXYFS -sFORCE_FILESYSTEM -lproxyfs.js -sEXIT_RUNTIME -sINVOKE_RUN=0" > /w/out/make.log 2>&1 || true
cp src/coreutils /w/out/coreutils.js; cp src/coreutils.wasm /w/out/
