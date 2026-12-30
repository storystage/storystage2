#!/bin/bash
# A trial only: the finished copy with two films, one with a model of its own (a pink figure that
# turns round, made by a script) and Splashdown, which has none. Then the first is exported.
mkdir -p seen; app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
all="$HOME/Library/Application Support/org.storystage.storystage2/classes/pupils/device"
swiftc -O .github/mac-trial/press.swift -o /tmp/press && swiftc -O .github/mac-trial/gl.swift -o /tmp/gl || exit 1
perl -e 'alarm 40; exec @ARGV' /tmp/gl
n=10; look() { n=$((n+1)); perl -e 'alarm 15; exec @ARGV' screencapture -x "seen/$n-$1.png"; }
words() { look "$1"; echo "[$1] $(/tmp/press "seen/$n-$1.png" . read | cut -c1-900)"; }
press() { for _ in 1 2 3 4; do look "before-$2"; /tmp/press "seen/$n-before-$2.png" "$1" $3 && return; sleep 4; done; return 1; }
says() { /tmp/press "$(ls -t seen/*.png | head -n 1)" . read | grep -qiE "$1"; }
echo "<h1 style='font-size:90px'>Safari shows words</h1>" > /tmp/plain.html; open -a Safari /tmp/plain.html; sleep 12; words safari; pkill -x Safari
hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg > /dev/null
put() { mkdir -p "$all/$1"; cp "$2" "$all/$1/v-one.storystage"; echo "{\"layout\":2,\"name\":\"$3\",\"current\":{\"file\":\"v-one.storystage\",\"savedAt\":\"2026-12-29T12:00:00.000Z\",\"bytes\":$(stat -f %z "$2"),\"kept\":[]},\"backups\":[],\"original\":null}" > "$all/$1/meta.json"; }
put production-pinkspinner .github/mac-trial/moving.storystage "The pink spinner"
put production-splashdown1 apps/studio/public/starters/splashdown.storystage "The plain one"
ready() { # opens a film, and says whether the Screening room gets it ready
  "$bin" >> seen/own-app.log 2>&1 & sleep 18; front
  press "$1" "$2-film" || return; sleep 7
  press "PRODUCTION|^\W*STAGE$" "$2-stage"; sleep 15; words "$2-stage"
  press "SCREENING" "$2-screening"; for _ in 1 2 3 4 5 6; do sleep 8; words "$2-screening"; says "went wrong" && { echo "RESULT $2: WENT WRONG"; return; }; says "getting the film ready" || break; done
  echo "RESULT $2: got ready"
}
front() { perl -e 'alarm 20; exec @ARGV' osascript -e 'tell application "System Events" to set frontmost of process "storystage-desktop" to true' 2>&1; sleep 2; }
sheets() { perl -e 'alarm 20; exec @ARGV' osascript -e 'tell application "System Events" to tell process "storystage-desktop" to get {name of windows, count of sheets of window 1}' 2>&1; }
shut() { pkill -x storystage-desktop; sleep 3; }
ready "pink spinner" own
press "^\W*Play$" play; sleep 2; look playing-1; sleep 1; look playing-2; sleep 1; look playing-3; sleep 9
if press "Export film" export; then
  sleep 5; press "Export film" make last
  for i in $(seq 1 30); do sleep 5; s=$(sheets); [ "$s" != "$was" ] && echo "windows after $((i * 5)) s: $s"; was="$s"; words "making-$i"; says "Save As|Where:|Tags" && break; [ "${s##*, }" != 0 ] && break; says "seconds left|Drawing every|Adding captions|Saving the" || [ $i -lt 4 ] || break; done
  perl -e 'alarm 20; exec @ARGV' osascript -e 'tell application "System Events" to key code 36' 2>&1; sleep 8; words saved
fi
find ~/Documents ~/Desktop ~/Downloads ~/Movies \( -name '*.mp4' -o -name '*.vtt' \) 2>/dev/null | while read -r f; do ls -l "$f"; cp "$f" seen/; done
pgrep -lx storystage-desktop || echo "not running"
echo "== crashes"; find ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null
shut; head -c 3000 seen/own-app.log; exit 0
