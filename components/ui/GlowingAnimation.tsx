import React, { useEffect, useState, useCallback } from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Defs, RadialGradient, Stop, Circle, Path } from "react-native-svg";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

// Animation states from Figma (6 states)
// Each state has: centerX, centerY, rx, ry, innerStopOffset
const ANIMATION_STATES = [
  { cx: 0.50, cy: 0.5916, rx: 0.50, ry: 0.4642, innerOffset: 0.3702 },
  { cx: 0.50, cy: 0.3721, rx: 0.50, ry: 0.5127, innerOffset: 0.149 },
  { cx: 0.7296, cy: 0.8651, rx: 0.6447, ry: 0.3104, innerOffset: 0.3702 },
  { cx: 0.063, cy: 0.671, rx: 0.7074, ry: 0.6486, innerOffset: 0.1971 },
  { cx: 0.50, cy: 0.6186, rx: 0.50, ry: 0.4582, innerOffset: 0.1827 },
  { cx: 0.50, cy: 0.6186, rx: 0.50, ry: 0.4582, innerOffset: 0.6875 },
];

// Colors from Figma
const SKY_COLOR = "#95DCFF";
const PEACH_COLOR = "#FFC479";

// Flame SVG path (original 24x24 viewBox from Figma)
const FLAME_PATH =
  "M12.0625 2.06499C11.7729 1.93801 11.4876 2.02684 11.3041 2.21373C11.1259 2.39527 11.0367 2.67234 11.0992 2.9517C11.1979 3.39264 11.25 3.85139 11.25 4.32261C11.25 5.39845 10.9789 6.15196 10.5123 6.7766C10.038 7.41159 9.35149 7.92854 8.48466 8.51183C8.47103 8.521 8.45834 8.53149 8.44678 8.54314C8.37699 8.61347 8.29949 8.67562 8.21748 8.73121C6.42726 9.94458 5.25 11.996 5.25 14.3226C5.25 18.0505 8.27208 21.0726 12 21.0726C15.7279 21.0726 18.75 18.0505 18.75 14.3226C18.75 13.2281 18.4893 12.1937 18.0264 11.2788C17.9887 11.2044 17.9164 11.1537 17.8336 11.1436C17.7508 11.1335 17.6684 11.1653 17.614 11.2285C17.5435 11.3102 17.4744 11.3909 17.4064 11.4704C16.5281 12.4966 15.8193 13.3247 14.3662 13.6946C14.3044 13.7104 14.266 13.6987 14.2387 13.6817C14.2067 13.6616 14.1716 13.6216 14.1476 13.5578C14.0975 13.4246 14.119 13.2549 14.2216 13.1436C14.9988 12.301 15.5509 11.1572 15.7482 9.53008C16.1177 6.48218 14.7325 3.23559 12.0625 2.06499Z";

// Linear interpolation helper
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Easing function (ease-in-out)
const easeInOut = (t: number) => {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
};

interface GlowingAnimationProps {
  shape: "orb" | "flame";
  /**
   * Target size in dp at the **regular** device width (380–768dp).
   * Component scales this down on compact-width and up on wide-width
   * automatically. Pass `responsive={false}` to opt out.
   */
  size?: number;
  isListening?: boolean;
  /** Timer progress from 0 to 1 (1 = full ring, 0 = empty). Used for countdown visualization. */
  timerProgress?: number;
  /**
   * When true (default), the `size` prop is treated as the regular-width
   * size and scaled per device. Set to false if the caller already
   * computed a device-specific size via `useResponsiveLayout().scale(...)`.
   */
  responsive?: boolean;
}

export function GlowingAnimation({
  shape = "orb",
  size: sizeProp = 240,
  isListening = false,
  timerProgress = 1,
  responsive = true,
}: GlowingAnimationProps) {
  const { scale: deviceScale } = useResponsiveLayout();
  // Auto-scale: compact gets ~78% of the regular size, wide gets ~122%.
  // Matches the orb ratios in the kit's shipped patches
  // (compact:140, regular:180, wide:220 ≈ 0.78 / 1.0 / 1.22).
  const size = responsive
    ? deviceScale({
        compact: Math.round(sizeProp * 0.78),
        regular: sizeProp,
        wide: Math.round(sizeProp * 1.22),
      })
    : sizeProp;
  const [gradientState, setGradientState] = useState({
    cx: ANIMATION_STATES[0].cx,
    cy: ANIMATION_STATES[0].cy,
    rx: ANIMATION_STATES[0].rx,
    ry: ANIMATION_STATES[0].ry,
    innerOffset: ANIMATION_STATES[0].innerOffset,
  });

  const animate = useCallback(() => {
    const duration = 1000; // ms per state transition
    const frameRate = 60;
    const frameTime = 1000 / frameRate;
    let currentStateIndex = 0;
    let progress = 0;

    const interval = setInterval(() => {
      progress += frameTime / duration;

      if (progress >= 1) {
        progress = 0;
        currentStateIndex = (currentStateIndex + 1) % ANIMATION_STATES.length;
      }

      const currentState = ANIMATION_STATES[currentStateIndex];
      const nextState =
        ANIMATION_STATES[(currentStateIndex + 1) % ANIMATION_STATES.length];
      const easedProgress = easeInOut(progress);

      setGradientState({
        cx: lerp(currentState.cx, nextState.cx, easedProgress),
        cy: lerp(currentState.cy, nextState.cy, easedProgress),
        rx: lerp(currentState.rx, nextState.rx, easedProgress),
        ry: lerp(currentState.ry, nextState.ry, easedProgress),
        innerOffset: lerp(
          currentState.innerOffset,
          nextState.innerOffset,
          easedProgress
        ),
      });
    }, frameTime);

    return interval;
  }, []);

  useEffect(() => {
    const interval = animate();
    return () => clearInterval(interval);
  }, [animate]);

  // For orb: use size x size viewBox, for flame: use 24x24 viewBox (original)
  const viewBox = shape === "orb" ? `0 0 ${size} ${size}` : "0 0 24 24";

  // Timer ring dimensions
  // The ring is slightly larger than the orb (based on Figma: 216 stroke vs 200 orb = 1.08x)
  const strokeSize = size * 1.08;
  const strokeOffset = (strokeSize - size) / 2;

  // Ring parameters for countdown timer
  const ringRadius = (strokeSize / 2) - 4; // Slightly smaller than container
  const ringStrokeWidth = 8;
  const ringCircumference = 2 * Math.PI * ringRadius;

  // Calculate stroke-dashoffset based on timer progress
  // Progress 1 = full ring (offset = 0), Progress 0 = empty (offset = circumference)
  const strokeDashoffset = ringCircumference * (1 - timerProgress);

  // Only show timer ring when listening and shape is orb
  const showTimerRing = isListening && shape === "orb";

  // Use larger container only when timer ring is visible
  const containerSize = showTimerRing ? strokeSize : size;
  const orbOffset = showTimerRing ? strokeOffset : 0;

  return (
    <View style={[styles.container, { width: containerSize, height: containerSize }]}>
      {/* Timer ring - countdown visualization that shrinks from full to empty */}
      {showTimerRing && (
        <View
          style={[
            styles.strokeContainer,
            { width: strokeSize, height: strokeSize },
          ]}
        >
          <Svg width={strokeSize} height={strokeSize} viewBox={`0 0 ${strokeSize} ${strokeSize}`}>
            {/* Countdown ring - shrinks as time passes (clockwise from top) */}
            <Circle
              cx={strokeSize / 2}
              cy={strokeSize / 2}
              r={ringRadius}
              stroke={SKY_COLOR}
              strokeWidth={ringStrokeWidth}
              fill="none"
              strokeDasharray={ringCircumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              // Start from top (-90deg) and flip horizontally to animate clockwise
              transform={`translate(${strokeSize}, 0) scale(-1, 1) rotate(-90 ${strokeSize / 2} ${strokeSize / 2})`}
            />
          </Svg>
        </View>
      )}

      {/* Main orb/flame */}
      <View style={[styles.orbContainer, { top: orbOffset, left: orbOffset }]}>
        <Svg width={size} height={size} viewBox={viewBox}>
          <Defs>
            <RadialGradient
              id="glowGradient"
              cx={`${gradientState.cx * 100}%`}
              cy={`${gradientState.cy * 100}%`}
              rx={`${gradientState.rx * 100}%`}
              ry={`${gradientState.ry * 100}%`}
            >
              <Stop
                offset={`${gradientState.innerOffset * 100}%`}
                stopColor={SKY_COLOR}
              />
              <Stop offset="100%" stopColor={PEACH_COLOR} />
            </RadialGradient>
          </Defs>

          {shape === "orb" ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={size / 2}
              fill="url(#glowGradient)"
            />
          ) : (
            <Path d={FLAME_PATH} fill="url(#glowGradient)" />
          )}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
  },
  strokeContainer: {
    position: "absolute",
  },
  orbContainer: {
    position: "absolute",
  },
});
