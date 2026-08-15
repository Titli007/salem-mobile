import { Modal, View, Image, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaFrame } from "react-native-safe-area-context";

interface ImagePreviewModalProps {
  visible: boolean;
  imageUri: string | null;
  onClose: () => void;
}

export function ImagePreviewModal({
  visible,
  imageUri,
  onClose,
}: ImagePreviewModalProps) {
  // useSafeAreaFrame (not useWindowDimensions) so ScreenSizer's emulated frame
  // is respected in dev. Note: inside a RN Modal the frame reflects the real
  // window, since the Modal renders outside the root SafeAreaProvider tree.
  const { width: screenWidth, height: screenHeight } = useSafeAreaFrame();

  if (!imageUri) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <SafeAreaView className="flex-1 bg-dark/95">
        <Pressable className="flex-1" onPress={onClose}>
          {/* Close Button */}
          <Pressable
            onPress={onClose}
            className="absolute top-4 right-4 z-10 bg-night/80 rounded-full p-3"
          >
            <Ionicons name="close" size={28} color="#F4F6FF" />
          </Pressable>

          {/* Image Container */}
          <View className="flex-1 items-center justify-center p-4">
            <Image
              source={{ uri: imageUri }}
              style={{
                width: screenWidth - 32,
                height: screenHeight * 0.7,
              }}
              resizeMode="contain"
            />
          </View>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}
