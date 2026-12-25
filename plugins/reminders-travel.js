// A reminder set for 19:00 must come at 19:00 wherever the phone is by then. expo-notifications hands iOS each one with a calendar of
// its own, and iOS stores the time zone that calendar was made in: set in London, it would come at 04:00 in Tokyo, until Petalday is
// opened there. Telling that calendar to follow the phone does not help: iOS's notice service writes the zone down all the same
// (simulated iPhone, runs 51728213542 and 51735314477). A reminder with no calendar at all goes by the phone's own calendar and time
// zone at the time, so that is what this makes, in the package's own source, before the app is built (package.json, buildFromSource).
// Only on a phone that uses the ordinary calendar: year 2026 is another year in the Buddhist one, and the reminder would never come.
// There the package's way stays, and a journey is put right when Petalday is next opened (the zone is in the reminder's name).
// A new version of the package that no longer has the line stops the build here, so it is looked at again.
const { withDangerousMod } = require('expo/config-plugins');
const { readFileSync, writeFileSync } = require('fs');
const { dirname, join } = require('path');

const FILE = 'ios/ExpoNotifications/Notifications/TriggerRecords.swift';
const LINE = '    dateComponents.calendar = Calendar.init(identifier: .iso8601)\n';
const FOLLOW = `    if calendarTrigger.timezone != nil || Calendar.current.identifier != .gregorian { // Petalday: plugins/reminders-travel.js
      dateComponents.calendar = Calendar.init(identifier: .iso8601)
    }
`;

/** The package's source with the line changed; the same again when it is changed already. */
function follow(source) {
  const text = source.replace(/\r\n/g, '\n');
  if (text.includes(FOLLOW)) return text;
  if (text.split(LINE).length !== 2) throw new Error(`plugins/reminders-travel.js: expo-notifications' ${FILE} has changed. Look again at how it sets a reminder's calendar.`);
  return text.replace(LINE, () => FOLLOW);
}

module.exports = config => withDangerousMod(config, ['ios', c => {
  const file = join(dirname(require.resolve('expo-notifications/package.json', { paths: [c.modRequest.projectRoot] })), FILE);
  writeFileSync(file, follow(readFileSync(file, 'utf8')));
  return c;
}]);
module.exports.follow = follow;
module.exports.FILE = FILE;
