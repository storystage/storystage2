#!/bin/bash
# A trial only: a film that brings its own model, opened, played and exported in the built app on one
# of GitHub's Macs. The film is ours, made by a script: a pink figure that turns round.
mkdir -p seen; app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
films="$HOME/Library/Application Support/org.storystage.storystage2/classes/pupils/device/production-pinkspinner"
swiftc -O .github/mac-trial/press.swift -o /tmp/press || exit 1
hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg > /dev/null
mkdir -p "$films"; cp .github/mac-trial/moving.storystage "$films/v-one.storystage"
cat > "$films/meta.json" <<J
{"layout":2,"name":"The pink spinner","current":{"file":"v-one.storystage","savedAt":"2026-12-29T12:00:00.000Z","bytes":$(stat -f %z "$films/v-one.storystage"),"kept":[]},"backups":[],"original":null}
J
n=10
look() { n=$((n+1)); perl -e 'alarm 15; exec @ARGV' screencapture -x "seen/$n-$1.png"; }
words() { look "$1"; echo "[$1] $(/tmp/press "seen/$n-$1.png" . read | cut -c1-700)"; }
press() { for _ in 1 2 3 4 5 6; do look "before-$2"; /tmp/press "seen/$n-before-$2.png" "$1" $3 && return; sleep 5; done; }
"$bin" > seen/own-app.log 2>&1 & sleep 20
press "pink spinner" film; sleep 6; words opened
press "STAGE" stage; sleep 15; words stage
press "SCREENING" screening; sleep 12; words screening
press "^\W*Play$" play; sleep 2; look playing-1; sleep 2; look playing-2; sleep 6
press "Export film" export; sleep 10; words dialog
press "Export film" make last; for i in 1 2 3 4 5 6 7 8; do sleep 12; words "making-$i"; /tmp/press "seen/$n-making-$i.png" "is made|Choose a folder|where to save|Save As|saved" read | grep -qiE "is made|choose a folder|save as|saved in" && break; done
press "Choose a folder|^Save$|^Open$|^Choose$" folder last; sleep 5; words folder
osascript -e 'tell application "System Events" to keystroke return' ; sleep 6; words end
find ~ -maxdepth 4 \( -name '*.mp4' -o -name '*.vtt' -o -name '*.srt' \) -newer "$films/meta.json" 2>/dev/null | while read -r f; do ls -l "$f"; cp "$f" seen/; done
pgrep -lx storystage-desktop || echo "not running"
echo "== crashes"; find ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null
pkill -x storystage-desktop; head -c 3000 seen/own-app.log; exit 0
