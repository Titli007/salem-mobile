import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

interface PathOrbProps {
  size?: number;
  /**
   * Slightly dim the orb (used on the dismissed home center card variant).
   */
  dim?: boolean;
}

/**
 * Soft radial orb used on the Path confirmation screen and as the icon on
 * "Begin a Path" home card. Implemented as a stack of progressively smaller
 * circles to approximate the radial gradient from the design canvas.
 */
export function PathOrb({ size = 180, dim = false }: PathOrbProps) {
  const opacity = dim ? 0.55 : 1;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        opacity,
      }}
    >
      <LinearGradient
        colors={["rgba(255,196,121,0.95)", "rgba(244,198,144,0.85)", "rgba(149,220,255,0.75)"]}
        start={{ x: 0.2, y: 0.1 }}
        end={{ x: 0.8, y: 0.9 }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          position: "absolute",
        }}
      />
      <LinearGradient
        colors={["rgba(255,255,255,0.55)", "rgba(255,196,121,0)"]}
        start={{ x: 0.3, y: 0.2 }}
        end={{ x: 0.7, y: 0.8 }}
        style={{
          width: size * 0.7,
          height: size * 0.7,
          borderRadius: size * 0.35,
          position: "absolute",
        }}
      />
    </View>
  );
}
