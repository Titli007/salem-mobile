// mobile/app.config.js
//
// Dynamic Expo config for the Shalem rebrand.
// Currently returning base config from app.json as both platforms are Shalem now.

const {
  withXcodeProject,
  withAndroidManifest,
  withDangerousMod,
  AndroidConfig,
} = require('@expo/config-plugins');
const { execSync } = require('child_process');
const baseConfig = require('./app.json');

const APPLE_TEAM_ID = 'Y978KAP6Y9';

// AppsFlyer's SDK manifest also declares android:allowBackup,
// android:fullBackupContent and android:dataExtractionRules (which
// expo-build-properties / expo-secure-store set on our <application>), causing
// the manifest merger to fail. Tell the merger our values win. Owning all three
// here (in-memory) keeps it ordering-safe and avoids a duplicate `tools:replace`
// — the post-prebuild script no longer touches this attribute.
const withManifestBackupRulesReplace = (config) =>
  withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    manifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    application.$['tools:replace'] =
      'android:allowBackup,android:fullBackupContent,android:dataExtractionRules';

    return config;
  });

// EAS regenerates android/ via `expo prebuild` on its servers (the folder is
// gitignored), and there is no post-prebuild npm hook — so our local
// `npm run post-prebuild` never runs there. A dangerous mod is the supported way
// to run code after the Android template is generated, so it executes the same
// script on EAS and locally. The script self-skips its version + signing steps
// when EAS_BUILD=true (EAS owns app version via app.json and signing via its
// managed keystore).
const withPostPrebuild = (config) =>
  withDangerousMod(config, [
    'android',
    (config) => {
      execSync('node ./scripts/post-prebuild-restore-version.js', {
        cwd: config.modRequest.projectRoot,
        stdio: 'inherit',
      });
      return config;
    },
  ]);

const withAutomaticIosSigning = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const nativeTargets = project.pbxNativeTargetSection();

    for (const [targetId, target] of Object.entries(nativeTargets)) {
      if (!targetId || targetId.endsWith('_comment') || target.name !== 'Shalem') {
        continue;
      }

      const configurationList = project.pbxXCConfigurationList()[target.buildConfigurationList];
      if (!configurationList?.buildConfigurations) {
        continue;
      }

      for (const buildConfiguration of configurationList.buildConfigurations) {
        const configId = buildConfiguration.value;
        const buildSettings = project.pbxXCBuildConfigurationSection()[configId]?.buildSettings;
        if (!buildSettings?.PRODUCT_NAME) {
          continue;
        }

        buildSettings.DEVELOPMENT_TEAM = APPLE_TEAM_ID;
        buildSettings.CODE_SIGN_STYLE = 'Automatic';
        buildSettings.CODE_SIGN_IDENTITY = '"Apple Development"';
      }
    }

    return config;
  });

module.exports = ({ config }) => ({
  ...baseConfig.expo,
  plugins: [
    ...(baseConfig.expo.plugins || []),
    withAutomaticIosSigning,
    withManifestBackupRulesReplace,
    withPostPrebuild,
  ],
});
