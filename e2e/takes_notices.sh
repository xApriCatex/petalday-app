#!/bin/bash
# Makes sure a running simulated iPhone takes notices for later, before an app that sets reminders is judged on it.
#   e2e/takes_notices.sh <simulator id>
# After the very first start of a new or wiped simulator with iOS 27, iOS says notices are allowed and then refuses every one
# ("Source is not authorized", UNErrorDomain 2003), for any app. Starting it again cures that, but only once its notice service
# has got going in the first start (run 51684722595: it had; run 51687641084: shut down at once, and still refused). How long
# that takes is not known, so it is not guessed: a bare test app sets a notice, and the phone is started again until it is taken.
set -uo pipefail
UDID="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
ID=app.petalday.notices
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/Notices.app"
xcrun -sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" "$HERE/notices.swift" -o "$WORK/Notices.app/Notices" ||
  { echo "FAILED: the test app for notices did not compile"; exit 1; }
cat >"$WORK/Notices.app/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$ID</string>
<key>CFBundleExecutable</key><string>Notices</string>
<key>CFBundleName</key><string>Notices</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>MinimumOSVersion</key><string>17.0</string>
<key>LSRequiresIPhoneOS</key><true/>
<key>UILaunchScreen</key><dict/>
<key>CFBundleSupportedPlatforms</key><array><string>iPhoneSimulator</string></array>
<key>UIDeviceFamily</key><array><integer>1</integer></array>
</dict></plist>
P
codesign -f -s - "$WORK/Notices.app" 2>/dev/null || { echo "FAILED: the test app for notices could not be signed"; exit 1; }

for TRY in 1 2 3 4; do
  xcrun simctl install "$UDID" "$WORK/Notices.app" || { echo "FAILED: the test app for notices could not be installed"; exit 1; }
  # Up to 8 minutes a start: the first answer has taken 1 min 42 s, and the app itself over a minute to open. Just after a start
  # iOS also closes the app before it has its answer (run 51718937264): then it is opened again, not the phone started again.
  END=$((SECONDS + ${NOTICE_WAIT:-480}))
  while [ $SECONDS -lt $END ]; do
    xcrun simctl launch --terminate-running-process --console "$UDID" $ID >"$WORK/said.txt" 2>&1 & L=$!
    while kill -0 $L 2>/dev/null && [ $SECONDS -lt $END ]; do sleep 1; done
    kill $L 2>/dev/null; wait $L 2>/dev/null
    xcrun simctl terminate "$UDID" $ID >/dev/null 2>&1
    grep -qE "NOTICE (TAKEN|REFUSED)" "$WORK/said.txt" && break
    echo "$(date +%H:%M:%S) Start $TRY: the test app gave no answer. The last lines: $(tail -3 "$WORK/said.txt" | tr '\n' '|' | cut -c1-260)"
    sleep 5
  done
  if grep -q "NOTICE TAKEN" "$WORK/said.txt"; then
    xcrun simctl uninstall "$UDID" $ID
    echo "$(date +%H:%M:%S) The simulated iPhone takes notices (start $TRY)"
    exit 0
  fi
  SAID="$(grep NOTICE "$WORK/said.txt" | tail -1 | cut -c1-260)"
  echo "$(date +%H:%M:%S) Start $TRY: the simulated iPhone took no notice from a bare test app. The last it said: ${SAID:-nothing at all}"
  [ $TRY = 4 ] && break
  xcrun simctl shutdown "$UDID"
  xcrun simctl boot "$UDID" 2>/dev/null || true
  xcrun simctl bootstatus "$UDID" -b | tail -1
done
echo "FAILED: after four starts the simulated iPhone still takes no notice from any app, so a reminder cannot be tested on it"
exit 1
