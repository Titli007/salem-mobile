#!/bin/bash

# Complete Android Development Build Script
# Handles: bootsplash assets -> version sync -> prebuild -> version restore -> run

set -e  # Exit on any error

MOBILE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# APP_VARIANT=shalem makes Android show "Shalem" on the launcher icon (per app.config.js)
export APP_VARIANT=shalem
cd "$MOBILE_ROOT"

echo "🚀 Starting complete Android development build..."

# Step 1: Sync version to all config files (including app.json)
echo "📱 Step 1: Syncing version information..."
npm run sync-version

# Step 2: Run prebuild (this regenerates android directory)
echo "🔨 Step 2: Running Expo prebuild..."
npx expo prebuild --platform android

# Step 3: Restore version information and bootsplash assets after prebuild
echo "🔄 Step 3: Restoring version information and bootsplash assets after prebuild..."
npm run post-prebuild

# Step 4: Run the Android app
echo "📲 Step 4: Running Android app..."
npm run android

echo "✅ Complete workflow finished successfully!"
