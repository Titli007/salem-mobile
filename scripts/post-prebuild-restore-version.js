#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// This script runs after Expo prebuild to restore version information
// and ensure bootsplash assets that get overwritten during the prebuild process

const VERSION_FILE_PATH = path.resolve(__dirname, "../version.json");
const ANDROID_GRADLE_PATH = path.resolve(
  __dirname,
  "../android/app/build.gradle"
);
const ANDROID_MANIFEST_PATH = path.resolve(
  __dirname,
  "../android/app/src/main/AndroidManifest.xml"
);
const ANDROID_DRAWABLE_PATH = path.resolve(
  __dirname,
  "../android/app/src/main/res/drawable"
);
const ANDROID_RES_PATH = path.resolve(
  __dirname,
  "../android/app/src/main/res"
);
const ANDROID_VALUES_PATH = path.resolve(
  __dirname,
  "../android/app/src/main/res/values"
);
const ANDROID_COLORS_PATH = path.join(ANDROID_VALUES_PATH, "colors.xml");
const ANDROID_STYLES_PATH = path.join(ANDROID_VALUES_PATH, "styles.xml");
const ANDROID_LAUNCHER_BACKGROUND_PATH = path.join(
  ANDROID_DRAWABLE_PATH,
  "ic_launcher_background.xml"
);
const BOOTSPLASH_DIR = path.resolve(__dirname, "../assets/bootsplash");
const ANDROID_BOOTSPLASH_DIR = path.join(BOOTSPLASH_DIR, 'android');
const LOGO_PATH = path.join(BOOTSPLASH_DIR, 'logo.png');

function ensureBootsplashAssets() {
  try {
    console.log('🎨 Checking bootsplash assets after prebuild...');

    // Create android directory if it doesn't exist
    if (!fs.existsSync(ANDROID_BOOTSPLASH_DIR)) {
      console.log('📁 Creating android bootsplash directory...');
      fs.mkdirSync(ANDROID_BOOTSPLASH_DIR, { recursive: true });
    }

    // Copy logo.png to android directory if it doesn't exist
    const androidLogoPath = path.join(ANDROID_BOOTSPLASH_DIR, 'logo.png');
    if (!fs.existsSync(androidLogoPath) && fs.existsSync(LOGO_PATH)) {
      console.log('📋 Copying logo to android bootsplash directory...');
      fs.copyFileSync(LOGO_PATH, androidLogoPath);
    }

    // Create drawable directory if it doesn't exist
    if (!fs.existsSync(ANDROID_DRAWABLE_PATH)) {
      console.log('📁 Creating Android drawable directory...');
      fs.mkdirSync(ANDROID_DRAWABLE_PATH, { recursive: true });
    }

    // Copy logo to Android drawable resources as bootsplash_logo
    const bootsplashDrawablePath = path.join(ANDROID_DRAWABLE_PATH, 'bootsplash_logo.png');
    if (!fs.existsSync(bootsplashDrawablePath) && fs.existsSync(LOGO_PATH)) {
      console.log('🎨 Copying bootsplash_logo to Android drawable resources...');
      fs.copyFileSync(LOGO_PATH, bootsplashDrawablePath);
    }

    // Verify the required files exist
    const bootsplashAssetsReady = fs.existsSync(ANDROID_BOOTSPLASH_DIR) && fs.existsSync(androidLogoPath);
    const drawableAssetsReady = fs.existsSync(ANDROID_DRAWABLE_PATH) && fs.existsSync(bootsplashDrawablePath);

    if (bootsplashAssetsReady && drawableAssetsReady) {
      console.log("✔ Android bootsplash assets are ready after prebuild");
      return true;
    } else {
      console.log("⚠ Some Android bootsplash assets are missing after prebuild");
      return false;
    }

  } catch (error) {
    console.error('Error ensuring bootsplash assets:', error.message);
    return false;
  }
}

function fixAndroidManifestMerger() {
  try {
    console.log('🔧 Checking AndroidManifest.xml for merger issues...');

    if (!fs.existsSync(ANDROID_MANIFEST_PATH)) {
      console.log('⚠ AndroidManifest.xml not found - skipping manifest fix');
      return;
    }

    let manifestContent = fs.readFileSync(ANDROID_MANIFEST_PATH, "utf8");

    // Check if the tools:replace attribute is missing for allowBackup
    const applicationTagRegex = /<application[^>]*android:allowBackup="false"[^>]*>/;
    const hasToolsReplace = manifestContent.includes('tools:replace="android:allowBackup"');

    if (applicationTagRegex.test(manifestContent) && !hasToolsReplace) {
      // Add tools:replace="android:allowBackup" to the application tag before the closing angle bracket
      manifestContent = manifestContent.replace(
        /(<application[^>]*android:allowBackup="false"[^>]*)(>)/,
        '$1 tools:replace="android:allowBackup"$2'
      );
      fs.writeFileSync(ANDROID_MANIFEST_PATH, manifestContent);
      console.log("✔ Fixed AndroidManifest.xml allowBackup merger issue");
    } else {
      console.log("✔ AndroidManifest.xml allowBackup merger issue already fixed");
    }

  } catch (error) {
    console.error('Error fixing AndroidManifest.xml:', error.message);
  }
}

function removeCameraPermission() {
  try {
    console.log('🚫 Removing CAMERA permission from AndroidManifest.xml...');

    if (!fs.existsSync(ANDROID_MANIFEST_PATH)) {
      console.log('⚠ AndroidManifest.xml not found - skipping permission removal');
      return;
    }

    let manifestContent = fs.readFileSync(ANDROID_MANIFEST_PATH, "utf8");

    // Ensure the tools namespace is present
    if (!manifestContent.includes('xmlns:tools="http://schemas.android.com/tools"')) {
      manifestContent = manifestContent.replace(
        '<manifest',
        '<manifest xmlns:tools="http://schemas.android.com/tools"'
      );
    }

    // Add the remove instruction if it's not already there
    if (!manifestContent.includes('android.permission.CAMERA') || !manifestContent.includes('tools:node="remove"')) {
      // Remove any existing CAMERA permission lines first to avoid duplicates
      manifestContent = manifestContent.replace(/<uses-permission[^>]*android:name="android\.permission\.CAMERA"[^>]*\/>/g, '');
      
      // Inject the removal instruction
      manifestContent = manifestContent.replace(
        '</manifest>',
        '    <uses-permission android:name="android.permission.CAMERA" tools:node="remove" />\n</manifest>'
      );
      
      fs.writeFileSync(ANDROID_MANIFEST_PATH, manifestContent);
      console.log("✔ Added tools:node=\"remove\" for CAMERA permission");
    } else {
      console.log("✔ CAMERA permission already marked for removal");
    }

  } catch (error) {
    console.error('Error removing CAMERA permission:', error.message);
  }
}

function restoreVersionAfterPrebuild() {
  try {
    // Read version.json
    if (!fs.existsSync(VERSION_FILE_PATH)) {
      console.error('Error: version.json not found at', VERSION_FILE_PATH);
      process.exit(1);
    }

    const versionConfig = JSON.parse(fs.readFileSync(VERSION_FILE_PATH, "utf8"));
    const { version, buildNumber } = versionConfig;

    console.log(`Restoring version after prebuild: ${version} (Build: ${buildNumber})`);

    // Check if build.gradle exists (it should after prebuild)
    if (!fs.existsSync(ANDROID_GRADLE_PATH)) {
      console.log('⚠ android/app/build.gradle not found - skipping Android version restore');
      return;
    }

    // Update Android build.gradle
    let gradleContent = fs.readFileSync(ANDROID_GRADLE_PATH, "utf8");
    
    // Replace versionCode
    const versionCodeRegex = /versionCode\s+\d+/;
    if (versionCodeRegex.test(gradleContent)) {
      gradleContent = gradleContent.replace(versionCodeRegex, `versionCode ${buildNumber}`);
      console.log("✔ Restored versionCode in android/app/build.gradle");
    } else {
      console.log("⚠ Could not find versionCode pattern in build.gradle");
    }

    // Replace versionName
    const versionNameRegex = /versionName\s+"[^"]*"/;
    if (versionNameRegex.test(gradleContent)) {
      gradleContent = gradleContent.replace(versionNameRegex, `versionName "${version}"`);
      console.log("✔ Restored versionName in android/app/build.gradle");
    } else {
      console.log("⚠ Could not find versionName pattern in build.gradle");
    }

    fs.writeFileSync(ANDROID_GRADLE_PATH, gradleContent);
    console.log("✅ Version restoration complete after prebuild");

  } catch (error) {
    console.error('Error during version restoration:', error.message);
    process.exit(1);
  }
}

function fixAndroidSigningConfig() {
  try {
    console.log('🔑 Checking Android signing configuration...');

    if (!fs.existsSync(ANDROID_GRADLE_PATH)) {
      console.log('⚠ build.gradle not found - skipping signing fix');
      return;
    }

    let gradleContent = fs.readFileSync(ANDROID_GRADLE_PATH, "utf8");

    const releaseSigningConfig = `
        release {
            if (project.hasProperty('MYAPP_RELEASE_STORE_FILE')) {
                storeFile file(project.property('MYAPP_RELEASE_STORE_FILE'))
                storePassword project.property('MYAPP_RELEASE_STORE_PASSWORD')
                keyAlias project.property('MYAPP_RELEASE_KEY_ALIAS')
                keyPassword project.property('MYAPP_RELEASE_KEY_PASSWORD')
            }
        }`;

    // Look specifically for the signingConfigs block
    const signingConfigsRegex = /signingConfigs\s*{([\s\S]*?)}/;
    const match = gradleContent.match(signingConfigsRegex);

    if (match) {
      const signingConfigsContent = match[1];
      if (!signingConfigsContent.includes('release {')) {
        // Inject release block into signingConfigs
        gradleContent = gradleContent.replace(
          /(signingConfigs\s*{)/,
          `$1${releaseSigningConfig}`
        );
        console.log("✔ Injected release signingConfig into build.gradle");
      } else {
        console.log("✔ Release signing block already exists in signingConfigs");
      }
    } else {
      console.log("⚠ Could not find signingConfigs block in build.gradle");
    }

    // 2. Point release buildType to signingConfigs.release
    // We look for the release block and replace its signingConfig
    const releaseBlockRegex = /(buildTypes\s*{[\s\S]*?release\s*{[\s\S]*?signingConfig\s+)signingConfigs\.debug/;
    
    if (releaseBlockRegex.test(gradleContent)) {
      gradleContent = gradleContent.replace(releaseBlockRegex, '$1signingConfigs.release');
      console.log("✔ Pointed release buildType to signingConfigs.release");
    } else {
      console.log("ℹ Release buildType already pointed to release config or pattern not found");
    }

    fs.writeFileSync(ANDROID_GRADLE_PATH, gradleContent);

  } catch (error) {
    console.error('Error fixing Android signing config:', error.message);
  }
}

function fixSplashThemeConflicts() {
  try {
    console.log('✨ Harmonizing splash themes and colors...');

    // 1. Fix colors.xml background
    if (fs.existsSync(ANDROID_COLORS_PATH)) {
      let colorsContent = fs.readFileSync(ANDROID_COLORS_PATH, "utf8");
      if (colorsContent.includes('name="splashscreen_background">#FFFFFF')) {
        colorsContent = colorsContent.replace(
          'name="splashscreen_background">#FFFFFF',
          'name="splashscreen_background">#1C1F33'
        );
        fs.writeFileSync(ANDROID_COLORS_PATH, colorsContent);
        console.log("✔ Fixed colors.xml background to #1C1F33");
      }
    }

    // 2. Keep any Expo-generated legacy splash bitmap visually identical to BootSplash.
    // Some Android launch paths can still package splashscreen_logo.png even when
    // MainActivity uses BootTheme, so make the fallback asset harmless.
    const drawableDensities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
    drawableDensities.forEach((density) => {
      const drawableDir = path.join(ANDROID_RES_PATH, `drawable-${density}`);
      const bootSplashLogo = path.join(drawableDir, 'bootsplash_logo.png');
      const legacySplashLogo = path.join(drawableDir, 'splashscreen_logo.png');

      if (fs.existsSync(bootSplashLogo)) {
        fs.copyFileSync(bootSplashLogo, legacySplashLogo);
      }
    });

    // 3. Keep the launcher adaptive icon background as a plain color. A stale
    // splash bitmap here can appear as the Android launch animation before
    // BootSplash takes over.
    if (fs.existsSync(ANDROID_LAUNCHER_BACKGROUND_PATH)) {
      const launcherBackground = `<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/iconBackground"/>
</shape>
`;
      fs.writeFileSync(ANDROID_LAUNCHER_BACKGROUND_PATH, launcherBackground);
    }

    // 4. Fix styles.xml theme inheritance
    if (fs.existsSync(ANDROID_STYLES_PATH)) {
      let stylesContent = fs.readFileSync(ANDROID_STYLES_PATH, "utf8");
      
      // If Theme.App.SplashScreen exists with the wrong parent or background, point it to BootTheme
      if (stylesContent.includes('name="Theme.App.SplashScreen"')) {
        const legacySplashRegex = /<style name="Theme\.App\.SplashScreen" parent="AppTheme">[\s\S]*?<\/style>/;
        const harmonizedSplash = `
  <style name="Theme.App.SplashScreen" parent="Theme.BootSplash">
    <item name="postBootSplashTheme">@style/AppTheme</item>
    <item name="bootSplashBackground">@color/bootsplash_background</item>
    <item name="bootSplashLogo">@drawable/bootsplash_logo</item>
  </style>`;
        
        stylesContent = stylesContent.replace(legacySplashRegex, harmonizedSplash);
        fs.writeFileSync(ANDROID_STYLES_PATH, stylesContent);
        console.log("✔ Harmonized Theme.App.SplashScreen with BootTheme");
      }
    }

  } catch (error) {
    console.error('Error harmonizing splash themes:', error.message);
  }
}

// On EAS this script runs via the withPostPrebuild config plugin (app.config.js)
// during prebuild. EAS sets EAS_BUILD=true, which we use to skip steps it owns.
const IS_EAS = process.env.EAS_BUILD === 'true';

// Run all restoration processes
console.log(`🔄 Starting post-prebuild restoration${IS_EAS ? ' (EAS)' : ''}...`);
ensureBootsplashAssets();
// NOTE: the android:allowBackup tools:replace merger fix is now handled by the
// withManifestBackupRulesReplace config plugin (app.config.js) so it applies on
// EAS too. Calling fixAndroidManifestMerger() here would add a second
// `tools:replace` attribute and clobber the plugin's value, so it is omitted.
removeCameraPermission();
if (!IS_EAS) {
  // Skipped on EAS: it derives versionCode/versionName from app.json
  // (appVersionSource: "local") and signs with its own managed keystore.
  // Running these on EAS would be redundant (version) or break release signing.
  restoreVersionAfterPrebuild();
  fixAndroidSigningConfig();
}
fixSplashThemeConflicts();
console.log('🎉 Post-prebuild restoration completed successfully!');
