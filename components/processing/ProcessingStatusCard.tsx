import { View } from "react-native";
import { ResponsiveText } from "@/components/shared";

interface ProcessingStatusCardProps {
  isReady: boolean;
  isQueued: boolean;
}

export function ProcessingStatusCard({ isReady, isQueued }: ProcessingStatusCardProps) {
  return (
    <View className="bg-night rounded-3xl p-5 mb-8">
      {isReady ? (
        <ResponsiveText
          size="xlarge"
          className="text-peach font-young-serif text-center"
        >
          Your reflection is ready!
        </ResponsiveText>
      ) : isQueued ? (
        <ResponsiveText
          size="xlarge"
          className="text-peach font-young-serif text-center"
        >
          {"Your sharing has been added\nto the queue"}
        </ResponsiveText>
      ) : (
        <ResponsiveText
          size="xlarge"
          className="text-peach font-young-serif text-center"
        >
          {"What is on your\nneshama today?"}
        </ResponsiveText>
      )}
    </View>
  );
}
