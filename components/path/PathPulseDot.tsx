import { useEffect, useRef } from "react";
import { Animated, Easing, View, type ViewStyle } from "react-native";

interface PathPulseDotProps {
  size?: number;
  color?: string;
  /** When false the dot still renders but does not animate. */
  animated?: boolean;
  style?: ViewStyle;
}

/**
 * Soft 3-second peach pulse used as the "active Path" signifier on bundle
 * cards and the home Path strip. Mirrors the `bundle-pulse` keyframe in
 * `mobile/new_path/Frontend/Shalem (3)/design-canvas.jsx`.
 */
export function PathPulseDot({
  size = 8,
  color = "#FFC479",
  animated = true,
  style,
}: PathPulseDotProps) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animated) {
      opacity.setValue(1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 1500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 1500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animated, opacity]);

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity,
        },
        style,
      ]}
    >
      <View />
    </Animated.View>
  );
}
