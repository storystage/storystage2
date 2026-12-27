#!/bin/bash
# A trial only: reads the finished file itself (S1's conditions), and what the open app listens to.
app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
ls -l dmg/*.dmg; shasum -a 256 dmg/*.dmg
hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg > /dev/null
plutil -p "$app/Contents/Info.plist" | grep -i "version\|identifier"
for arch in arm64 x86_64; do
  lipo "$bin" -thin $arch -output /tmp/one; strings -a /tmp/one > /tmp/one.txt; echo "== $arch: $(wc -l < /tmp/one.txt) strings"
  for w in remote-debugging RemoteDebugging dW50cnVzdGVkIGNvbW1lbnQ "LOOK " mac-trial test-endpoint STORYSTAGE_TEST; do echo "$w: $(grep -c -- "$w" /tmp/one.txt)"; done
  echo "control, words that must be there: tauri://localhost $(grep -c 'tauri://localhost' /tmp/one.txt), 0.0.1 $(grep -c '0\.0\.1' /tmp/one.txt); must not be there: 0.1.1 $(grep -c '0\.1\.1$' /tmp/one.txt)"
done
find "$app/Contents/Resources" -maxdepth 2 | head -n 20; find "$app" -type f | wc -l
echo "== the sound encoder: a file of its own, and nowhere in the program"; ls -l "$app/Contents/Resources/aac-encoder"
grep -c "aac-encoder-source-v1.66.8" /tmp/one.txt
"$bin" > /tmp/app.log 2>&1 & sleep 30; for p in $(pgrep -f "storystage-desktop|com.apple.WebKit"); do sudo lsof -nP -a -p "$p" -i 2>/dev/null; done; echo "== listening above, if anything"; cat /tmp/app.log; pkill -x storystage-desktop
echo "== somebody's own build of the encoder in its place"
codesign --verify --deep --strict "$app"; echo "signature before: $?"
echo "// changed" >> "$app/Contents/Resources/aac-encoder/mediabunny-aac-encoder.worker.js"
codesign --verify --deep --strict "$app"; echo "signature after the change: $?"
codesign --force --sign - --options runtime --preserve-metadata=entitlements "$app"; codesign --verify --deep --strict "$app"; echo "signature after signing again: $?"
codesign -d --entitlements - "$app" 2>/dev/null | grep -c audio-input
"$bin" > /tmp/app2.log 2>&1 & sleep 12; pgrep -x storystage-desktop > /dev/null && echo "it opens"; pkill -x storystage-desktop; exit 0
