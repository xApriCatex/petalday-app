// Petalday's reminder is made on the phone; nothing is ever pushed to it. expo-notifications still asks for Apple's push
// right (aps-environment), and Expo adds that by itself as soon as the package is installed. The signing profile has no push,
// so the store build would fail. This takes the right, and the background mode that goes with it, out again, whoever adds them.
// It must stand first in app.json: of these steps, the one listed first runs last.
const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins');

module.exports = config => withInfoPlist(withEntitlementsPlist(config, c => {
  delete c.modResults['aps-environment'];
  return c;
}), c => {
  const modes = c.modResults.UIBackgroundModes;
  if (Array.isArray(modes)) {
    const left = modes.filter(m => m !== 'remote-notification');
    if (left.length) c.modResults.UIBackgroundModes = left; else delete c.modResults.UIBackgroundModes;
  }
  return c;
});
