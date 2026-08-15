import {
  View,
  Pressable,
  ScrollView,
  ActivityIndicator,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Platform,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState, useRef, useMemo, useCallback } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path, Defs, LinearGradient, Stop, Circle, G } from "react-native-svg";
import { useEmotionCheckIn, EmotionCheckInDisplay } from "@/hooks";
import { Button } from "@/components/ui";
import { ResponsiveText, ScreenTitle } from "@/components/shared";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

const GRAPH_HEIGHT = 140;
const POINT_SPACING = 120; // Wider spacing for smoother curves
const GRAPH_PADDING = 80;

// Constant pieces of the per-point touch overlay, hoisted out of the
// `checkIns.map()` so they aren't re-allocated for every data point on each
// render. Only the dynamic left/top (x/y-derived) values stay inline.
const POINT_TOUCH_AREA_SIZE = Platform.OS === "android" ? 50 : 40;
const ANDROID_POINT_HIT_SLOP =
  Platform.OS === "android"
    ? { top: 10, bottom: 10, left: 10, right: 10 }
    : undefined;

// Convert value (1-4) to Y position (inverted: 4=top, 1=bottom)
const valueToY = (value: number) => {
  const padding = 25;
  const usableHeight = GRAPH_HEIGHT - padding * 2;
  return padding + ((4 - value) / 3) * usableHeight;
};

// Calculate total graph width based on number of points. screenWidth is passed
// in (from useResponsiveLayout) so the graph tracks ScreenSizer's emulated frame.
const getGraphWidth = (numPoints: number, screenWidth: number) => {
  return Math.max(screenWidth, GRAPH_PADDING * 2 + (numPoints - 1) * POINT_SPACING + 100);
};

// Generate ultra-smooth curve using Catmull-Rom to Bezier conversion
const generateSmoothCurve = (checkIns: EmotionCheckInDisplay[], graphWidth: number) => {
  if (checkIns.length < 2) return "";

  const points = checkIns.map((item, index) => ({
    x: GRAPH_PADDING + index * POINT_SPACING,
    y: valueToY(item.value),
  }));

  // Add virtual points for smooth entry/exit
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];

  const extendedPoints = [
    { x: -100, y: firstPoint.y },
    { x: -50, y: firstPoint.y },
    ...points,
    { x: graphWidth + 50, y: lastPoint.y },
    { x: graphWidth + 100, y: lastPoint.y },
  ];

  // Catmull-Rom tension (0.5 = centripetal, gives smoothest curves)
  const tension = 0.5;

  // Convert Catmull-Rom to cubic Bezier
  const catmullRomToBezier = (
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number }
  ) => {
    const d1 = Math.sqrt(Math.pow(p1.x - p0.x, 2) + Math.pow(p1.y - p0.y, 2));
    const d2 = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
    const d3 = Math.sqrt(Math.pow(p3.x - p2.x, 2) + Math.pow(p3.y - p2.y, 2));

    const d1a = Math.pow(d1, tension);
    const d2a = Math.pow(d2, tension);
    const d3a = Math.pow(d3, tension);

    const cp1x = (d1a * d1a * p2.x - d2a * d2a * p0.x + (2 * d1a * d1a + 3 * d1a * d2a + d2a * d2a) * p1.x) /
      (3 * d1a * (d1a + d2a));
    const cp1y = (d1a * d1a * p2.y - d2a * d2a * p0.y + (2 * d1a * d1a + 3 * d1a * d2a + d2a * d2a) * p1.y) /
      (3 * d1a * (d1a + d2a));

    const cp2x = (d3a * d3a * p1.x - d2a * d2a * p3.x + (2 * d3a * d3a + 3 * d3a * d2a + d2a * d2a) * p2.x) /
      (3 * d3a * (d3a + d2a));
    const cp2y = (d3a * d3a * p1.y - d2a * d2a * p3.y + (2 * d3a * d3a + 3 * d3a * d2a + d2a * d2a) * p2.y) /
      (3 * d3a * (d3a + d2a));

    return { cp1: { x: cp1x, y: cp1y }, cp2: { x: cp2x, y: cp2y } };
  };

  // Build path
  let path = `M ${extendedPoints[0].x} ${extendedPoints[0].y}`;
  path += ` L ${extendedPoints[1].x} ${extendedPoints[1].y}`;

  for (let i = 1; i < extendedPoints.length - 2; i++) {
    const p0 = extendedPoints[i - 1];
    const p1 = extendedPoints[i];
    const p2 = extendedPoints[i + 1];
    const p3 = extendedPoints[i + 2];

    const { cp1, cp2 } = catmullRomToBezier(p0, p1, p2, p3);

    // Check for NaN and use fallback
    if (isNaN(cp1.x) || isNaN(cp1.y) || isNaN(cp2.x) || isNaN(cp2.y)) {
      const midX = (p1.x + p2.x) / 2;
      path += ` Q ${midX} ${p1.y} ${midX} ${(p1.y + p2.y) / 2}`;
      path += ` Q ${midX} ${p2.y} ${p2.x} ${p2.y}`;
    } else {
      path += ` C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${p2.x} ${p2.y}`;
    }
  }

  return path;
};

// Check-in Graph Screen
export default function CheckInGraphScreen() {
  const insets = useSafeAreaInsets();
  const { scale, isCompactHeight, width: screenWidth } = useResponsiveLayout();
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);
  const [selectedPoint, setSelectedPoint] = useState<string | null>(null);
  const [scrollPosition, setScrollPosition] = useState({ x: 0, contentWidth: 0, containerWidth: 0 });
  const scrollViewRef = useRef<ScrollView>(null);

  const {
    checkIns,
    hasCheckIns,
    hasCheckedInToday,
    isLoading,
    error,
    refetch,
  } = useEmotionCheckIn();

  // Track scroll position for showing indicators
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    setScrollPosition({
      x: contentOffset.x,
      contentWidth: contentSize.width,
      containerWidth: layoutMeasurement.width,
    });
  }, []);

  const setContainerWidth = useCallback((width: number) => {
    if (!width) return;
    setScrollPosition((prev) => ({
      ...prev,
      containerWidth: width,
    }));
  }, []);

  const setContentWidth = useCallback((width: number) => {
    if (!width) return;
    setScrollPosition((prev) => ({
      ...prev,
      contentWidth: width,
    }));
  }, []);

  // Calculate if we can scroll in each direction
  const canScrollLeft = scrollPosition.x > 10; // Small threshold to avoid flickering
  // Show right indicator if content is wider than container, or if we haven't measured yet (default to showing for 4+ check-ins)
  const hasScrollableContent = scrollPosition.contentWidth > scrollPosition.containerWidth;
  const canScrollRight = hasScrollableContent
    ? scrollPosition.x < scrollPosition.contentWidth - scrollPosition.containerWidth - 10
    : checkIns.length > 3; // Default to true for 4+ check-ins before first scroll event

  // Auto-select the latest check-in (last item) to show its tooltip, but only for multiple check-ins
  useFocusEffect(
    useCallback(() => {
      if (checkIns.length > 1 && !selectedPoint) {
        setSelectedPoint(checkIns[checkIns.length - 1].id);
      }
    }, [checkIns, selectedPoint])
  );

  const scrollToLatest = useCallback(() => {
    if (checkIns.length <= 1) return;

    const lastIndex = checkIns.length - 1;
    const lastX = GRAPH_PADDING + lastIndex * POINT_SPACING;
    const containerWidth = scrollPosition.containerWidth || screenWidth;
    const contentWidth = scrollPosition.contentWidth || getGraphWidth(checkIns.length, screenWidth);
    const maxX = Math.max(0, contentWidth - containerWidth);
    const targetX = Math.min(maxX, Math.max(0, lastX - containerWidth / 2));

    scrollViewRef.current?.scrollTo({ x: targetX, animated: true });
  }, [checkIns, scrollPosition.containerWidth, scrollPosition.contentWidth, screenWidth]);

  useFocusEffect(
    useCallback(() => {
      const id = setTimeout(() => {
        scrollToLatest();
      }, 100);
      return () => clearTimeout(id);
    }, [scrollToLatest])
  );

  const scrollByPage = useCallback(
    (direction: "left" | "right") => {
      const containerWidth = scrollPosition.containerWidth || screenWidth;
      const contentWidth = scrollPosition.contentWidth;
      const maxX = Math.max(0, contentWidth - containerWidth);
      const delta = Math.max(60, Math.floor(containerWidth * 0.75));
      const nextX =
        direction === "left"
          ? Math.max(0, scrollPosition.x - delta)
          : Math.min(maxX, scrollPosition.x + delta);

      scrollViewRef.current?.scrollTo({ x: nextX, animated: true });
    },
    [scrollPosition.x, scrollPosition.containerWidth, scrollPosition.contentWidth, screenWidth],
  );

  const graphWidth = useMemo(() => getGraphWidth(checkIns.length, screenWidth), [checkIns.length, screenWidth]);
  const curvePath = useMemo(() => generateSmoothCurve(checkIns, graphWidth), [checkIns, graphWidth]);

  const handleAddCheckIn = () => {
    router.push("/(screens)/checkin/entry" as any);
  };

  const handlePointPress = (id: string) => {
    console.log('Point pressed:', id, 'Platform:', Platform.OS);
    setSelectedPoint(selectedPoint === id ? null : id);
  };

  // Loading state
  if (isLoading && checkIns.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
        </View>
      </SafeAreaView>
    );
  }

  // Error state
  if (error && checkIns.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
          <View className="flex-row items-center justify-between mb-6">
            <ScreenTitle>Check-in</ScreenTitle>
          </View>
          <View className="flex-1 items-center justify-center">
            <ResponsiveText size="body" className="text-light/50 text-center font-bricolage mb-4">
              {String(error)}
            </ResponsiveText>
            <Button onPress={() => refetch()}>Try Again</Button>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Empty state - no check-ins yet
  if (!hasCheckIns) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
          {/* Header */}
          <View className="flex-row items-center justify-between mb-6">
            <ScreenTitle>Check-in</ScreenTitle>
            <Pressable
              onPress={handleAddCheckIn}
              style={{
                width: 44,
                height: 44,
                backgroundColor: "#F4F6FF",
                borderRadius: 24,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="add" size={24} color="#1C1F33" />
            </Pressable>
          </View>

          {/* Empty State Card */}
          <View className="flex-1 justify-center">
            <Pressable onPress={handleAddCheckIn}>
              <View className="bg-night rounded-3xl p-8 items-center">
                {/* Icon */}
                <View className="w-16 h-16 bg-sky/20 rounded-full items-center justify-center mb-6">
                  <Ionicons name="heart-outline" size={32} color="#95DCFF" />
                </View>

                {/* Title */}
                <ResponsiveText
                  size="heading"
                  className="text-light font-bricolage-semibold text-center mb-4"
                >
                  Start Your Journey
                </ResponsiveText>

                {/* Description */}
                <ResponsiveText
                  size="subheading"
                  className="text-light/70 font-bricolage text-center mb-6"
                  style={{
                    lineHeight: scale({ compact: 22, regular: 25, wide: 28 }),
                  }}
                >
                  Check in daily to track how your neshama is feeling. Over time,
                  you'll see your emotional path unfold.
                </ResponsiveText>

                {/* CTA Button */}
                <Button onPress={handleAddCheckIn} className="w-full">
                  Record your first check-in
                </Button>

                {/* Reassurance */}
                <ResponsiveText
                  size="caption"
                  className="text-peach font-bricolage text-center mt-6"
                  lineHeightRatio={1.4}
                >
                  Tap anywhere to start
                </ResponsiveText>
              </View>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <View className="flex-1 px-6" style={{ paddingTop: headerTopPadding }}>
        {/* Header */}
        <View className="flex-row items-center justify-between mb-3">
          <ScreenTitle>Check-in</ScreenTitle>
          <Pressable
            onPress={handleAddCheckIn}
            disabled={hasCheckedInToday}
            style={{
              width: 44,
              height: 44,
              backgroundColor: hasCheckedInToday ? "rgba(244, 246, 255, 0.4)" : "#F4F6FF",
              borderRadius: 24,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={hasCheckedInToday ? "checkmark" : "add"}
              size={24}
              color={hasCheckedInToday ? "rgba(28, 31, 51, 0.5)" : "#1C1F33"}
            />
          </Pressable>
        </View>

        <View>
          {/* Top Card */}
          <View
            className="bg-night items-center justify-center"
            style={{
              minHeight: isCompactHeight ? 60 : 74,
              borderRadius: 30,
              paddingHorizontal: 16,
              paddingVertical: isCompactHeight ? 16 : 24,
              marginBottom: isCompactHeight ? 16 : 24,
            }}
          >
            <ResponsiveText
              size="xlarge"
              className="text-sky font-bricolage text-center"
              style={{ lineHeight: scale({ compact: 24, regular: 26, wide: 28 }) }}
            >
              {hasCheckedInToday
                ? "You've checked in today."
                : "Your emotional path over time."}
            </ResponsiveText>
          </View>

          {/* Legend */}
          <View className="flex-row justify-center items-center gap-6 mb-6">
            <View className="flex-row items-center gap-1">
              <Ionicons name="chevron-up" size={20} color="#95DCFF" />
              <ResponsiveText size="body" className="text-sky font-bricolage">Lighter</ResponsiveText>
            </View>
            <View className="flex-row items-center gap-1">
              <Ionicons name="chevron-down" size={20} color="#FFC479" />
              <ResponsiveText size="body" className="text-peach font-bricolage">Heavier</ResponsiveText>
            </View>
          </View>
        </View>

        {/* Scrollable Graph */}
        <View className="flex-1 justify-center">
          {checkIns.length === 1 ? (
            // Single point - show without curve
            <View className="items-center justify-center" style={{ height: GRAPH_HEIGHT + 60 }}>
              <View className="items-center">
                <Pressable
                  style={{
                    width: Platform.OS === 'android' ? 60 : 50,
                    height: Platform.OS === 'android' ? 60 : 50,
                    borderRadius: Platform.OS === 'android' ? 30 : 25,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: 'transparent',
                  }}
                  onPress={() => handlePointPress(checkIns[0].id)}
                  hitSlop={Platform.OS === 'android' ? {
                    top: 15,
                    bottom: 15,
                    left: 15,
                    right: 15,
                  } : {
                    top: 10,
                    bottom: 10,
                    left: 10,
                    right: 10,
                  }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: checkIns[0].value >= 3 ? "#95DCFF" : "#FFC479",
                      borderWidth: 3,
                      borderColor: "#F4F6FF",
                    }}
                  />
                </Pressable>
                {selectedPoint === checkIns[0].id && (
                  <View className="bg-night/90 rounded-xl px-4 py-2 mt-3">
                    <ResponsiveText
                      size="caption"
                      className="text-light/70 font-bricolage text-center"
                    >
                      {checkIns[0].date}
                    </ResponsiveText>
                    <ResponsiveText
                      size="small"
                      className={`font-bricolage-semibold text-center ${checkIns[0].value >= 3 ? "text-sky" : "text-peach"
                        }`}
                    >
                      {checkIns[0].label}
                    </ResponsiveText>
                  </View>
                )}
              </View>
              <ResponsiveText
                size="small"
                className="text-light/50 font-bricolage text-center mt-4"
              >
                Keep checking in to see your journey unfold
              </ResponsiveText>
            </View>
          ) : (
            // Multiple points - show graph
            <View style={{ height: GRAPH_HEIGHT + 60, marginHorizontal: -24 }}>
              <ScrollView
                ref={scrollViewRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 0 }}
                decelerationRate="normal"
                onScroll={handleScroll}
                scrollEventThrottle={16}
                onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
                onContentSizeChange={(w) => setContentWidth(w)}
              >
                <View style={{ width: graphWidth, height: GRAPH_HEIGHT + 60 }}>
                  <Svg width={graphWidth} height={GRAPH_HEIGHT + 40}>
                    <Defs>
                      {/* Vertical gradient - Sky at top (lighter), Peach at bottom (heavier) */}
                      <LinearGradient id="lineGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                        <Stop offset="0%" stopColor="#95DCFF" />
                        <Stop offset="30%" stopColor="#B8D8BE" />
                        <Stop offset="50%" stopColor="#D4C896" />
                        <Stop offset="70%" stopColor="#E8B888" />
                        <Stop offset="100%" stopColor="#FFC479" />
                      </LinearGradient>
                      {/* Light smoke-like glow */}
                      <LinearGradient id="glowGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                        <Stop offset="0%" stopColor="#95DCFF" stopOpacity="0.22" />
                        <Stop offset="50%" stopColor="#D4C896" stopOpacity="0.18" />
                        <Stop offset="100%" stopColor="#FFC479" stopOpacity="0.22" />
                      </LinearGradient>
                    </Defs>

                    <G>
                      {/* Light glow behind the line */}
                      <Path
                        d={curvePath}
                        stroke="url(#glowGradient)"
                        strokeWidth={22}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Main line - thread-like */}
                      <Path
                        d={curvePath}
                        stroke="url(#lineGradient)"
                        strokeWidth={12}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />

                      {/* Data points */}
                      {checkIns.map((item, index) => {
                        const x = GRAPH_PADDING + index * POINT_SPACING;
                        const y = valueToY(item.value);
                        const isLighter = item.value >= 3;
                        const isSelected = selectedPoint === item.id;

                        return (
                          <Circle
                            key={item.id}
                            cx={x}
                            cy={y}
                            r={isSelected ? 10 : 8}
                            fill={isLighter ? "#95DCFF" : "#FFC479"}
                            stroke="#F4F6FF"
                            strokeWidth={2}
                            onPress={() => handlePointPress(item.id)}
                          />
                        );
                      })}
                    </G>
                  </Svg>

                  {/* Invisible touchable overlays for better Android touch handling */}
                  <View className="absolute" style={{ width: graphWidth, height: GRAPH_HEIGHT + 60 }}>
                    {checkIns.map((item, index) => {
                      const x = GRAPH_PADDING + index * POINT_SPACING;
                      const y = valueToY(item.value);

                      return (
                        <Pressable
                          key={`touch-${item.id}`}
                          style={{
                            position: 'absolute',
                            left: x - POINT_TOUCH_AREA_SIZE / 2,
                            top: y - POINT_TOUCH_AREA_SIZE / 2,
                            width: POINT_TOUCH_AREA_SIZE,
                            height: POINT_TOUCH_AREA_SIZE,
                            backgroundColor: 'transparent',
                          }}
                          onPress={() => handlePointPress(item.id)}
                          hitSlop={ANDROID_POINT_HIT_SLOP}
                        />
                      );
                    })}
                  </View>

                  {/* Selected Point Labels */}
                  {selectedPoint && (
                    <View className="absolute" style={{ width: graphWidth, height: GRAPH_HEIGHT + 60 }}>
                      {checkIns.map((item, index) => {
                        if (item.id !== selectedPoint) return null;
                        const x = GRAPH_PADDING + index * POINT_SPACING;
                        const y = valueToY(item.value);
                        const isLighter = item.value >= 3;

                        return (
                          <View
                            key={item.id}
                            className="absolute items-center"
                            style={{
                              left: x - 50,
                              top: y + 20,
                              width: 100,
                            }}
                          >
                            <View className="bg-night/90 rounded-xl px-3 py-2">
                              <ResponsiveText
                                size="caption"
                                className="text-light/70 font-bricolage text-center"
                              >
                                {item.date}
                              </ResponsiveText>
                              <ResponsiveText
                                size="small"
                                className={`font-bricolage-semibold text-center ${isLighter ? "text-sky" : "text-peach"
                                  }`}
                              >
                                {item.label}
                              </ResponsiveText>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </ScrollView>

              {/* Scroll hints - Left indicator */}
              {checkIns.length > 3 && canScrollLeft && (
                <Pressable
                  className="absolute left-0 top-0 bottom-0 w-8 justify-center"
                  onPress={() => scrollByPage("left")}
                  hitSlop={10}
                >
                  <View className="bg-dark/80 rounded-r-full py-2 px-1">
                    <Ionicons name="chevron-back" size={16} color="#F4F6FF" style={{ opacity: 0.5 }} />
                  </View>
                </Pressable>
              )}

              {/* Scroll hints - Right indicator */}
              {checkIns.length > 3 && canScrollRight && (
                <Pressable
                  className="absolute right-0 top-0 bottom-0 w-8 justify-center"
                  onPress={() => scrollByPage("right")}
                  hitSlop={10}
                >
                  <View className="bg-dark/80 rounded-l-full py-2 px-1">
                    <Ionicons name="chevron-forward" size={16} color="#F4F6FF" style={{ opacity: 0.5 }} />
                  </View>
                </Pressable>
              )}
            </View>
          )}

        </View>

        {/* Bottom Card */}
        <View
          className="bg-night items-center justify-center"
          style={{
            borderRadius: 30,
            paddingHorizontal: 16,
            paddingVertical: isCompactHeight ? 16 : 24,
            marginBottom: isCompactHeight ? 20 : 40,
          }}
        >
          <ResponsiveText
            size="xlarge"
            className="text-peach font-bricolage text-center"
            style={{ lineHeight: scale({ compact: 24, regular: 26, wide: 28 }) }}
          >
            Each reflection is one{"\n"} step on your journey.
          </ResponsiveText>
        </View>
      </View>
    </SafeAreaView>
  );
}
