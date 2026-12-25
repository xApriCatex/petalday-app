#!/bin/bash
# Robot run of the real Petalday on a simulated iPhone (App Pipeline/PLAYBOOK-qa.md).
#   e2e/run.sh <path to the built .app> [output folder]
# Needs: Xcode, Maestro on PATH, python3 with Pillow.
set -uo pipefail
RUN_STARTED="$(date '+%Y-%m-%d %H:%M:%S')"  # the app log is read from here, however long the run takes
APP="$1"
OUT="${2:-e2e-out}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BUNDLE=app.petalday
# Nothing from an earlier run may be measured as if it were this one's.
rm -rf "$OUT"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
touch "$OUT/.started"
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DISABLE_UPDATE_CHECK=true
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export MAESTRO_DRIVER_STARTUP_TIMEOUT=240000

# The newest iOS the Mac has, on a large ordinary iPhone.
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
d = json.load(sys.stdin)["devices"]
best = None
for runtime, devs in d.items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    if not m:
        continue
    ver = (int(m.group(1)), int(m.group(2)))
    for x in devs:
        n = x["name"]
        if not n.startswith("iPhone"):
            continue
        rank = (ver, "Pro Max" in n, "Pro" in n, n)
        if best is None or rank > best[0]:
            best = (rank, x["udid"], n, runtime)
if not best:
    sys.exit("no iPhone simulator on this Mac")
print(best[1])
print(best[2], best[3], file=sys.stderr)
')
test -n "$UDID" || exit 1
echo "Simulator: $UDID"
xcrun simctl shutdown "$UDID" 2>/dev/null || true
# A second try after the simulator itself died starts from a wiped phone, so flow 01 again meets a first run.
if [ "${E2E_ERASE:-0}" = 1 ]; then xcrun simctl erase "$UDID" && echo "Simulator wiped for the second try"; fi
PREFS="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Library/Preferences/com.apple.Preferences"
for K in KeyboardAutocorrection KeyboardCheckSpelling KeyboardPrediction KeyboardShowPredictionBar KeyboardInlinePredictions; do
  defaults write "$PREFS" "$K" -bool NO
done
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b | tail -2
# A new phone may refuse every app's notices until it is started again: proven on a bare test app before Petalday is judged.
bash "$HERE/takes_notices.sh" "$UDID" || { echo "ROBOT RUN FAILED"; exit 1; }
# Upgrade run (APP-CHECKLIST 43ez, 43gp; added by App Pipeline tools/add_upgrade_run.py): with E2E_OLD_APP set, the
# version live on the store runs the flows before E2E_SWITCH_BEFORE, then the app under test is installed over it with
# its data kept, as an App Store update does; after the first flow on the new build every row the old version saved
# must be unchanged (check_kept_rows.py), and the rest of the flows run on the carried-over data.
OLD_APP="${E2E_OLD_APP:-}"
SWITCH_BEFORE="${E2E_SWITCH_BEFORE:-02-after-restart}"
KEPT_IGNORE="${E2E_KEPT_IGNORE:-}"
UPDATED=0; KEPT_CHECKED=0  # never taken from the caller's environment
plistof() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Info.plist" 2>/dev/null; }
# Copies every SQLite database of the app (with its journal, then folded in) into $1; fails when there is none.
app_dbs() {
  local DATA F X
  DATA="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null)" || return 1
  rm -rf "$1"; mkdir -p "$1"
  while read -r F; do
    [ -n "$F" ] || continue
    cp "$F" "$1/" || return 1
    for X in -wal -shm; do [ -f "$F$X" ] && cp "$F$X" "$1/"; done
  done < <(find "$DATA" \( -name '*.db' -o -name '*.sqlite' \) -type f 2>/dev/null)
  for F in "$1"/*.db "$1"/*.sqlite; do [ -f "$F" ] && sqlite3 "$F" "pragma wal_checkpoint(TRUNCATE);" >/dev/null 2>&1; done
  find "$1" -maxdepth 1 -type f \( -name '*.db' -o -name '*.sqlite' \) | grep -q .
}
kept_rows() {
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  sleep 2
  app_dbs "$OUT/db-after-update" || { echo "FAILED: the new build's database could not be copied"; return 1; }
  python3 "$HERE/check_kept_rows.py" "$OUT/db-before-update" "$OUT/db-after-update" --ignore "$KEPT_IGNORE"
}
if [ -n "$OLD_APP" ]; then
  test -d "$OLD_APP" || { echo "ROBOT RUN FAILED: no old app at $OLD_APP"; exit 1; }
  OLD_V="$(plistof "$OLD_APP" CFBundleShortVersionString)"; NEW_V="$(plistof "$APP" CFBundleShortVersionString)"
  for A in "$OLD_APP" "$APP"; do
    [ "$(plistof "$A" CFBundleIdentifier)" = "$BUNDLE" ] || { echo "ROBOT RUN FAILED: $A is not $BUNDLE"; exit 1; }
  done
  [ -n "$OLD_V" ] && [ -n "$NEW_V" ] && [ "$OLD_V" != "$NEW_V" ] ||
    { echo "ROBOT RUN FAILED: old app version '$OLD_V' and new '$NEW_V' must both be set and differ"; exit 1; }
  # The workflow names the live build's commit: the old app must have been built from exactly that.
  if [ -n "${E2E_OLD_COMMIT:-}" ] && [ "$(head -1 "$(dirname "$OLD_APP")/BUILT-FROM.txt" 2>/dev/null)" != "commit $E2E_OLD_COMMIT" ]; then
    echo "ROBOT RUN FAILED: the old app was not built from the live commit $E2E_OLD_COMMIT"; exit 1
  fi
  echo "UPGRADE RUN: old app $OLD_V ($(head -1 "$(dirname "$OLD_APP")/BUILT-FROM.txt" 2>/dev/null)) runs the flows before $SWITCH_BEFORE, then $NEW_V is installed over it"
  python3 "$HERE/check_kept_rows.py" --selftest || { echo "ROBOT RUN FAILED: check_kept_rows.py misjudged its samples"; exit 1; }
fi
xcrun simctl install "$UDID" "${OLD_APP:-$APP}" || exit 1
if [ -n "$OLD_APP" ]; then
  [ "$(plistof "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" app)" CFBundleShortVersionString)" = "$OLD_V" ] ||
    { echo "ROBOT RUN FAILED: the old version is not the one installed"; exit 1; }
fi
NAME="$(basename "$APP" .app)"

container() { xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null; }
# The app's own database, read directly: the screen saying something is not proof that anything was stored.
db() { local DATA; DATA="$(container)" || return 1; find "$DATA" -name petalday.db -type f 2>/dev/null | head -1; }
sql() { local FILE; FILE="$(db)"; [ -n "$FILE" ] && sqlite3 -readonly "$FILE" "$1" 2>&1 | tr '\n' ';'; }
# check_rows <what> <expected output> <sql>
check_rows() {
  local GOT=""
  for _ in $(seq 1 10); do
    GOT="$(sql "$3")"
    if [ "$GOT" = "$2" ]; then echo "Database: $1 (ok: $GOT)"; return 0; fi
    sleep 2
  done
  echo "FAILED: the app's database $1: got '${GOT:-no database file}', needed '$2'."
  return 1
}

# How many rating requests the app says it has used up: 0 from the first piece on (1.1.0 and later), until the second piece
# ever (flow 06).
RATED="select count(*), max(json) from item where kind = 'setting' and id = 'rateAsked'"
# The daily reminder as saved: how many rows, and what the one row says. None until it is first touched.
REMIND="select count(*), max(json) from item where kind = 'setting' and id = 'remind'"

# Flow 07 sees a reminder really arrive. A piece must be waiting today and the reminder must be set for a few minutes ahead: with the
# app closed, a picture that is not started is chosen and the time written into the app's own database, as the app writes them.
# 9 minutes: the robot has taken up to 4 to start and 2 to reach Settings, and by the time shown the app must be left again.
LEAD=9
minute_of_day() { local H M; read -r H M < <(date '+%H %M'); echo $((10#$H * 60 + 10#$M)); }
# Two tries of flow 07, each up to its reminder, must end before midnight: after that "today" is another day.
too_late_today() { [ "$(minute_of_day)" -ge $((1440 - 25)) ]; }
arrange_reminder() {
  local FILE
  FILE="$(db)"; [ -n "$FILE" ] || { echo "FAILED: no database to set the reminder in"; return 1; }
  AT=$(($(minute_of_day) + LEAD))
  [ "$AT" -lt 1440 ] || { echo "FAILED: midnight is too near for another try"; return 1; }
  sqlite3 "$FILE" "insert or replace into item (kind, id, json) values ('setting', 'active', '\"wreath\"'), ('setting', 'remind', '{\"on\":true,\"at\":$AT}');" ||
    { echo "FAILED: the reminder could not be written into the app's database"; return 1; }
  echo "A piece of Floral Wreath is waiting, and the reminder is set for $((AT / 60)):$(printf %02d $((AT % 60))); it is $(date +%H:%M:%S)"
}

# Flow 08 takes the phone on a journey: the simulated phone goes by the Mac's clock and follows it at once (seen in run
# 51663022625). Two places an hour apart that never change their clocks; GitHub lends a new Mac for every run, so only there.
WEST=Atlantic/Cape_Verde EAST=Africa/Abidjan
HOME_ZONE="$(readlink /etc/localtime 2>/dev/null | sed 's|.*/zoneinfo/||')"
mac_zone() { # and it is looked at, not believed: the tool may complain and yet do it, a moment later
  local SAID; SAID="$(sudo -n systemsetup -settimezone "$1" 2>&1)"
  for _ in $(seq 1 15); do [ "$(date +%z)" = "$(TZ="$1" date +%z)" ] && return 0; sleep 1; done
  echo "FAILED: the Mac's clock could not be set to $1. The tool said: $SAID. It is now $(date), by $(readlink /etc/localtime)"; return 1
}
# In the first hour of the day by the eastern clock the western one is still at yesterday; near midnight, as for flow 07.
no_journey() {
  [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ] || { echo "this is not one of GitHub's own Macs, so its clock is left alone"; return 0; }
  [ -n "$HOME_ZONE" ] || { echo "the Mac does not say which time zone it is in"; return 0; }
  local M; M="$(TZ=$EAST minute_of_day)"
  [ "$M" -ge 60 ] && [ "$M" -lt $((1440 - 40)) ] || { echo "it is too near midnight for the journey"; return 0; }
  return 1
}
# With the app closed: the phone is in the west, the reminder is set for 12 minutes from now by the eastern clock.
before_journey() {
  rm -f "$OUT/08-arrived.txt"
  mac_zone $WEST || return 1
  LEAD=12 TZ=$EAST arrange_reminder
}
# The picture is taken, then the app is left: 20 seconds later the phone is in the east.
travel() {
  until [ -n "$(find "$OUT" -name '16-before-the-journey.png' -newer "$OUT/.journey" 2>/dev/null | head -1)" ]; do sleep 2; done
  sleep 20
  # Some of iOS hears of the new time zone from the Mac, its notice service does not: that goes by "the time has changed", which the
  # simulated phone's clock never says (run 51696880746: the reminder kept its old moment). So it is said here.
  mac_zone $EAST && xcrun simctl spawn "$UDID" notifyutil -p SignificantTimeChangeNotification && date '+%H:%M:%S %Z' >"$OUT/08-arrived.txt"
}

# Which processes the app ran in during flow 07. If iOS closed it in the wait, the tap starts it afresh, and that opens on Today by
# itself: the reminder is proven, the move from Settings to Today is not, and the run says so.
note_processes() { while :; do pgrep -f "\.app/$NAME\$"; sleep 1; done >"$OUT/07-processes.txt" 2>/dev/null; }
moved_or_restarted() {
  case "$(sort -u "$OUT/07-processes.txt" 2>/dev/null | grep -c .)" in
    1) echo "The app ran on in one process: the tapped reminder led it from Settings to Today" ;;
    0) echo "::warning::Flow 07 could not see the app's process: the move from Settings to Today is NOT proven by this run" ;;
    *) echo "::warning::iOS restarted the app during flow 07: the reminder came, but the move from Settings to Today is NOT proven by this run" ;;
  esac
}

# Maestro's helper on the phone never answering at all (its log ends still polling "XCUITest driver status check",
# no step ever ran) is the Mac's fault too (run 46149869567). Only the log's last lines count: every passing run
# also polls a few times while the helper starts.
driver_never_started() {
  L="$(find "$OUT/$F" -name maestro.log 2>/dev/null | head -1)"
  [ -n "$L" ] && tail -3 "$L" | grep -q "XCUITest driver status check"
}

# A crash report written since this run began: then a failure is the app's, whatever else died with it (43gd).
crashed() { sleep 5; [ -n "$(find "$HOME/Library/Logs/DiagnosticReports" -type f -newer "$OUT/.started" -iname "*$NAME*" 2>/dev/null)" ]; }
booted() { xcrun simctl list devices | grep "$UDID" | grep -q "(Booted)"; }
driver_died() { grep -rqs -e "DeviceUnreachableException" -e "Device became unreachable" -e "IOSDriverTimeoutException" -e "iOS driver not ready in time" "$OUT/$F" "$OUT/$F.console"; }
# The picture of the phone taken at the failure (stood) was read and shows more than a plain colour.
content() { python3 -c 'import sys; sys.path.insert(0, sys.argv[1]); import check_shots as c; sys.exit(0 if c.ink(sys.argv[2]) >= c.FLOOR else 1)' "$HERE" "$OUT/$F-at-failure.png" 2>/dev/null; }
yn() { if "$@" >/dev/null; then echo yes; else echo no; fi; }
# What the app and the phone were doing when a flow failed, kept before any retry (43gv). From Cratebox.
stood() {
  rm -f "$OUT/$F-at-failure.png"  # never an earlier try's picture: no picture proves nothing
  xcrun simctl io "$UDID" screenshot "$OUT/$F-at-failure.png" >/dev/null 2>&1 || true
  local PID; PID="$(pgrep -f "\.app/$NAME\$" | head -1)"
  if [ -n "$PID" ]; then
    echo "The app was running (pid $PID); where its threads stood: $F-where-the-app-stood.txt"
    sample "$PID" 3 -file "$OUT/$F-where-the-app-stood.txt" >/dev/null 2>&1 || true
    awk '/Call graph:/{on=1} on' "$OUT/$F-where-the-app-stood.txt" 2>/dev/null | head -45 || true
  else
    echo "The app was not running when the flow failed."
  fi
}
# The rule on running a failed flow again is judged on hand-made cases first, ones that must not be repeated included.
python3 "$HERE/retry_rule.py" --selftest || { echo "ROBOT RUN FAILED: retry_rule.py misjudged its samples"; exit 1; }

# The Mac closes the app between flows, never the robot's own close, which can take its driver down (43ge).
close_app() {
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do pgrep -f "\.app/$NAME\$" >/dev/null || return 0; sleep 0.5; done
  echo "FAILED: the app was still running 10 s after it was closed"; return 1
}

# The finished picture shows for about five seconds after the first piece: too short to be waited for (43af), as one step of
# the robot's can take that long, and so can one call of the Mac's screenshot tool (run 51529092509: 8 s). So the phone is
# filmed through the whole of flow 01, and check_glimpse.py looks for the picture in stills taken out of the film.
photograph_glimpse() {
  local DIR="$OUT/glimpse" PID
  mkdir -p "$DIR"
  # Only an INT ends a film properly, and whatever is started from a background job ignores that: python3 undoes this first.
  python3 -c 'import os, signal, sys; signal.signal(signal.SIGINT, signal.SIG_DFL); os.execvp(sys.argv[1], sys.argv[1:])' \
    xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$DIR/film.mp4" >"$DIR/film.txt" 2>&1 & PID=$!
  until [ -f "$DIR/stop" ] || ! kill -0 "$PID" 2>/dev/null; do sleep 0.5; done
  kill -INT "$PID" 2>/dev/null
  for _ in $(seq 1 120); do kill -0 "$PID" 2>/dev/null || return 0; sleep 0.5; done
  echo "The film was not finished a minute after it was stopped"; kill -9 "$PID" 2>/dev/null
}
python3 "$HERE/check_glimpse.py" --selftest || { echo "ROBOT RUN FAILED: check_glimpse.py misjudged its samples"; exit 1; }

# One warm-up start of the robot, judged by nothing, so flow 01 meets a settled phone (43fq). It has its own time limit.
maestro --device "$UDID" test "$HERE/warmup.yaml" --debug-output="$OUT/warmup" --flatten-debug-output >"$OUT/warmup.txt" 2>&1 &
WARM=$!
for _ in $(seq 1 300); do kill -0 "$WARM" 2>/dev/null || break; sleep 1; done
if kill -0 "$WARM" 2>/dev/null; then kill "$WARM" 2>/dev/null; echo "Robot warm-up: gave up after 5 minutes"; else echo "Robot warm-up: done"; fi

# The flows, in order (APP-CHECKLIST 43ag): every one must exist and run, and a flow file not in this list fails.
FLOWS="01-first-piece 02-after-restart 02b-reminder-on 02c-reminder-kept 03a-year 03b-pictures 03c-settings-pro 04-share 05-look 06-another-picture 07-reminder-arrives 08-after-a-journey"
FAILED=0
NOT_RUN=""  # a flow left out on purpose, with the reason printed: never counted as covered
# The date the phone's clock showed when the first piece was coloured (the simulator uses the Mac's clock).
DAY0="$(date +%F)"
for X in "$HERE"/flows/*.yaml; do
  case " $FLOWS " in *" $(basename "$X" .yaml) "*) ;; *) echo "FAILED: flow $(basename "$X") is not in the list in run.sh"; FAILED=1 ;; esac
done
for F in $FLOWS; do
  # Upgrade run: the first flow on the new build has run; everything the old version saved must still be there.
  if [ "${UPDATED:-0}" = 1 ] && [ "${KEPT_CHECKED:-0}" = 0 ]; then
    kept_rows || { FAILED=1; break; }
    KEPT_CHECKED=1
  fi
  if [ -n "$OLD_APP" ] && [ "$F" = "$SWITCH_BEFORE" ]; then
    echo "==== update: $NEW_V installed over $OLD_V, data kept ===="
    xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
    sleep 2
    app_dbs "$OUT/db-before-update" || { echo "FAILED: the old version left no database"; FAILED=1; break; }
    xcrun simctl install "$UDID" "$APP" || { echo "FAILED: installing the new build over the old one"; FAILED=1; break; }
    NOW_V="$(plistof "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" app)" CFBundleShortVersionString)"
    [ "$NOW_V" = "$NEW_V" ] || { echo "FAILED: the installed version is '$NOW_V', not the new $NEW_V"; FAILED=1; break; }
    echo "Installed now: $NOW_V"
    UPDATED=1
  fi
  FLOW="$HERE/flows/$F.yaml"
  echo "==== $F ===="
  if [ "$F" = 07-reminder-arrives ] && too_late_today; then
    NOT_RUN="$F"
    echo "NOT RUN: $F. It is $(date +%H:%M) on this Mac, and the reminder it waits for would come too near midnight. This run says nothing about a reminder arriving."
    continue
  fi
  if [ "$F" = 08-after-a-journey ] && WHY="$(no_journey)"; then
    NOT_RUN="$NOT_RUN${NOT_RUN:+ }$F"
    echo "NOT RUN: $F, because $WHY. This run says nothing about a journey to another time zone."
    continue
  fi
  # Upgrade run: until the new build is installed, the old version is walked by its own flow where its screens differ.
  if [ -n "$OLD_APP" ] && [ "$UPDATED" = 0 ] && [ -f "$HERE/upgrade/$F.yaml" ]; then
    FLOW="$HERE/upgrade/$F.yaml"; echo "On the old version: upgrade/$F.yaml"
  fi
  if [ ! -f "$FLOW" ]; then echo "FAILED: flow $F.yaml is missing"; FAILED=1; continue; fi
  VERDICT=fail
  CAMERA=""
  case "$F" in 01-*) if [ -z "$OLD_APP" ]; then photograph_glimpse & CAMERA=$!; fi ;; esac  # an upgrade run judges the update, not that look
  for TRY in 1 2; do
    close_app || { FAILED=1; CODE=1; break; }
    NOTES=""
    case "$F" in 07-*) arrange_reminder || { FAILED=1; CODE=1; break; }; note_processes & NOTES=$! ;; esac
    TRAVELS=""
    case "$F" in 08-*) touch "$OUT/.journey"; before_journey || { mac_zone "$HOME_ZONE"; FAILED=1; CODE=1; break; }; travel & TRAVELS=$! ;; esac
    maestro --device "$UDID" test "$FLOW" \
      --test-output-dir="$OUT/$F" --debug-output="$OUT/$F/debug" --flatten-debug-output \
      --format=JUNIT --output="$OUT/$F.xml" 2>&1 | tee "$OUT/$F.console"
    CODE=${PIPESTATUS[0]}  # the console is kept: a driver that never starts leaves its words only there
    [ -z "$NOTES" ] || { kill "$NOTES"; wait "$NOTES"; } 2>/dev/null
    [ -z "$TRAVELS" ] || { { kill "$TRAVELS"; wait "$TRAVELS"; } 2>/dev/null; mac_zone "$HOME_ZONE" || FAILED=1; }
    [ $CODE -ne 0 ] || break
    stood
    # Whose fault: retry_rule.py says "again" (this flow once more), "rerun" (the whole run, from a wiped phone) or "fail".
    VERDICT="$(python3 "$HERE/retry_rule.py" try=$TRY earlier_failure=$FAILED crashed=$(yn crashed) booted=$(yn booted) \
      driver_died=$(yn driver_died) never_started=$(yn driver_never_started) \
      blank=$(yn python3 "$HERE/blank_view.py" "$OUT/$F") content=$(yn content) untouched=$(yn python3 "$HERE/nothing_done.py" "$OUT/$F"))"
    echo "Verdict on $F: $VERDICT"
    if [ "$VERDICT" = again ]; then
      echo "ROBOT DRIVER DIED before $F had done anything (the phone is still up): running $F once more; first try kept in $F-driver-died"
      mv "$OUT/$F-at-failure.png" "$OUT/$F-driver-died-at-failure.png" 2>/dev/null
      mv "$OUT/$F" "$OUT/$F-driver-died"; mv "$OUT/$F.xml" "$OUT/$F-driver-died.xml" 2>/dev/null
      continue
    fi
    break
  done
  if [ -n "$CAMERA" ]; then touch "$OUT/glimpse/stop"; wait "$CAMERA"; fi
  if [ $CODE -ne 0 ]; then
    FAILED=1
    echo "FAILED: $F (exit $CODE)."
    # The simulated phone or the robot's driver dying mid-flow is the Mac's fault, not the app's (APP-CHECKLIST 43fl):
    # exit 75 so the workflow may start once more from a wiped phone. Every other failure stays a failure.
    if [ "${VERDICT:-fail}" = rerun ]; then
      echo "SIMULATOR DIED during $F: the phone or the robot's driver on it stopped answering, so this run proves nothing either way."
      exit 75
    fi
    python3 "$HERE/failure_report.py" "$OUT/$F" "$UDID" || true
    # Every later flow needs the piece from 01.
    case "$F" in 01-*) break ;; esac
    continue
  fi
  # What the app really stored after each flow: the screen saying it is not proof that it was saved.
  case "$F" in
    01-*)
      check_rows "holds the first piece of Trellis and its start day" "trellis|1|1;" "select (select id from item where kind = 'picture'), (select count(*) from item where kind = 'piece'), (select count(*) from item where kind = 'piece' and id = 'trellis:0')" || { FAILED=1; break; }
      # One piece is too early for a rating request.
      check_rows "notes no rating request after the first piece" "1|0;" "$RATED" || FAILED=1
      if [ -z "$OLD_APP" ]; then  # an upgrade run is not filmed: it judges the update, not that look
        python3 "$HERE/check_glimpse.py" "$OUT/glimpse" || FAILED=1
      fi ;;
    02-*)
      check_rows "still holds that one piece, with its date" "trellis:0|\"$DAY0\"|\"$DAY0\";" "select id, json, (select json from item where kind = 'picture' and id = 'trellis') from item where kind = 'piece'" || FAILED=1
      # Opening the app never asks for a rating, just after an update least of all.
      check_rows "still notes no rating request" "1|0;" "$RATED" || FAILED=1
      # Nor does an update, or opening the app, bring a reminder: nothing is saved about one until the person touches it.
      check_rows "holds nothing about a reminder" "0|;" "$REMIND" || FAILED=1 ;;
    02b-*) check_rows "has the reminder on, at 19:00" "1|{\"on\":true,\"at\":1140};" "$REMIND" || FAILED=1 ;;
    02c-*) check_rows "has the reminder off, its time kept" "1|{\"on\":false,\"at\":1140};" "$REMIND" || FAILED=1 ;;
    03*|05-*)
      check_rows "unchanged after looking round" "1|1;" "select (select count(*) from item where kind = 'piece'), (select count(*) from item where kind = 'picture')" || FAILED=1 ;;
    04-*)
      # The share sheet is open now, so the picture file it offers is still there: it must be a real, full-size picture.
      python3 "$HERE/check_poster.py" "$(container)" || FAILED=1 ;;
    06-*)
      check_rows "holds a first piece of each of two pictures" "roses:0;trellis:0;" "select id from item where kind = 'piece' order by id" || FAILED=1
      check_rows "has Rose Wreaths as the chosen picture" "\"roses\";" "select json from item where kind = 'setting' and id = 'active'" || FAILED=1
      # The second piece ever is the rating's moment, in an ordinary run and after an update alike.
      check_rows "notes one rating request" "1|1;" "$RATED" || FAILED=1 ;;
    07-*)
      moved_or_restarted
      check_rows "still has the reminder on, at the time it came" "1|{\"on\":true,\"at\":$AT};" "$REMIND" || FAILED=1
      check_rows "has the same two pieces after the reminder" "roses:0;trellis:0;" "select id from item where kind = 'piece' order by id" || FAILED=1 ;;
    08-*)
      # Without the journey the reminder would have come too, and nothing would be proven.
      if [ -s "$OUT/08-arrived.txt" ]; then echo "The phone arrived in the east at $(cat "$OUT/08-arrived.txt")"; else echo "FAILED: the phone never travelled"; FAILED=1; fi
      check_rows "still has the reminder at its time of day after the journey" "1|{\"on\":true,\"at\":$AT};" "$REMIND" || FAILED=1 ;;
  esac
done

# Upgrade run: the switch flow was the last one, or the check never ran.
if [ -n "$OLD_APP" ] && [ "${FAILED:-0}" = 0 ]; then
  if [ "${UPDATED:-0}" = 1 ] && [ "${KEPT_CHECKED:-0}" = 0 ]; then kept_rows && KEPT_CHECKED=1 || FAILED=1; fi
  [ "${KEPT_CHECKED:-0}" = 1 ] || { echo "FAILED: the upgrade step never ran or was never checked"; FAILED=1; }
fi
if ! xcrun simctl spawn "$UDID" log show --start "$RUN_STARTED" --style compact \
  --predicate "processImagePath CONTAINS \"$NAME\"" > "$OUT/app.log" 2> "$OUT/app-log-errors.txt"; then
  echo "FAILED: collecting the app's log failed: $(head -c 300 "$OUT/app-log-errors.txt")"; FAILED=1
fi
grep -n -i -E "fatal|exception|crash|sqlite" "$OUT/app.log" | tail -40 || true
sleep 5
CRASHES="$(find "$HOME/Library/Logs/DiagnosticReports" -type f -newer "$OUT/.started" -iname "*$NAME*" 2>/dev/null)"
if [ -n "$CRASHES" ]; then
  echo "The app CRASHED during the run:"; echo "$CRASHES"
  FAILED=1
  echo "$CRASHES" | while read -r C; do cp "$C" "$OUT"/ 2>/dev/null || true; done
fi

echo "==== screenshots ===="
python3 "$HERE/check_shots.py" "$OUT" --not-run $NOT_RUN || FAILED=1  # a word for each flow left out
xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
if [ $FAILED -ne 0 ]; then echo "ROBOT RUN FAILED"; exit 1; fi
echo "ROBOT RUN PASSED${NOT_RUN:+, without $NOT_RUN (not run, see above)}"
