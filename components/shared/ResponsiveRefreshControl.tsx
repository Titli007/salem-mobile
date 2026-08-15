/**
 * ResponsiveRefreshControl — wraps RN's RefreshControl with brand-correct
 * colors so the spinner is visible on the dark background.
 *
 * Use this everywhere instead of <RefreshControl> directly. Fixes Bug_05
 * (white-on-white spinner) across Home, Practices, and Journal.
 *
 * Usage:
 *   <ScrollView
 *     refreshControl={
 *       <ResponsiveRefreshControl
 *         refreshing={refreshing}
 *         onRefresh={onRefresh}
 *       />
 *     }
 *   >
 */

import { useEffect, useState } from "react";
import { Platform, RefreshControl, RefreshControlProps } from "react-native";

const SKY = "#95Dcff";
const PEACH = "#ffC479";
const NIGHT = "#252941";

export function ResponsiveRefreshControl(props: RefreshControlProps) {
  // iOS 26 doesn't apply `tintColor` on the initial render of UIRefreshControl
  // when hosted by RN — the spinner falls back to the system grey. Defer the
  // tint by two animation frames so the native view re-paints with it.
  // Android applies tint immediately, no workaround needed.
  const [tintColor, setTintColor] = useState<string | undefined>(
    Platform.select({ ios: undefined, android: SKY }),
  );

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setTintColor(SKY));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  return (
    <RefreshControl
      {...props}
      tintColor={tintColor}
      colors={[PEACH, SKY]}
      progressBackgroundColor={NIGHT}
    />
  );
}
