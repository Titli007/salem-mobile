import { memo, useCallback } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ResponsiveText } from "@/components/shared";
import type { PathPractice } from "@/types/path";

interface PathPracticeRowProps {
  practice: PathPractice;
  /**
   * Day + index of this row, used together with `onSelect` so the parent can
   * pass a single stable handler instead of a fresh arrow per row (which would
   * defeat this component's React.memo).
   */
  day?: number;
  index?: number;
  onSelect?: (day: number, index: number) => void;
}

/**
 * One practice row inside an expanded Path-bundle day group. Three states:
 *   - completed: peach dot, strikethrough text, no chevron
 *   - ready:     sky dot, white text, chevron on right
 *   - locked:    gray dot at 40% opacity, italic gray text, no chevron
 *
 * Mirrors the `practice-row` markup in
 * `screens.jsx#ScreenPracticesExpanded`.
 */
function PathPracticeRowComponent({
  practice,
  day,
  index,
  onSelect,
}: PathPracticeRowProps) {
  const { name, status, subtitle, lockedLabel } = practice;

  const dotColor =
    status === "completed"
      ? "#FFC479"
      : status === "ready"
        ? "#95DCFF"
        : "rgba(158, 158, 158, 0.4)";

  const titleColor = status === "locked" ? "#9E9E9E" : "#F4F6FF";

  const isLocked = status === "locked";
  // Stable per-row press handler: binds day+index to the single `onSelect`
  // the parent supplies, so the row receives a memo-friendly callback rather
  // than a fresh inline arrow each render.
  const handlePress = useCallback(() => {
    if (day !== undefined && index !== undefined) {
      onSelect?.(day, index);
    }
  }, [day, index, onSelect]);
  const interactive = !isLocked && Boolean(onSelect);

  const Container: React.ComponentType<any> = interactive ? Pressable : View;

  const displayedTitle = isLocked && lockedLabel ? lockedLabel : name;

  return (
    <Container
      onPress={interactive ? handlePress : undefined}
      accessibilityRole={interactive ? "button" : undefined}
      accessibilityState={{ disabled: !interactive }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 8,
        gap: 12,
        opacity: status === "locked" ? 0.85 : 1,
      }}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: dotColor,
        }}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <ResponsiveText
          size="body"
          className="font-bricolage-semibold"
          style={{
            color: titleColor,
            fontStyle: isLocked ? "italic" : "normal",
            textDecorationLine: status === "completed" ? "line-through" : "none",
          }}
          numberOfLines={1}
        >
          {displayedTitle}
        </ResponsiveText>
        {subtitle && status !== "locked" ? (
          <ResponsiveText
            size="caption"
            className="font-bricolage"
            style={{
              color: "#9E9E9E",
              marginTop: 2,
            }}
            numberOfLines={1}
          >
            {subtitle}
          </ResponsiveText>
        ) : null}
      </View>
      {interactive ? (
        <Ionicons name="chevron-forward" size={16} color="#F4F6FF" />
      ) : status === "completed" ? (
        <ResponsiveText
          size="tabLabel"
          className="font-bricolage"
          style={{
            color: "#9E9E9E",
          }}
        >
          done
        </ResponsiveText>
      ) : null}
    </Container>
  );
}

export const PathPracticeRow = memo(PathPracticeRowComponent);
