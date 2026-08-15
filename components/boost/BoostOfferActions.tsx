import { View, Pressable } from "react-native";
import { ResponsiveText } from "@/components/shared";

interface BoostOfferActionsProps {
  onActivate: () => void;
  onDismiss: () => void;
  isLoading?: boolean;
}

export function BoostOfferActions({ onActivate, onDismiss, isLoading }: BoostOfferActionsProps) {
  return (
    <View className="gap-3">
      <Pressable
        onPress={onActivate}
        disabled={isLoading}
        className="rounded-full overflow-hidden"
        style={{ opacity: isLoading ? 0.7 : 1, backgroundColor: "#FFC479", paddingVertical: 12 }}
      >
        <ResponsiveText
          size="body"
          className="text-dark text-center font-bricolage font-semibold"
        >
          {isLoading ? "Activating..." : "Begin 7 Days of Light"}
        </ResponsiveText>
      </Pressable>

      <Pressable
        onPress={onDismiss}
        className="py-3 px-6 rounded-full border"
        style={{ borderColor: "rgba(201, 168, 76, 0.6)" }}
      >
        <ResponsiveText
          size="body"
          className="text-peach text-center font-bricolage font-medium"
        >
          Notify me in 3 days
        </ResponsiveText>
      </Pressable>

      <ResponsiveText
        size="caption"
        className="text-light/40 font-bricolage text-center"
      >
        Available once a month.
      </ResponsiveText>
    </View>
  );
}
