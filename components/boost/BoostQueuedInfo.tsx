import { View } from "react-native";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface BoostQueuedInfoProps {
  queuedCount: number;
  remainingText: string;
  badge?: string;
  isBoostActive?: boolean;
  boostDay?: number | null;
  daysRemaining?: number | null;
  isTrialUser?: boolean;
  canActivate: boolean;
}

export function BoostQueuedInfo({
  queuedCount,
  remainingText,
  badge,
  isBoostActive,
  boostDay,
  daysRemaining,
  isTrialUser,
  canActivate
}: BoostQueuedInfoProps) {
  const { scale } = useResponsiveLayout();
  const xsFont = scale({ compact: 11, regular: 12, wide: 13 });

  console.log("canActivate", !canActivate, isTrialUser);


  if (isBoostActive) {
    return (
      <View
        className="rounded-3xl px-5 py-4"
        style={{
          backgroundColor: "#252941",
          marginTop: scale({ compact: 48, regular: 80, wide: 80 }),
        }}
      >
        <View
          className="self-center px-3 py-1 rounded-full mb-3"
          style={{ backgroundColor: "rgba(201, 168, 76, 0.18)" }}
        >
          <ResponsiveText
            size="caption"
            className="text-[#c9a84c] font-bricolage font-semibold tracking-[0.25em]"
          >
            7 DAYS OF LIGHT · DAY {boostDay ?? "-"}
          </ResponsiveText>
        </View>

        <ResponsiveText size="body" className="text-light font-bricolage text-center leading-6 mb-1">
          You have {queuedCount} sharing{queuedCount === 1 ? "" : "s"} waiting.
        </ResponsiveText>
        <ResponsiveText size="body" className="text-light/70 font-bricolage text-center">
          Your reflection arrives within 24 hours.
        </ResponsiveText>
      </View>
    );
  }

  if (isTrialUser || !canActivate) {
    return (
      <View
        className="rounded-3xl px-5 py-4"
        style={{
          backgroundColor: "#252941",
          marginTop: scale({ compact: 48, regular: 80, wide: 80 }),
        }}
      >
        <ResponsiveText size="body" className="text-light font-bricolage text-center leading-6 mb-1">
          You have {queuedCount} sharing{queuedCount === 1 ? "" : "s"} waiting.
        </ResponsiveText>
        <ResponsiveText size="body" className="text-light/70 font-bricolage text-center">
          Your reflection arrives within 24 hours.
        </ResponsiveText>
      </View>
    );
  }

  return null;

}
