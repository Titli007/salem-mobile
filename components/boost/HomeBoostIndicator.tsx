import { View, Pressable, Alert } from "react-native";
import { boostService } from "@/services/boostService";
import { useState } from "react";
import { appsFlyerService } from "@/services/appsflyerService";
import { ResponsiveText } from "@/components/shared";

interface HomeBoostIndicatorProps {
  boostStartedAt: string;
  daysRemaining: number;
  userId: string;
  onBoostEnded: () => void;
}

export function HomeBoostIndicator({
  boostStartedAt,
  daysRemaining,
  userId,
  onBoostEnded,
}: HomeBoostIndicatorProps) {
  const [isEnding, setIsEnding] = useState(false);
  const dayNumber = boostService.calculateBoostDay(boostStartedAt);

  const handleEndBoost = () => {
    Alert.alert(
      "End 7 Days of Light?",
      "Your reflections will return to the usual 3-day rhythm. You can activate this again in 30 days.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "End Early",
          style: "destructive",
          onPress: async () => {
            setIsEnding(true);
            try {
              // Calculate days used
              const daysUsed = boostService.calculateBoostDay(boostStartedAt);
              
              // End the boost
              const result = await boostService.endBoost(userId);
              if (result.success) {
                // Track early termination
                await appsFlyerService.trackBoostEndedEarly(userId, daysUsed);
                // Notify parent to refresh state
                onBoostEnded();
                Alert.alert(
                  "Boost Ended",
                  "Your reflections will return to the usual 3-day rhythm."
                );
              } else {
                Alert.alert("Error", result.error || "Could not end boost. Please try again.");
              }
            } catch (error) {
              console.error('[HomeBoostIndicator] Error ending boost:', error);
              Alert.alert("Error", "Could not end boost. Please try again.");
            } finally {
              setIsEnding(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View
      className="rounded-2xl p-4 mb-1"
      style={{
        backgroundColor: '#252941',
        borderWidth: 1,
        borderColor: '#95DCFF',
      }}
    >
      {/* Header */}
      <View className="flex-row items-center justify-between mb-2">
        <ResponsiveText
          size="small"
          className="font-bricolage tracking-[0.2em]"
          style={{ color: '#95DCFF' }}
        >
          7 DAYS OF LIGHT
        </ResponsiveText>
        <View
          className="rounded-full px-2 py-0.5"
          style={{
            backgroundColor: '#95DCFF',
          }}
        >
          <ResponsiveText
            size="caption"
            className="font-bricolage font-semibold"
            style={{ color: '#1c142a' }}
          >
            Day {dayNumber} of 7
          </ResponsiveText>
        </View>
      </View>

      {/* <Text className="text-light text-sm font-bricolage mb-3">
        7 Days of Light active · {daysRemaining} day{daysRemaining === 1 ? '' : 's'} remaining
      </Text> */}

      {/* End early link */}
      <Pressable onPress={handleEndBoost} disabled={isEnding}>
        <ResponsiveText
          size="caption"
          className="font-bricolage"
          style={{ color: '#FFC479', opacity: isEnding ? 0.5 : 1 }}
        >
          {isEnding ? 'Ending...' : 'End early'}
        </ResponsiveText>
      </Pressable>
    </View>
  );
}
