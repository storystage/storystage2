#!/bin/bash
# A trial only: a film that brings its own model, opened in the built app on one of GitHub's Macs.
# The film is ours, made by a script: a pink figure that turns round.
mkdir -p seen; app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
films="$HOME/Library/Application Support/org.storystage.storystage2/classes/pupils/device/production-pinkspinner"
hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg > /dev/null
mkdir -p "$films"; cp .github/mac-trial/moving.storystage "$films/v-one.storystage"
cat > "$films/meta.json" <<J
{"layout":2,"name":"The pink spinner","current":{"file":"v-one.storystage","savedAt":"2026-12-29T12:00:00.000Z","bytes":$(stat -f %z "$films/v-one.storystage"),"kept":[]},"backups":[],"original":null}
J
look() { perl -e 'alarm 15; exec @ARGV' screencapture -x "seen/own-$1.png"; }
# Finds something in the window by its name, and clicks its middle.
press() {
  perl -e 'alarm 150; exec @ARGV' osascript - "$1" <<'A' 2>&1
on run argv
  set want to item 1 of argv
  tell application "System Events" to tell process "storystage-desktop"
    set frontmost to true
    repeat with e in (entire contents of window 1)
      set said to ""
      try
        set said to (name of e as text)
      end try
      try
        set said to said & " " & (description of e as text)
      end try
      try
        set said to said & " " & (value of e as text)
      end try
      if said contains want then
        set {x, y} to position of e
        set {w, h} to size of e
        if w > 0 and h > 0 then
          click at {x + (w div 2), y + (h div 2)}
          return "pressed " & want & " at " & x & "," & y & " (" & (role of e) & ")"
        end if
      end if
    end repeat
  end tell
  return "NOT THERE: " & want
end run
A
}
"$bin" > seen/own-app.log 2>&1 & sleep 25; look 1-films
press "The pink spinner"; sleep 8; look 2-opened
press "Production stage"; sleep 20; look 3-stage
press "Screening room"; sleep 15; look 4-screening
press "Play"; sleep 3; look 5-playing; sleep 2; look 6-playing
pgrep -lx storystage-desktop || echo "not running"
echo "== crashes"; find ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null
pkill -x storystage-desktop; head -c 3000 seen/own-app.log; exit 0
