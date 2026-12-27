#!/bin/bash
# A trial only: is a change typed just before quitting kept? By Cmd+Q, and by Quit in the Dock.
app=$(ls -d apps/desktop/src-tauri/target/debug/bundle/macos/*.app); mkdir -p seen
data="$HOME/Library/Application Support/org.storystage.storystage2"
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
ask() { limit 20 osascript "$@" 2>&1; }
gone() { for i in $(seq 1 100); do pgrep -x storystage-desktop > /dev/null || { echo "  closed after about $((i / 5)) s"; return; }; sleep 0.2; done; echo "  STILL OPEN"; screencapture -x "seen/open-$1.png"; pkill -x storystage-desktop; }
kept() { python3 -I - "$data" <<'P'
import sys, glob, zipfile
last = first = 0
for f in glob.glob(sys.argv[1] + '/classes/**/*.storystage', recursive=True):
    z = zipfile.ZipFile(f); t = b''.join(z.read(n) for n in z.namelist())
    last += b'Typed last' in t; first += b'Typed on a Mac' in t
print('  the last change is', 'KEPT' if last else 'LOST', '(files with it:', last, 'with the one before:', first, ')')
P
}
rm -rf /Applications/StoryStage*.app; cp -R "$app" /Applications/; app="/Applications/$(basename "$app")"; echo "$app"
n=0
for how in cmdq dock event cmdq dock event; do
  n=$((n + 1)); late=$([ $n -gt 3 ] && echo 1 || echo 0)
  rm -rf "$data" ~/Library/WebKit/org.storystage.storystage2 ~/Library/WebKit/storystage-desktop
  "$app/Contents/MacOS/storystage-desktop" > "seen/$n.log" 2>&1 &
  for _ in $(seq 1 90); do grep -q "QUIT NOW" "seen/$n.log" && break; sleep 0.2; [ $_ = 90 ] && sleep 12; done
  for _ in $(seq 1 150); do grep -q "QUIT NOW" "seen/$n.log" && break; sleep 0.2; done
  sleep $late; echo "== $how, $late s after typing"; grep -c "QUIT NOW" "seen/$n.log"
  case $how in
    cmdq) ask -e 'tell application "System Events" to set frontmost of process "storystage-desktop" to true' -e 'tell application "System Events" to keystroke "q" using command down' ;;
    dock) ask -e 'tell application "System Events" to tell process "Dock"' -e 'set it_ to first UI element of list 1 whose name starts with "StoryStage"' -e 'perform action "AXShowMenu" of it_' -e 'delay 0.3' -e 'click menu item "Quit" of menu 1 of it_' -e 'end tell' ;;
    event) ask -e 'tell application id "org.storystage.storystage2" to quit' ;;
  esac
  gone $n; sleep 1; kept
done
tail -n 12 seen/1.log; exit 0
