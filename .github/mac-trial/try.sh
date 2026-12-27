#!/bin/bash
# A trial only: the built app, as someone who downloaded it meets it, on one of GitHub's Macs.
mkdir -p seen; app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
ask() { limit 20 osascript "$@" 2>&1; }
running() { pgrep -lx storystage-desktop || echo "not running"; }
look() { limit 15 screencapture -x "seen/$1.png"; echo "[$1] $(running)"; }
words() { ask -e 'tell application "System Events" to get {name, name of every window} of (processes whose visible is true)'; ask -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to get {value of static texts, name of buttons} of windows'; }
sw_vers; uname -m
hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg > /dev/null
echo "== the file"; ls -l dmg/*.dmg; shasum -a 256 dmg/*.dmg; du -sk "$app"; lipo -archs "$bin"; plutil -p "$app/Contents/Info.plist" | grep -i "version\|microphone"
codesign --verify --deep --strict "$app"; echo "signature check: $?"; codesign -dv "$app" 2>&1 | grep -i "signature\|flags"
echo "== as downloaded"; look 0-before
xattr -w com.apple.quarantine "0081;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$app"
open "$app" & sleep 25; look 1-downloaded; words
pkill CoreServicesUIAgent; pkill -x storystage-desktop; pkill -x open; sleep 2
echo "== allowed"; xattr -dr com.apple.quarantine "$app"
"$bin" > seen/app.log 2>&1 & sleep 30; look 2-open
ask -e 'tell application "System Events" to tell process "storystage-desktop" to get {name, position, size} of windows'
ask -e 'tell application "System Events" to tell process "storystage-desktop" to get name of menu items of menu 1 of menu bar item 2 of menu bar 1'
echo "network:"; limit 20 lsof -nP -i -a -c storystage; limit 20 lsof -nP -i -a -c com.apple.WebKit
sleep 10; look 3-later
echo "== Cmd+Q"; ask -e 'tell application "System Events" to set frontmost of process "storystage-desktop" to true' -e 'delay 1' -e 'tell application "System Events" to keystroke "q" using command down'; sleep 6; look 4-after-cmd-q
echo "== second start"; "$bin" >> seen/app.log 2>&1 & sleep 15; look 5-again
echo "== Dock's Quit"; ask -e 'tell application "StoryStage 2" to quit'; sleep 6; look 6-after-quit
pkill -x storystage-desktop; echo "== what is left"
limit 30 find ~/Library -maxdepth 4 -iname '*storystage*' 2>/dev/null; find ~/Library/Application\ Support/org.storystage.storystage2 -type f 2>/dev/null | head -n 20
echo "== crashes"; find ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null; echo "== log"; head -c 4000 seen/app.log; exit 0
