#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// This script ensures bootsplash assets exist for Android prebuild

const MOBILE_ROOT = path.resolve(__dirname, '..');
const BOOTSPLASH_DIR = path.join(MOBILE_ROOT, 'assets', 'bootsplash');
const ANDROID_BOOTSPLASH_DIR = path.join(BOOTSPLASH_DIR, 'android');
const LOGO_PATH = path.join(BOOTSPLASH_DIR, 'logo.png');

function ensureBootsplashAssets() {
  try {
    console.log('🔍 Checking bootsplash assets...');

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

    // Verify the required files exist
    if (fs.existsSync(ANDROID_BOOTSPLASH_DIR) && fs.existsSync(androidLogoPath)) {
      console.log('✅ Android bootsplash assets are ready');
      return true;
    } else {
      console.log('❌ Android bootsplash assets are missing');
      return false;
    }

  } catch (error) {
    console.error('Error ensuring bootsplash assets:', error.message);
    return false;
  }
}

// Run the check
if (!ensureBootsplashAssets()) {
  process.exit(1);
}
