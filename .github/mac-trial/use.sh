#!/bin/bash
# A trial only: uses the app as somebody would, quits it, opens it again, and exports a film.
bin=apps/desktop/src-tauri/target/debug/storystage-desktop; mkdir -p seen
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
ask() { limit 20 osascript "$@" 2>&1; }
front() { ask -e 'tell application "System Events" to set frontmost of process "storystage-desktop" to true' > /dev/null; }
until_says() { for _ in $(seq 1 "$2"); do grep -q "$1" app.log && return 0; sleep 1; done; echo "never said $1"; return 1; }
"$bin" > app.log 2>&1 & until_says "QUIT NOW" 90
front; ask -e 'tell application "System Events" to keystroke "q" using command down'
for i in $(seq 1 100); do pgrep -x storystage-desktop > /dev/null || { echo "closed after about $((i / 5)) s"; break; }; sleep 0.2; done
pgrep -x storystage-desktop && { echo "STILL OPEN"; screencapture -x seen/still-open.png; pkill -x storystage-desktop; }
mv app.log first.log; echo "== first"; cat first.log
find ~/Library/Application\ Support/org.storystage.storystage2 -type f 2>/dev/null | head
: > app.log; "$bin" >> app.log 2>&1 &
shot() { until_says "LOOK $1" "$2" && { sleep 1; limit 15 screencapture -x "seen/$1.png"; }; }
shot stage 180; shot backstage 60; shot film 150
if until_says EXPORTING 90; then
  for i in $(seq 1 125); do
    grep -q "LOOK exported" app.log && break
    panel=$(ask -e 'tell application "System Events" to tell process "storystage-desktop" to get {name, subrole} of windows' -e 'tell application "System Events" to tell process "storystage-desktop" to get count of sheets of windows')
    [ "$panel" != "$last" ] && echo "windows at $((i * 8)) s: $panel"; last="$panel"
    if echo "$panel" | tail -n 1 | grep -q "^[1-9]"; then sleep 2; limit 15 screencapture -x seen/save.png; front; ask -e 'tell application "System Events" to key code 36'; sleep 4; limit 15 screencapture -x seen/after-save.png; fi
    sleep 7
  done
fi
until_says DONE 60; limit 15 screencapture -x seen/end.png; pkill -x storystage-desktop
echo "== second"; cat app.log
echo "== files"; find ~/Documents ~/Desktop ~/Downloads ~/Movies -type f -newer first.log 2>/dev/null | while read -r f; do ls -l "$f"; done
f=$(find ~/Documents ~/Desktop ~/Downloads ~/Movies -name '*.mp4' -newer first.log 2>/dev/null | head -n 1); [ -n "$f" ] && { cp "$f" seen/film.mp4; mdls -name kMDItemCodecs -name kMDItemDurationSeconds -name kMDItemPixelHeight "$f"; afinfo "$f" | head -n 12; }
exit 0
