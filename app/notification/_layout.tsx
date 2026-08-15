import { Stack } from "expo-router";

export default function SharingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // presentation: "modal",
        // animation: "slide_from_bottom",
      }}
    >
      <Stack.Screen name="notification.click" />
    </Stack>
  );
}
