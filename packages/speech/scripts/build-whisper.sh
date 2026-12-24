#!/usr/bin/env bash
# Builds whisper.cpp to WebAssembly for dictation (docs/spec/06-speech.md section 1.2), from
# pinned sources. Writes whisper.js (the WebAssembly is inside it), its licence, VERSION.txt and
# SHA256SUMS. CI only: it needs Emscripten, and this PC can't build it.
#
#   build-whisper.sh <work-dir> <out-dir>
#
# Settings, each a change to whisper.cpp's own example, applied and checked:
#   WHISPER_INITIAL_MEMORY  memory at start (the example's is 512MB; spec 06 asks for less)
#   WHISPER_MAXIMUM_MEMORY  the most it may grow to (the example's is 2000MB)
#   WHISPER_INCOMING=1      add mainScriptUrlOrBlob to Emscripten's own list of module settings it
#                           reads, so whisper's threads load whisper.js, not the worker's script.
#                           The rest of the list stays as Emscripten 6.0.13 has it: a shorter list
#                           hangs whisper's threads (CI, 8 Nov 2026)
# Three more, for the device page's trials of the slow first take (Chromebook, 23 Dec 2026). Their
# defaults leave the build as the apps have it, and they join VERSION.txt only when changed:
#   WHISPER_SINGLE_FILE=0   the WebAssembly in its own file, libmain.wasm, which Chrome compiles
#                           as it downloads and may keep compiled
#   WHISPER_POOL=N          start N of whisper's threads while it loads, not at the first take
#   WHISPER_AUDIO_CTX=1     add set_audio_ctx(n) to the example's functions, so a take can use
#                           a shorter window than whisper's 30 seconds (whisper.cpp's audio_ctx)
set -euo pipefail

WHISPER_VERSION=v1.9.5
# The commit the tag points to, so a moved tag can't change what is built.
WHISPER_COMMIT=d1be6fde11ac6e0407606b4e42fe72d34add8037
EMSDK_VERSION=6.0.13
# Spec 06 section 1.2: 64 MB at start, 1 GB at most. To measure at M1.
INITIAL_MEMORY="${WHISPER_INITIAL_MEMORY:-64MB}"
MAXIMUM_MEMORY="${WHISPER_MAXIMUM_MEMORY:-1024MB}"
INCOMING="${WHISPER_INCOMING:-1}"
SINGLE_FILE="${WHISPER_SINGLE_FILE:-1}"
POOL="${WHISPER_POOL:-0}"
AUDIO_CTX="${WHISPER_AUDIO_CTX:-0}"
SETTINGS="INITIAL_MEMORY=$INITIAL_MEMORY, MAXIMUM_MEMORY=$MAXIMUM_MEMORY, INCOMING=$INCOMING"
[ "$SINGLE_FILE" = 1 ] || SETTINGS="$SETTINGS, SINGLE_FILE=$SINGLE_FILE"
[ "$POOL" = 0 ] || SETTINGS="$SETTINGS, POOL=$POOL"
[ "$AUDIO_CTX" = 0 ] || SETTINGS="$SETTINGS, AUDIO_CTX=$AUDIO_CTX"

WORK="${1:?work dir}"
OUT="${2:?out dir}"
mkdir -p "$WORK" "$OUT"
TAG=$(echo "$SETTINGS" | tr -c 'A-Za-z0-9' '-')
BUILT="$WORK/whisper-build-$TAG"

if [ ! -f "$BUILT/whisper.js" ]; then
  [ -d "$WORK/emsdk" ] || git clone -q --depth 1 https://github.com/emscripten-core/emsdk "$WORK/emsdk"
  (cd "$WORK/emsdk" && ./emsdk install "$EMSDK_VERSION" > /dev/null && ./emsdk activate "$EMSDK_VERSION" > /dev/null)
  # shellcheck disable=SC1091
  source "$WORK/emsdk/emsdk_env.sh" > /dev/null

  if [ ! -d "$WORK/whisper.cpp" ]; then
    git clone -q --depth 1 --branch "$WHISPER_VERSION" https://github.com/ggml-org/whisper.cpp "$WORK/whisper.cpp"
  fi
  actual=$(git -C "$WORK/whisper.cpp" rev-parse HEAD)
  [ "$actual" = "$WHISPER_COMMIT" ] || { echo "whisper.cpp $WHISPER_VERSION is $actual, not $WHISPER_COMMIT"; exit 1; }

  cmake_file="$WORK/whisper.cpp/examples/whisper.wasm/CMakeLists.txt"
  git -C "$WORK/whisper.cpp" checkout -q -- examples/whisper.wasm/CMakeLists.txt
  # Always: export the file system, which hands over the model.
  sed -i "s/'print', 'printErr', 'ccall', 'cwrap', 'HEAPU8'/'print', 'printErr', 'ccall', 'cwrap', 'HEAPU8', 'FS'/" "$cmake_file"
  grep -q "'HEAPU8', 'FS'" "$cmake_file"
  sed -i -e "s/INITIAL_MEMORY=512MB/INITIAL_MEMORY=$INITIAL_MEMORY/" -e "s/MAXIMUM_MEMORY=2000MB/MAXIMUM_MEMORY=$MAXIMUM_MEMORY/" "$cmake_file"
  grep -q "INITIAL_MEMORY=$INITIAL_MEMORY" "$cmake_file"
  grep -q "MAXIMUM_MEMORY=$MAXIMUM_MEMORY" "$cmake_file"
  if [ "$INCOMING" = 1 ]; then
    sed -i 's/-s FORCE_FILESYSTEM=1/-s FORCE_FILESYSTEM=1 -s INCOMING_MODULE_JS_API=\\"[ENVIRONMENT,arguments,canvas,dynamicLibraries,elementPointerLock,instantiateWasm,locateFile,monitorRunDependencies,noExitRuntime,noInitialRun,onAbort,onExit,onRuntimeInitialized,postRun,preInit,preRun,print,printErr,setStatus,statusMessage,stderr,stdin,stdout,thisProgram,wasm,websocket,mainScriptUrlOrBlob]\\"/' "$cmake_file"
    grep -qF 'INCOMING_MODULE_JS_API=\"[ENVIRONMENT,arguments,canvas,dynamicLibraries,elementPointerLock,instantiateWasm,locateFile,monitorRunDependencies,noExitRuntime,noInitialRun,onAbort,onExit,onRuntimeInitialized,postRun,preInit,preRun,print,printErr,setStatus,statusMessage,stderr,stdin,stdout,thisProgram,wasm,websocket,mainScriptUrlOrBlob]\"' "$cmake_file"
  fi

  if [ "$POOL" != 0 ]; then
    sed -i "s/-s PTHREAD_POOL_SIZE_STRICT=0/-s PTHREAD_POOL_SIZE_STRICT=0 -s PTHREAD_POOL_SIZE=$POOL/" "$cmake_file"
    grep -q "PTHREAD_POOL_SIZE=$POOL" "$cmake_file"
  fi
  binding="$WORK/whisper.cpp/examples/whisper.wasm/emscripten.cpp"
  git -C "$WORK/whisper.cpp" checkout -q -- examples/whisper.wasm/emscripten.cpp
  if [ "$AUDIO_CTX" = 1 ]; then
    # The window is read where full_default makes its parameters, before whisper's thread starts.
    # So is whether whisper decodes a take again when its words look wrong (its temperature
    # fallback): with 0 for the step, whisper.cpp decodes once (src/whisper.cpp, whisper_full).
    sed -i 's/^std::thread g_worker;$/std::thread g_worker;\nstatic int g_audio_ctx = 0;\nstatic bool g_fallback = true;/' "$binding"
    sed -i 's/^\(\s*\)params.offset_ms        = 0;$/\1params.offset_ms        = 0;\n\1params.audio_ctx        = g_audio_ctx;\n\1if (!g_fallback) params.temperature_inc = 0.0f;/' "$binding"
    sed -i 's/^\(\s*\)emscripten::function("full_default",/\1emscripten::function("set_audio_ctx", emscripten::optional_override([](int n) { g_audio_ctx = n; }));\n\1emscripten::function("set_fallback", emscripten::optional_override([](bool on) { g_fallback = on; }));\n\n&/' "$binding"
    grep -q '^static int g_audio_ctx = 0;$' "$binding"
    grep -q '^static bool g_fallback = true;$' "$binding"
    grep -q 'params.audio_ctx        = g_audio_ctx;' "$binding"
    grep -q 'if (!g_fallback) params.temperature_inc = 0.0f;' "$binding"
    grep -q 'emscripten::function("set_audio_ctx"' "$binding"
    grep -q 'emscripten::function("set_fallback"' "$binding"
  fi
  if [ "$SINGLE_FILE" = 1 ]; then SINGLE=ON; else SINGLE=OFF; fi

  rm -rf "$WORK/whisper.cpp/build-em"
  (cd "$WORK/whisper.cpp" &&
    emcmake cmake -B build-em -DCMAKE_BUILD_TYPE=Release -DWHISPER_WASM_SINGLE_FILE=$SINGLE > /dev/null &&
    cmake --build build-em -j"$(nproc)" --target libmain > /dev/null)

  mkdir -p "$BUILT"
  if [ "$SINGLE_FILE" = 1 ]; then
    cp "$WORK/whisper.cpp/build-em/bin/whisper.wasm/main.js" "$BUILT/whisper.js"
  else
    # whisper.js asks for libmain.wasm beside itself (the worker's locateFile).
    cp "$WORK/whisper.cpp/build-em/bin/libmain.js" "$BUILT/whisper.js"
    cp "$WORK/whisper.cpp/build-em/bin/libmain.wasm" "$BUILT/libmain.wasm"
  fi
  cp "$WORK/whisper.cpp/LICENSE" "$BUILT/LICENSE-whisper.cpp.txt"
  cp "$WORK/whisper.cpp/samples/jfk.wav" "$WORK/jfk.wav"
  echo "whisper.cpp $WHISPER_VERSION ($WHISPER_COMMIT), Emscripten $EMSDK_VERSION, $SETTINGS" > "$BUILT/VERSION.txt"
fi

cp "$BUILT/whisper.js" "$BUILT/LICENSE-whisper.cpp.txt" "$BUILT/VERSION.txt" "$OUT/"
if [ "$SINGLE_FILE" = 1 ]; then
  (cd "$OUT" && sha256sum whisper.js > SHA256SUMS)
else
  cp "$BUILT/libmain.wasm" "$OUT/"
  (cd "$OUT" && sha256sum whisper.js libmain.wasm > SHA256SUMS)
fi
cat "$OUT/VERSION.txt" "$OUT/SHA256SUMS"
