// Free Apple ID ("Personal Team") builds cannot be signed with the Push Notifications capability.
// When HALT_FREE_SIGNING=1, drop the aps-environment entitlement that expo-notifications adds, so
// `npm run ios:device` can install on your own iPhone. Local notifications still work; remote push
// needs a paid Apple Developer account (TestFlight or App Store builds, where this flag is not set).
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withFreeSigning(config) {
  return withEntitlementsPlist(config, (c) => {
    if (process.env.HALT_FREE_SIGNING === '1') delete c.modResults['aps-environment'];
    return c;
  });
};
