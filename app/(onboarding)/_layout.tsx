import { Stack } from "expo-router";
import { Platform } from "react-native";

export default function OnboardingLayout() {
  return (
    <Stack 
      screenOptions={{ 
        headerShown: false, 
        animation: "slide_from_right",
        // Prevent duplicate screens on Android by using replace instead of push when possible
        gestureEnabled: Platform.OS === 'ios' // Only enable gesture on iOS to prevent back navigation issues
      }}
    >

      <Stack.Screen name="name" />
      <Stack.Screen name="identity" />
      <Stack.Screen name="needs" />
      <Stack.Screen name="wisdom" />
      <Stack.Screen name="challenges" />
      <Stack.Screen name="path-goal" />
      <Stack.Screen name="inspiration" />
      <Stack.Screen name="voice" />
      <Stack.Screen name="sharing" />
      <Stack.Screen name="notifications" />
    </Stack>
  );
}
