import { Modal, View } from "react-native";
import { Button } from "./Button";
import { ResponsiveText } from "@/components/shared";

export interface CustomAlertProps {
  visible: boolean;
  title: string;
  message?: string;
  primaryButton?: {
    text: string;
    onPress: () => void;
    loading?: boolean;
    style?: "default" | "destructive"; // Maps to sky vs peach
  };
  secondaryButton?: {
    text: string;
    onPress: () => void;
  };
  onRequestClose?: () => void;
}

export function CustomAlert({
  visible,
  title,
  message,
  primaryButton,
  secondaryButton,
  onRequestClose,
}: CustomAlertProps) {
  if (!visible) return null;

  return (
    <Modal
      transparent
      animationType="fade"
      visible={visible}
      onRequestClose={onRequestClose}
      statusBarTranslucent
    >
      <View className="flex-1 bg-dark/80 items-center justify-center px-6">
        <View className="bg-night w-full max-w-[340px] rounded-[22px] p-8 items-center border border-yellow-300/20">
          {/* Title - Peach, Young Serif */}
          <ResponsiveText
            size="heading"
            lineHeightRatio={1.5}
            className="text-peach font-young-serif text-center mb-4"
          >
            {title}
          </ResponsiveText>

          {/* Message - Light, Bricolage */}
          {message && (
            <ResponsiveText
              size="small"
              lineHeightRatio={1.6}
              className="text-light/90 font-bricolage text-center mb-8"
            >
              {message}
            </ResponsiveText>
          )}

          {/* Buttons */}
          <View className="w-full gap-3">
            {primaryButton && (
              <Button
                variant="primary"
                color={primaryButton.style === "destructive" ? "peach" : "sky"}
                onPress={primaryButton.onPress}
                loading={primaryButton.loading}
                className="w-full py-3.5"
              >
                {primaryButton.text}
              </Button>
            )}

            {secondaryButton && (
              <Button
                variant="tertiary"
                color="sky"
                onPress={secondaryButton.onPress}
                className="w-full py-3.5"
              >
                {secondaryButton.text}
              </Button>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
