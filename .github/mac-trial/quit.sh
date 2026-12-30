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
n=0
for how in twice twice dock-too frozen-twice frozen-dock-too; do
  n=$((n + 1)); rm -rf "$data" ~/Library/WebKit/org.storystage.storystage2 ~/Library/WebKit/$me
  if [[ $how == frozen-* ]]; then export FREEZE=1; else unset FREEZE; fi
  "$app/Contents/MacOS/$me" > "seen/$n.log" 2>&1 &
  for _ in $(seq 1 300); do grep -q "QUIT NOW" "seen/$n.log" && break; sleep 0.2; done
  p=$(pgrep -x $me); echo "== $n. $how ($(grep -c 'QUIT NOW' "seen/$n.log"))"; [ -n "$FREEZE" ] && sleep 3
  /tmp/why "$p" rlgo > /tmp/one 2>&1 & one=$!
  [ -n "$FREEZE" ] && sleep 1 || sleep 0.05
  if [[ $how == *dock-too ]]; then quit event > /tmp/two 2>&1 & two=$!; else /tmp/why "$p" rlgo > /tmp/two 2>&1 & two=$!; fi
  if [ -n "$FREEZE" ]; then for _ in 1 2 3 4; do sleep 4; shot "$n-question"; /tmp/press "seen/$n-question.png" "Close anyway" && break; done; fi
  gone $n || { pkill -x $me; sleep 1; }
  wait $one $two; echo "  first: $(cat /tmp/one)"; echo "  second: $(cat /tmp/two)"
  [ -z "$FREEZE" ] && kept; grep "^quit" "seen/$n.log" | sed 's/^/  /'
done
echo "== crashes"; find ~/Library/Logs/DiagnosticReports -iname '*storystage*' 2>/dev/null; tail -n 5 seen/1.log; exit 0
