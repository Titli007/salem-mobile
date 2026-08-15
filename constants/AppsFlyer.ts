import { Platform } from 'react-native';

/**
 * AppsFlyer Configuration Constants
 * 
 * Centralized place for AppsFlyer IDs, domains, and templates.
 * These are used by appsflyerService.ts and should be kept in sync
 * with the Affiliate Server configuration.
 */

export const APPSFLYER_CONFIG = {
  // Main IDs
  DEV_KEY: 'XtobiAQhZPcXGgH7jRusw3',
  APPLE_APP_ID: '6759284656', // App Store ID
  
  // Package Names / Bundle IDs
  PACKAGE_NAME: Platform.OS === 'android' ? 'com.zanlabs.shalem' : 'com.neshama.app',
  
  // OneLink Configuration
  // Template ID must match the OneLink template registered on the branded
  // subdomain below; a wrong ID makes the SDK fall back to go.onelink.me/<id>,
  // which doesn't resolve to the app and shows "app_not_found".
  ONELINK_TEMPLATE_ID: 'mETd',
  ONELINK_DOMAIN: 'shalem.onelink.me',
  
  // URI Schemes
  APP_URI_SCHEME: 'shalem://', // Unified to shalem:// as per app.json
  
  // Store URLs
  STORE_URL: {
    android: 'https://play.google.com/store/apps/details?id=com.zanlabs.shalem',
    ios: 'https://apps.apple.com/app/id6759284656',
  }
} as const;
