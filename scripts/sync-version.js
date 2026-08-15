const fs = require("fs");
const path = require("path");

const VERSION_FILE_PATH = path.resolve(__dirname, "../version.json");
const PACKAGE_JSON_PATH = path.resolve(__dirname, "../package.json");
const APP_JSON_PATH = path.resolve(__dirname, "../app.json");
const ANDROID_GRADLE_PATH = path.resolve(
  __dirname,
  "../android/app/build.gradle"
);
const IOS_INFO_PLIST_PATH = path.resolve(
  __dirname,
  "../ios/Shalem/Info.plist"
);

const versionConfig = JSON.parse(fs.readFileSync(VERSION_FILE_PATH, "utf8"));

// Updates:
// 1. package.json      -> version
// 2. app.json          -> expo.version, expo.android.versionCode, expo.ios.buildNumber
// 3. android/app/build.gradle -> versionCode, versionName
// 4. ios/Shalem/Info.plist -> CFBundleShortVersionString, CFBundleVersion

const { version, buildNumber } = versionConfig;

console.log(`Syncing version to: ${version} (Build: ${buildNumber})`);

// 1. Update package.json
const packageJson = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8"));
packageJson.version = version;
fs.writeFileSync(
  PACKAGE_JSON_PATH,
  JSON.stringify(packageJson, null, 2) + "\n"
);
console.log("✔ Updated package.json");

// 2. Update app.json
const appJson = JSON.parse(fs.readFileSync(APP_JSON_PATH, "utf8"));
if (appJson.expo) {
  appJson.expo.version = version;
  if (!appJson.expo.android) appJson.expo.android = {};
  appJson.expo.android.versionCode = buildNumber;
  if (!appJson.expo.ios) appJson.expo.ios = {};
  appJson.expo.ios.buildNumber = String(buildNumber);
  fs.writeFileSync(APP_JSON_PATH, JSON.stringify(appJson, null, 2) + "\n");
  console.log("✔ Updated app.json");
} else {
  console.log("⚠ Skipping app.json (no expo key found)");
}

// 3. Update Android build.gradle
let gradleContent = fs.readFileSync(ANDROID_GRADLE_PATH, "utf8");
// Replace versionCode
gradleContent = gradleContent.replace(
  /versionCode\s+(\d+)/,
  `versionCode ${buildNumber}`
);
// Replace versionName
gradleContent = gradleContent.replace(
  /versionName\s+"([^"]+)"/,
  `versionName "${version}"`
);
fs.writeFileSync(ANDROID_GRADLE_PATH, gradleContent);
console.log("✔ Updated android/app/build.gradle");

// 4. Update iOS Info.plist
// Note: This is a simple regex replacement. For complex XML, a parser is better,
// but for standard Info.plist keys, regex is usually sufficient.
let plistContent = fs.readFileSync(IOS_INFO_PLIST_PATH, "utf8");

// Replace CFBundleShortVersionString (Version Name)
// <key>CFBundleShortVersionString</key>
// <string>1.0.0</string>
plistContent = plistContent.replace(
  /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/,
  `$1${version}$2`
);

// Replace CFBundleVersion (Build Number)
// <key>CFBundleVersion</key>
// <string>1</string>
plistContent = plistContent.replace(
  /(<key>CFBundleVersion<\/key>\s*<string>)[^<]+(<\/string>)/,
  `$1${buildNumber}$2`
);

fs.writeFileSync(IOS_INFO_PLIST_PATH, plistContent);
console.log("✔ Updated ios/Shalem/Info.plist");

console.log("--------------------------------------------------");
console.log("Version synchronization complete.");
