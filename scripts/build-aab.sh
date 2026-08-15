#!/bin/bash

# Configuration
MOBILE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# APP_VARIANT=shalem makes Android show "Shalem" on the launcher icon (per app.config.js)
export APP_VARIANT=shalem
ANDROID_DIR="$MOBILE_ROOT/android"
# TODO: Generate a new keystore for the com.zanlabs.shalem Android app
# named @xelinc__shalem.jks. The original Neshama keystore stays for any
# iOS-related signing.
KEYSTORE_PATH="$MOBILE_ROOT/keystores/@xelinc__shalem.jks"
ALIAS="shalem-upload"
STORE_PASSWORD="shalem"
KEY_PASSWORD="shalem"
ENV_FILE="$MOBILE_ROOT/.env"
PROD_ENV_FILE="$MOBILE_ROOT/.env.production"
TEMP_ENV_BACKUP="$MOBILE_ROOT/.env.backup"

# Function to restore .env file on exit
cleanup() {
  if [ -f "$TEMP_ENV_BACKUP" ]; then
    echo "Restoring original .env..."
    mv "$TEMP_ENV_BACKUP" "$ENV_FILE"
  fi
}
trap cleanup EXIT

echo "Using keystore: $KEYSTORE_PATH"

# Switch to Production Environment
if [ -f "$PROD_ENV_FILE" ]; then
  echo "Switching to production environment..."
  if [ -f "$ENV_FILE" ]; then
    cp "$ENV_FILE" "$TEMP_ENV_BACKUP"
  fi
  cp "$PROD_ENV_FILE" "$ENV_FILE"
  echo "Environment loaded: Production"

  # Export the production env so Expo/Sentry/Gradle child processes can read it.
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
else
  echo "Warning: .env.production not found! Using existing .env"
fi

# --- WORKAROUND FOR NEW ARCHITECTURE ---
# Some libraries don't generate their JNI folders early enough for CMake
# which causes the build to fail. We create them manually if missing.
echo "Ensuring New Architecture JNI directories exist..."
modules=(
  "@react-native-async-storage/async-storage"
  "react-native-bootsplash"
  "react-native-reanimated"
  "react-native-view-shot"
  "react-native-webview"
  "react-native-worklets"
)

for mod in "${modules[@]}"; do
  DIR="$MOBILE_ROOT/node_modules/$mod/android/build/generated/source/codegen/jni"
  if [ ! -d "$DIR" ]; then
    mkdir -p "$DIR"
  fi
done
# ---------------------------------------

echo "Building Release AAB (Android App Bundle)..."

# Run Gradle from the android directory
# Using absolute path for gradlew and -p to avoid getcwd issues
"$ANDROID_DIR/gradlew" -p "$ANDROID_DIR" bundleRelease \
  -PMYAPP_RELEASE_STORE_FILE="$KEYSTORE_PATH" \
  -PMYAPP_RELEASE_STORE_PASSWORD="$STORE_PASSWORD" \
  -PMYAPP_RELEASE_KEY_ALIAS="$ALIAS" \
  -PMYAPP_RELEASE_KEY_PASSWORD="$KEY_PASSWORD" \
  --stacktrace

if [ $? -eq 0 ]; then
  echo "--------------------------------------------------"
  echo "BUILD SUCCESSFUL!"
  echo "AAB Location: mobile/android/app/build/outputs/bundle/release/app-release.aab"
  echo "--------------------------------------------------"
else
  echo "--------------------------------------------------"
  echo "BUILD FAILED!"
  echo "--------------------------------------------------"
  exit 1
fi
