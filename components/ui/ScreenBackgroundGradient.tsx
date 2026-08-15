/**
 * ScreenBackgroundGradient
 *
 * Subtle ambient gradient sized to fill a screen behind its content.
 * The Reflections/Practices design canvas calls for a soft vertical
 * gradient on the dark theme — slightly lifted at the top (where the
 * header sits) deepening toward the bottom — to add depth without
 * changing brand colors or card legibility.
 *
 * Renders absolutely positioned with `pointerEvents="none"` so it never
 * intercepts touches or shifts layout. Place it as the FIRST child of
 * the screen's root container; remaining children render on top.
 */

import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/**
 * Top → bottom stops. Sits inside the existing dark theme range but with
 * a wider spread than the v1 (which was too subtle to see). The top
 * stop lifts toward the `night` family with a faint warm undertone so
 * the header area feels softly illuminated; the bottom stop drops well
 * below the previous `dark` floor so the lower half visibly recedes.
 *
 * Picked to keep card legibility (`bg-night` cards sit at #252941):
 *   - cards on the top half: still pop because gradient top (#2A2E4A)
 *     is darker-saturated than the card color
 *   - cards on the bottom half: pop strongly against the deeper floor
 */
const GRADIENT_STOPS = ["#2A2E4A", "#1C1F33", "#0B0D1A"] as const;

export function ScreenBackgroundGradient() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[...GRADIENT_STOPS]}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
