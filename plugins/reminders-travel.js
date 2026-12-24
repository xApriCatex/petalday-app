// A reminder set for 19:00 must come at 19:00 wherever the phone is by then. expo-notifications hands iOS each one with a calendar
// that carries the time zone it was made in, and iOS goes by that: set in London, it would come at 04:00 in Tokyo, until Petalday is
// opened there (seen on a simulated iPhone, ci/zone-probe.swift). This gives that calendar the zone "wherever the phone is" instead,
// in the package's own source, before the app is built. The package must be built from that source (package.json, buildFromSource).
// A new version of the package that no longer has the line stops the build here, so it is looked at again.
const { withDangerousMod } = require('expo/config-plugins');
const { readFileSync, writeFileSync } = require('fs');
const { dirname, join } = require('path');

const FILE = 'ios/ExpoNotifications/Notifications/TriggerRecords.swift';
const LINE = '    dateComponents.calendar = Calendar.init(identifier: .iso8601)\n';
const FOLLOW = '    dateComponents.calendar?.timeZone = TimeZone.autoupdatingCurrent // Petalday: plugins/reminders-travel.js\n';

/** The package's source with the line added; the same again when it is there already. */
function follow(source) {
  const text = source.replace(/\r\n/g, '\n');
  if (text.includes(LINE + FOLLOW)) return text;
  if (text.split(LINE).length !== 2) throw new Error(`plugins/reminders-travel.js: expo-notifications' ${FILE} has changed. Look again at how it sets a reminder's calendar.`);
  return text.replace(LINE, LINE + FOLLOW);
}

module.exports = config => withDangerousMod(config, ['ios', c => {
  const file = join(dirname(require.resolve('expo-notifications/package.json', { paths: [c.modRequest.projectRoot] })), FILE);
  writeFileSync(file, follow(readFileSync(file, 'utf8')));
  return c;
}]);
module.exports.follow = follow;
module.exports.FILE = FILE;
