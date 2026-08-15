import { View, Pressable } from "react-native";
import { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "./ResponsiveText";

export type RightActionType = "close" | "share" | "none";

interface ScreenHeaderProps {
  title?: string;
  titleContent?: ReactNode;
  onBackPress: () => void;
  showBack?: boolean;
  rightAction?: RightActionType;
  onRightActionPress?: () => void;
  rightContent?: ReactNode;
  centerTitle?: boolean;
}

export function ScreenHeader({
  title,
  titleContent,
  onBackPress,
  showBack = true,
  rightAction = "none",
  onRightActionPress,
  rightContent,
  centerTitle = false,
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const { isCompactHeight } = useResponsiveLayout();
  const iconButtonClassName = "w-11 h-11 items-center justify-center";
  const iconButtonStyle = {
    backgroundColor: "#F4F6FF",
    borderRadius: 999,
  } as const;
  const iconColor = "#1C1F33";
  const headerTopPadding = Math.max(insets.top > 0 ? 6 : 4, isCompactHeight ? 4 : 6);

  const renderRightAction = () => {
    if (rightContent) {
      return rightContent;
    }

    if (rightAction === "none") {
      return <View className="w-11 h-11" />;
    }

    if (!onRightActionPress) {
      return <View className="w-11 h-11" />;
    }

    const iconName = rightAction === "close" ? "close" : "arrow-redo";

    return <View />

    // return (
    //   <Pressable
    //     // onPress={onRightActionPress}
    //     className={iconButtonClassName}
    //     style={iconButtonStyle}
    //     hitSlop={10}
    //   >
    //     {/* <Ionicons name={iconName} size={24} color={iconColor} /> */}
    //   </Pressable>
    // );
  };

  return (
    <View
      className="flex-row items-center justify-between mb-6"
      style={{ paddingTop: headerTopPadding }}
    >
      {showBack ? (
        <Pressable
          onPress={onBackPress}
          className={iconButtonClassName}
          style={iconButtonStyle}
          hitSlop={10}
        >
          <Ionicons name="chevron-back" size={24} color={iconColor} />
        </Pressable>
      ) : (
        <View className="w-11 h-11" />
      )}

      {titleContent ? (
        titleContent
      ) : title && centerTitle ? (
        <View className="flex-1 items-center" style={{ marginRight: 52 }}>
          <ResponsiveText
            size="heading"
            className="text-light font-bricolage-bold"
            numberOfLines={1}
            style={{
              paddingTop: 2,
              paddingBottom: 2,
            }}
          >
            {title}
          </ResponsiveText>
        </View>
      ) : title && !centerTitle ? (
        <ResponsiveText
          size="heading"
          className="text-light font-bricolage-bold flex-1"
          numberOfLines={1}
          style={{
            marginHorizontal: 12,
            paddingTop: 2,
            paddingBottom: 2,
          }}
        >
          {title}
        </ResponsiveText>
      ) : (
        <View className="flex-1" />
      )}

      {renderRightAction()}
    </View>
  );
}
