import { View } from "react-native";
import { ResponsiveText } from "@/components/shared";

interface ProcessingStatusTextProps {
  isReady: boolean;
  isLoading: boolean;
}

export function ProcessingStatusText({ isReady, isLoading }: ProcessingStatusTextProps) {
  if (isReady) {
    return (
      <View className="">
        <ResponsiveText
          size="xlarge"
          className="text-light font-bricolage text-center mb-2"
        >
          Your reflection is ready to view
        </ResponsiveText>
        <ResponsiveText
          size="body"
          className="text-light/70 font-bricolage text-center"
        >
          Tap below to explore your personalized practices
        </ResponsiveText>
      </View>
    );
  }

  return (
    <View className="">
      <ResponsiveText
        size="body"
        className="text-light/50 font-bricolage text-center my-2"
      >
        {isLoading ? "Confirming status..." : "Your reflection is being prepared."}
      </ResponsiveText>
      <ResponsiveText
        size="xlarge"
        className="text-light font-bricolage text-center"
      >
        Listening to your neshama...
      </ResponsiveText>
    </View>
  );
}
