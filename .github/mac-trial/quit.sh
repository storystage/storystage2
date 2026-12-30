#!/bin/bash
# A trial only: is a change typed just before quitting kept, whichever way the app is quit?
app=$(ls -d apps/desktop/src-tauri/target/debug/bundle/macos/*.app); mkdir -p seen
data="$HOME/Library/Application Support/org.storystage.storystage2"; me=storystage-desktop
swiftc -O .github/mac-trial/why.swift -o /tmp/why && swiftc -O .github/mac-trial/press.swift -o /tmp/press || exit 1
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
ask() { limit 40 osascript "$@" 2>&1; }
shot() { limit 15 screencapture -x "seen/$1.png"; }
gone() { for i in $(seq 1 60); do pgrep -x $me > /dev/null || { echo "  CLOSED after about $((i / 5)) s more"; return 0; }; sleep 0.2; done; echo "  STILL OPEN"; shot "open-$1"; return 1; }
kept() { python3 -I - "$data" <<'P'
import sys, glob, zipfile
last = first = 0
for f in glob.glob(sys.argv[1] + '/classes/**/*.storystage', recursive=True):
    z = zipfile.ZipFile(f); t = b''.join(z.read(n) for n in z.namelist())
    last += b'Typed last' in t; first += b'Typed on a Mac' in t
print('  the last change is', 'KEPT' if last else 'LOST', '(files with it:', last, 'with the one before:', first, ')')
P
}
quit() {
  case $1 in
    cmdq) ask -e "tell application \"System Events\" to set frontmost of process \"$me\" to true" -e 'tell application "System Events" to keystroke "q" using command down' ;;
    dock) ask -e 'tell application "System Events" to tell process "Dock"' -e 'set it_ to first UI element of list 1 whose name starts with "StoryStage"' -e 'perform action "AXShowMenu" of it_' -e 'delay 0.3' -e 'click menu item "Quit" of menu 1 of it_' -e 'end tell' ;;
    event) ask -e 'tell application id "org.storystage.storystage2" to quit' ;;
    signout) /tmp/why "$(pgrep -x $me)" rlgo ;;
    restart) /tmp/why "$(pgrep -x $me)" rrst ;;
  esac
}
rm -rf /Applications/StoryStage*.app; cp -R "$app" /Applications/; app="/Applications/$(basename "$app")"; echo "$app"
n=0; export EXPORT=1
for how in event signout; do
  n=$((n + 1)); rm -rf "$data" ~/Library/WebKit/org.storystage.storystage2 ~/Library/WebKit/$me
  "$app/Contents/MacOS/$me" > "seen/$n.log" 2>&1 &
  for _ in $(seq 1 900); do grep -q "QUIT NOW" "seen/$n.log" && break; sleep 0.2; done
  echo "== $n. $how, with an export under way ($(grep -c 'QUIT NOW' "seen/$n.log"))"; grep "LOOK.*\(ok\|FAILED\) " "seen/$n.log" | cut -c1-240 | sed 's/^/  /'
  quit "$how"; sleep 3; shot "$n-question"; pgrep -x $me > /dev/null && echo "  still open, with the question"
  echo "  the screen says: $(/tmp/press "seen/$n-question.png" . read | grep -o "Your exported.*" | cut -c1-300)"
  /tmp/press "seen/$n-question.png" "Close anyway"; gone $n || { pkill -x $me; sleep 1; }
  grep "^quit" "seen/$n.log" | sed 's/^/  /'
done
unset EXPORT; rm -rf "$data" ~/Library/WebKit/org.storystage.storystage2 ~/Library/WebKit/$me
echo "== the check, on this app: it must pass"; bash apps/desktop/scripts/mac-quit-check.sh "$app"; echo "  the check ended with $?"
gh run download 52717224697 -n mac-test -D dmg; hdiutil attach dmg/*.dmg -nobrowse -mountpoint /tmp/dmg > /dev/null; mkdir -p /tmp/old; cp -R "/tmp/dmg/StoryStage 2.app" /tmp/old/; hdiutil detach /tmp/dmg > /dev/null; rm -rf "$app"
echo "== the check, on the copy without the fix: it must fail"; bash apps/desktop/scripts/mac-quit-check.sh "/tmp/old/StoryStage 2.app" | sed 's/::error::/(would stop the build) /'; echo "  the check ended with ${PIPESTATUS[0]}"
echo "== crashes"; find ~/Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null; tail -n 5 seen/1.log; exit 0
