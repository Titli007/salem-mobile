import { Stack } from "expo-router";

export default function PathScreensLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_bottom",
      }}
    >
      <Stack.Screen name="intake" options={{ presentation: "modal" }} />
      <Stack.Screen name="confirm" options={{ gestureEnabled: false }} />
      <Stack.Screen name="trial-limit" options={{ presentation: "modal" }} />
    </Stack>
  );
}
