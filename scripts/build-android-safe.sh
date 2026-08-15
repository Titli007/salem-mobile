#!/bin/bash

# Safe Android Build Script with Version Persistence
# This script ensures version information is preserved through prebuild and build process

set -e  # Exit on any error

MOBILE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# APP_VARIANT=shalem makes Android show "Shalem" on the launcher icon (per app.config.js)
export APP_VARIANT=shalem
cd "$MOBILE_ROOT"

echo "🚀 Starting Android build with version persistence..."

# Step 1: Sync version to all config files (including app.json)
echo "📱 Step 1: Syncing version information..."
npm run sync-version

# Step 2: Run prebuild (this regenerates android directory)
echo "🔨 Step 2: Running Expo prebuild..."
npx expo prebuild --platform android

# Step 3: Restore version information and bootsplash assets after prebuild
echo "🔄 Step 3: Restoring version information and bootsplash assets after prebuild..."
npm run post-prebuild

# Step 4: Build the APK
echo "📦 Step 4: Building APK..."
cd android
./gradlew assembleRelease --stacktrace

echo "✅ Build completed successfully!"
echo "📍 APK Location: android/app/build/outputs/apk/release/app-release.apk"
