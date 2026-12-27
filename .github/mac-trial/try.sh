#!/bin/bash
# A trial only: the built app, as someone who downloaded it meets it, on one of GitHub's Macs.
set -x; mkdir -p seen; app="/Applications/StoryStage 2.app"; bin="$app/Contents/MacOS/storystage-desktop"
dmg=$(ls dmg/*.dmg); ls -l "$dmg"; shasum -a 256 "$dmg"
hdiutil attach "$dmg" -nobrowse -mountpoint /tmp/dmg | tail -n 1; ls -la /tmp/dmg; cp -R "/tmp/dmg/StoryStage 2.app" /Applications/; hdiutil detach /tmp/dmg
du -sk "$app"; plutil -p "$app/Contents/Info.plist"; lipo -archs "$bin"; otool -l "$bin" | grep -A3 LC_BUILD_VERSION
find "$app" -type f -print0 | xargs -0 file | grep Mach-O
codesign -dvvv --entitlements - "$app"; codesign -d -r- "$app"; codesign --verify --deep --strict --verbose=2 "$app"; echo "verify: $?"
spctl -a -vv -t exec "$app"
quit_all() { pkill -x storystage-desktop; sleep 2; }
look() { screencapture -x "seen/$1.png"; pgrep -lx storystage-desktop || echo "$1: not running"; }
xattr -w com.apple.quarantine "0081;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$app"
open "$app"; sleep 15; look 1-downloaded
osascript -e 'tell application "System Events" to get {name, value of static texts of windows, name of buttons of windows} of (processes whose visible is true)'
pkill CoreServicesUIAgent; quit_all; xattr -dr com.apple.quarantine "$app"
"$bin" > seen/app.log 2>&1 & sleep 40; look 2-open; lsof -nP -iTCP -a -c storystage
osascript -e 'tell application "System Events" to tell process "storystage-desktop" to get name of menu items of menu 1 of menu bar item 2 of menu bar 1'
osascript -e 'tell application "System Events" to tell process "storystage-desktop" to get {position, size} of window 1'
osascript -e 'tell application "StoryStage 2" to activate' -e 'delay 1' -e 'tell application "System Events" to keystroke "q" using command down'; sleep 8; look 3-after-cmd-q
find ~/Library -iname '*storystage*' -not -path '*/Containers/*' 2>/dev/null; find ~/Library/Application\ Support/org.storystage.storystage2 -type f | head -n 20
find ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null; cat seen/app.log; exit 0
