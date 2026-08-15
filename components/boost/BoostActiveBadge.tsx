import { View } from "react-native";
import { boostService } from "@/services/boostService";
import { ResponsiveText } from "@/components/shared";

interface BoostActiveBadgeProps {
  boostStartedAt: string;
}

export function BoostActiveBadge({ boostStartedAt }: BoostActiveBadgeProps) {
  const dayNumber = boostService.calculateBoostDay(boostStartedAt);

  return (
    <View
      className="rounded-full px-3 py-1 mb-2 self-center"
      style={{
        backgroundColor: 'rgba(201, 168, 76, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(201, 168, 76, 0.3)',
      }}
    >
      <ResponsiveText
        size="caption"
        className="font-bricolage"
        style={{ color: '#c9a84c' }}
      >
        7 Days of Light · Day {dayNumber}
      </ResponsiveText>
    </View>
  );
}
