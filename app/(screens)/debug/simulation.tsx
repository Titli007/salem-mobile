import { View, Text, Pressable, ScrollView, Alert, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useReflectionStore } from "@/stores/reflectionStore";
import { supabase } from "@/lib/supabase";
import { useUserStore } from "@/stores/userStore";
import { Ionicons } from "@expo/vector-icons";
import { notificationService } from "@/services/notificationService";

export default function SimulationScreen() {
    const { reflections, syncFromServer } = useReflectionStore();
    const { user } = useUserStore();
    const [isLoading, setIsLoading] = useState(false);

    const latestReflection = reflections[0];

    const shiftTime = async (hours: number) => {
        if (!latestReflection || !user?.id) return;
        setIsLoading(true);
        try {
            const currentDate = new Date(latestReflection.created_at || new Date());
            const newDate = new Date(currentDate.getTime() - hours * 60 * 60 * 1000);

            const { error } = await supabase
                .from("reflections")
                .update({ created_at: newDate.toISOString() })
                .eq("id", latestReflection.id);

            if (error) throw error;

            await syncFromServer(user.id);
            Alert.alert("Success", `Reflection shifted back by ${hours}h`);
        } catch (err) {
            console.error(err);
            Alert.alert("Error", "Failed to shift time");
        } finally {
            setIsLoading(false);
        }
    };

    const clearProgress = async () => {
        if (!latestReflection || !user?.id) return;
        setIsLoading(true);
        try {
            const { error } = await supabase
                .from("practice_progress")
                .delete()
                .eq("reflection_id", latestReflection.id)
                .eq("user_id", user.id);

            if (error) throw error;

            Alert.alert("Success", "Progress cleared for this reflection");
        } catch (err) {
            console.error(err);
            Alert.alert("Error", "Failed to clear progress");
        } finally {
            setIsLoading(false);
        }
    };

    const createMockReflection = async () => {
        if (!user?.id) return;
        setIsLoading(true);
        try {
            const { error } = await supabase.from("reflections").insert({
                user_id: user.id,
                reflection_text: "Mock Reflection for Testing",
                practice_day_0: "Day 0 Mock Practice",
                practice_day_1: "Day 1 Mock Practice",
                practice_day_2: "Day 2 Mock Practice",
                practices_theme: "Simulation",
                story_title: "Mock Story Title",
                story_content: "Mock story content"
            }).select().single();

            if (error) throw error;
            await syncFromServer(user.id);
            Alert.alert("Success", "Mock reflection created");
        } catch (err) {
            console.error(err);
            Alert.alert("Error", "Failed to create mock reflection");
        } finally {
            setIsLoading(false);
        }
    };

    const [scheduledNotifs, setScheduledNotifs] = useState<any[]>([]);

    const checkNotifs = async () => {
        const list = await notificationService.getScheduledNotifications();
        setScheduledNotifs(list);
        if (list.length === 0) {
            Alert.alert("Notifications", "No notifications scheduled");
        }
    };

    const testNotifications = async () => {
        if (!latestReflection) return;
        setIsLoading(true);
        try {
            // Simulate with very short intervals (10s increments) for quick testing
            // We pass a base time that is slightly in the past to ensure triggers are calculated from now
            const baseTime = new Date(Date.now() - 5000);

            // Note: We are using the REAL service but with isSimulation=true 
            // to compress the 3-day flow into a few seconds for testing.
            await notificationService.scheduleGroupReminderSequence(latestReflection.id, baseTime, true);
            await checkNotifs();

            Alert.alert(
                "Notifications Scheduled",
                "5 notifications have been scheduled based on the standard 24h/48h logic. Check your device settings if they don't appear (though they are days away).",
                [{ text: "OK" }]
            );
        } catch (err) {
            console.error(err);
            Alert.alert("Error", "Failed to schedule test notifications");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-dark">
            <ScrollView className="flex-1 px-6 pt-4">
                <View className="flex-row items-center gap-4 mb-8">
                    <Pressable onPress={() => router.back()}>
                        <Ionicons name="arrow-back" size={28} color="#F4F6FF" />
                    </Pressable>
                    <Text className="text-light text-2xl font-bricolage-bold">Simulation Tools</Text>
                </View>

                {isLoading ? (
                    <ActivityIndicator size="large" color="#F4F6FF" className="my-10" />
                ) : (
                    <View className="gap-6">
                        {/* Status Section */}
                        <View className="bg-night p-4 rounded-2xl">
                            <Text className="text-peach font-bricolage-bold mb-2">Current State (Latest Reflection)</Text>
                            {latestReflection ? (
                                <>
                                    <Text className="text-light font-bricolage">Theme: {latestReflection.practices_theme}</Text>
                                    <Text className="text-light/50 text-sm font-bricolage">Created: {new Date(latestReflection.created_at || '').toLocaleString()}</Text>
                                </>
                            ) : (
                                <Text className="text-light/50 font-bricolage">No reflections found</Text>
                            )}
                        </View>

                        {/* Notifications List */}
                        {scheduledNotifs.length > 0 && (
                            <View className="bg-night p-4 rounded-2xl">
                                <Text className="text-sky font-bricolage-bold mb-2">Scheduled Notifications ({scheduledNotifs.length})</Text>
                                {scheduledNotifs.map((n, i) => (
                                    <View key={i} className="mb-2 border-b border-light/10 pb-2">
                                        <Text className="text-light text-xs font-bricolage">{n.content.body}</Text>
                                        <Text className="text-light/50 text-[10px] font-bricolage">Day: {n.content.data?.day} | ID: {n.identifier}</Text>
                                    </View>
                                ))}
                                <Button onPress={() => setScheduledNotifs([])} variant="secondary" color="light">Clear List View</Button>
                            </View>
                        )}

                        {/* Time Manipulation */}
                        <View className="gap-4">
                            <Text className="text-light text-lg font-bricolage-bold">1. Simulate Time Passage</Text>
                            <Button onPress={() => shiftTime(24)} variant="secondary" color="peach">
                                Shift Back 24h (Unlock Day 1)
                            </Button>
                            <Button onPress={() => shiftTime(48)} variant="secondary" color="peach">
                                Shift Back 48h (Unlock Day 2)
                            </Button>
                        </View>

                        {/* Notification Logic */}
                        <View className="gap-4">
                            <Text className="text-light text-lg font-bricolage-bold">2. Notification Logic</Text>
                            <Button onPress={checkNotifs} variant="secondary" color="light">
                                Check Current Notifications
                            </Button>
                            <Button onPress={testNotifications} variant="secondary" color="sky">
                                Schedule Full Sequence (5x)
                            </Button>
                        </View>

                        {/* Data Manipulation */}
                        <View className="gap-4">
                            <Text className="text-light text-lg font-bricolage-bold">3. Data Management</Text>
                            <Button onPress={clearProgress} variant="secondary" color="light">
                                Clear Practices Progress
                            </Button>
                            <Button onPress={createMockReflection} variant="primary" color="sky">
                                Create New Mock Reflection
                            </Button>
                        </View>

                        {/* Navigation */}
                        <View className="mt-4 border-t border-light/10 pt-6 gap-4">
                            <Button onPress={() => router.replace("/(main)/practices")}>
                                Go to Practices List
                            </Button>
                            <Button onPress={() => router.replace("/(main)")} variant="secondary">
                                Go to Home
                            </Button>
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}
