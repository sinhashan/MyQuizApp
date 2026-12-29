const path = require('node:path');
const { withPlugins } = require('@expo/config-plugins');

const appPackagePath = require.resolve('@react-native-firebase/app/package.json');
const androidPlugins = require(path.join(
  path.dirname(appPackagePath),
  'plugin',
  'build',
  'android',
));

module.exports = (config) => withPlugins(config, [
  androidPlugins.withBuildscriptDependency,
  androidPlugins.withApplyGoogleServicesPlugin,
  androidPlugins.withCopyAndroidGoogleServices,
]);
