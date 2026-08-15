#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Paths
const mobileDir = path.dirname(__dirname); // Go up one level from scripts to mobile directory
const versionJsonPath = path.join(mobileDir, 'version.json');
const buildGradlePath = path.join(mobileDir, 'android', 'app', 'build.gradle');

function injectVersionToBuildGradle() {
  try {
    // Read version.json
    if (!fs.existsSync(versionJsonPath)) {
      console.error('Error: version.json not found at', versionJsonPath);
      process.exit(1);
    }

    const versionData = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    const { version, buildNumber } = versionData;

    console.log(`Reading version: ${version}, buildNumber: ${buildNumber}`);

    // Read build.gradle
    if (!fs.existsSync(buildGradlePath)) {
      console.error('Error: build.gradle not found at', buildGradlePath);
      process.exit(1);
    }

    let buildGradleContent = fs.readFileSync(buildGradlePath, 'utf8');

    // Replace versionCode
    const versionCodeRegex = /versionCode\s+\d+/;
    if (versionCodeRegex.test(buildGradleContent)) {
      buildGradleContent = buildGradleContent.replace(versionCodeRegex, `versionCode ${buildNumber}`);
      console.log(`Updated versionCode to ${buildNumber}`);
    } else {
      console.error('Error: Could not find versionCode line in build.gradle');
      process.exit(1);
    }

    // Replace versionName
    const versionNameRegex = /versionName\s+"[^"]*"/;
    if (versionNameRegex.test(buildGradleContent)) {
      buildGradleContent = buildGradleContent.replace(versionNameRegex, `versionName "${version}"`);
      console.log(`Updated versionName to ${version}`);
    } else {
      console.error('Error: Could not find versionName line in build.gradle');
      process.exit(1);
    }

    // Write back to build.gradle
    fs.writeFileSync(buildGradlePath, buildGradleContent, 'utf8');
    console.log('Successfully injected version into build.gradle');

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

// Run the injection
injectVersionToBuildGradle();
