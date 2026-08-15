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
      <Stack.Screen name="index" />
      <Stack.Screen name="recording" />
      <Stack.Screen name="text" />
      <Stack.Screen name="processing" />
    </Stack>
  );
}
