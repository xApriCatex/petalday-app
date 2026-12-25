#!/bin/bash
# Which way of making a reminder for a time of day keeps that time when the phone goes to another time zone? Asked of iOS's own
# notice service, without Petalday. Only on a throwaway Mac: it moves the Mac's clock. Found on iOS 27.2 (runs 51735314477 and
# 51735464870): one with a calendar of its own is stored with the zone it was made in and keeps the old moment ("package", "follow");
# one without ("bare", "own") follows the phone. On a phone set to the Buddhist or Islamic calendar "bare" never comes.
#   ci/notice-shapes.sh <simulator id>
set -uo pipefail
UDID="$1"; ID=app.petalday.shapes
HERE="$(cd "$(dirname "$0")" && pwd)"
WEST=Atlantic/Cape_Verde EAST=Africa/Abidjan
[ "${RUNNER_ENVIRONMENT:-}" = github-hosted ] || { echo "Not a throwaway Mac: its clock is left alone"; exit 1; }
bash "$HERE/../e2e/takes_notices.sh" "$UDID" || exit 1
zone() {
  sudo -n systemsetup -settimezone "$1" >/dev/null 2>&1
  for _ in $(seq 1 15); do [ "$(date +%z)" = "$(TZ="$1" date +%z)" ] && return 0; sleep 1; done
  echo "FAILED: the clock was not set"; exit 1
}
mkdir -p S.app
xcrun -sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" "$HERE/notice-shapes.swift" -o S.app/Shapes || exit 1
python3 -c '
import plistlib
plistlib.dump({"CFBundleIdentifier": "app.petalday.shapes", "CFBundleExecutable": "Shapes", "CFBundleName": "Shapes", "CFBundlePackageType": "APPL",
  "CFBundleVersion": "1", "CFBundleShortVersionString": "1.0", "MinimumOSVersion": "17.0", "LSRequiresIPhoneOS": True, "UILaunchScreen": {},
  "CFBundleSupportedPlatforms": ["iPhoneSimulator"], "UIDeviceFamily": [1]}, open("S.app/Info.plist", "wb"))'
codesign -f -s - S.app 2>/dev/null
xcrun simctl install "$UDID" S.app
ask() { env "$@" xcrun simctl launch --terminate-running-process --console "$UDID" $ID | grep NOTICE | tail -1; }
shape() { # <kind>: set in the west; the phone goes an hour east and is told that the time changed, as a real one's clock service would
  local AT SAID=""
  zone $WEST; sleep 4; AT="$(TZ=$EAST date -v+30M +%H:%M)"
  for _ in 1 2 3; do SAID="$(ask SIMCTL_CHILD_KIND="$1" SIMCTL_CHILD_AT="$AT")"; [ -z "$SAID" ] || break; sleep 4; done  # iOS sometimes closes it at once
  zone $EAST; xcrun simctl spawn "$UDID" notifyutil -p SignificantTimeChangeNotification; sleep 8
  echo "$1, for $AT wherever the phone is: $SAID; an hour further east: $(ask SIMCTL_CHILD_LOOK=1)"
}
calendar() {
  echo "==== the phone set to the $1 calendar"
  xcrun simctl spawn "$UDID" defaults write -g AppleLocale -string "en_US@calendar=$1"
  xcrun simctl shutdown "$UDID"; xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b | tail -1; sleep 30
}
for K in package follow bare own; do shape $K; done
for C in buddhist islamic-umalqura; do
  calendar $C
  for K in package bare own; do shape $K; done
done
