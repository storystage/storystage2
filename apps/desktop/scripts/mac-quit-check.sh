#!/bin/bash
# The built Mac app saves the film before it quits, however it's asked to (spec 05 section 6.7).
# src/mac_quit.rs adds the answer to a class of tao's, so an update to tao could undo it with
# nothing else to show for it. Asked by another program, an app without the answer simply ends. Ours
# says that it won't, which AppleScript calls "User canceled" (-128), saves, and then closes itself.
#
# Opens the app, so it's for GitHub's Macs only: bash apps/desktop/scripts/mac-quit-check.sh THE.app
set -u
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "This opens and quits the app. It runs on GitHub only."; exit 2; }
app="$(cd "$1" && pwd)"; said="$(mktemp)"
"$app/Contents/MacOS/storystage-desktop" > "$said" 2>&1 & pid=$!
# The studio must be listening. Until then there's nothing to lose, and the app may simply end.
sleep 25
kill -0 "$pid" 2>/dev/null || { cat "$said"; echo "::error::The app didn't stay open."; exit 1; }
answer="$(perl -e 'alarm 30; exec @ARGV' osascript -e "tell application \"$app\" to quit" 2>&1)"
echo "Asked to quit, it said: ${answer:-yes}"
for _ in $(seq 1 75); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
cat "$said"
if kill -0 "$pid" 2>/dev/null; then kill "$pid"; echo "::error::The app didn't close after it was asked to."; exit 1; fi
case "$answer" in
  *-128*) echo "It saved first, then closed." ;;
  *) echo "::error::The app ended without saving first. See src/mac_quit.rs."; exit 1 ;;
esac
