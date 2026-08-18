import { View, Text, Pressable, ScrollView, Alert, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui";

const ROUTES: { label: string; path: string }[] = [
  { label: "Home", path: "/(main)" },
  { label: "Check-in", path: "/(main)/checkin" },
  { label: "Check-in Entry", path: "/(screens)/checkin/entry" },
  { label: "Practices", path: "/(main)/practices" },
  { label: "Reflection", path: "/(main)/reflection" },
  { label: "Journal", path: "/(main)/journal" },
  { label: "Paywall Welcome", path: "/(paywall)/welcome" },
  { label: "Paywall Pricing", path: "/(paywall)/pricing" },
  { label: "Paywall Renew (Path Source)", path: "/(paywall)/renew?source=path" },
  { label: "Paywall Renew (Regular)", path: "/(paywall)/renew" },
  { label: "Paywall (index)", path: "/(paywall)" },
  { label: "Profile", path: "/(main)/profile" },
  { label: "Simulation Tools", path: "/(screens)/debug/simulation" },
];

function normalizePath(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith("/")) return `/${trimmed}`;
  return trimmed;
}

export default function DevNavigatorScreen() {
  const [query, setQuery] = useState("");
  const [customPath, setCustomPath] = useState("");

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ROUTES;
    return ROUTES.filter((r) => {
      return (
        r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)
      );
    });
  }, [query]);

  const safePush = (path: string) => {
    const next = normalizePath(path);
    if (!next) return;

    try {
      router.push(next as any);
    } catch (e: any) {
      Alert.alert(
        "Navigation failed",
        typeof e?.message === "string" ? e.message : "Unknown error",
      );
    }
  };

  const safeReplace = (path: string) => {
    const next = normalizePath(path);
    if (!next) return;

    try {
      router.replace(next as any);
    } catch (e: any) {
      Alert.alert(
        "Navigation failed",
        typeof e?.message === "string" ? e.message : "Unknown error",
      );
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <ScrollView className="flex-1 px-6 pt-4" keyboardShouldPersistTaps="handled">
        <View className="flex-row items-center gap-4 mb-6">
          <Pressable onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={28} color="#F4F6FF" />
          </Pressable>
          <Text className="text-light text-2xl font-bricolage-bold">
            Dev Navigator
          </Text>
        </View>

        <View className="bg-night p-4 rounded-2xl mb-6" style={{ gap: 12 }}>
          <Text className="text-light font-bricolage-semibold">Jump to route</Text>
          <TextInput
            value={customPath}
            onChangeText={setCustomPath}
            placeholder="/(main)/reflection"
            placeholderTextColor="rgba(244, 246, 255, 0.45)"
            autoCapitalize="none"
            autoCorrect={false}
            className="text-light font-bricolage"
            style={{
              borderWidth: 1,
              borderColor: "rgba(244, 246, 255, 0.12)",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
          />

          <View className="flex-row" style={{ gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button onPress={() => safePush(customPath)}>
                Push
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button onPress={() => safeReplace(customPath)} variant="secondary">
                Replace
              </Button>
            </View>
          </View>
        </View>

        <View className="bg-night p-4 rounded-2xl mb-8" style={{ gap: 12 }}>
          <Text className="text-light font-bricolage-semibold">Known routes</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            placeholderTextColor="rgba(244, 246, 255, 0.45)"
            autoCapitalize="none"
            autoCorrect={false}
            className="text-light font-bricolage"
            style={{
              borderWidth: 1,
              borderColor: "rgba(244, 246, 255, 0.12)",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
          />

          <View style={{ gap: 10 }}>
            {filteredRoutes.map((r) => (
              <Pressable
                key={r.path}
                onPress={() => safePush(r.path)}
                className="flex-row items-center"
                style={{
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: "rgba(244, 246, 255, 0.08)",
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text className="text-light font-bricolage-semibold">
                    {r.label}
                  </Text>
                  <Text className="text-light/60 font-bricolage text-xs">
                    {r.path}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#F4F6FF" />
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
