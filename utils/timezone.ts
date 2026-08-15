import * as Localization from "expo-localization";

/**
 * Returns the device's IANA timezone identifier (e.g. "America/Los_Angeles").
 * Falls back to null if unavailable or blank.
 */
export const getDeviceTimezone = (): string | null => {
  try {
    const timezones = Localization.getCalendars()
    return timezones.length > 0 ? timezones[0].timeZone : null
  } catch (error) {
    console.warn("[timezone] Failed to read Localization.timezone", error);
    return null;
  }
};
