// constants/journey.ts
import type { Practice } from "@/services/practicesService";

export type JourneyConfig = {
    journeyLength: number;
    practiceIntervalMs: number;
    autoCompleteAfterMs: number;
};

export type DerivedPractice = Practice & {
    isUnlocked: boolean;
    unlockTime: number;
};

export type DerivedJourney = {
    id: string;
    title: string;
    date: Date;
    practices: DerivedPractice[];
    status: "ongoing" | "completed";
    diffMs: number;
    isWithinCycle: boolean;
    allCompleted: boolean;
};

export function deriveJourneys(
    practices: Practice[],
    config: JourneyConfig,
    now: number = Date.now(),
): DerivedJourney[] {
    const groups: Record<
        string,
        {
            id: string;
            title: string;
            date: Date;
            practices: Practice[];
        }
    > = {};

    for (const p of practices) {
        if (!groups[p.reflectionId]) {
            groups[p.reflectionId] = {
                id: p.reflectionId,
                title: p.theme || "Reflection Journey",
                date: new Date(p.reflectionDate),
                practices: [],
            };
        }

        groups[p.reflectionId].practices.push(p);
    }

    return Object.values(groups)
        .map((group) => {
            const sortedPractices = [...group.practices].sort(
                (a, b) => a.dayNumber - b.dayNumber,
            );

            // Unlock logic based on index (safer than trusting DB numbering)
            const derivedPractices: DerivedPractice[] =
                sortedPractices.map((practice, index) => {
                    const unlockTime =
                        group.date.getTime() +
                        index * config.practiceIntervalMs;

                    return {
                        ...practice,
                        unlockTime,
                        isUnlocked: now >= unlockTime,
                    };
                });

            const allManuallyCompleted =
                derivedPractices.length === config.journeyLength &&
                derivedPractices.every((p) => p.completionCount > 0);

            const diffMs = now - group.date.getTime();
            const hasAutoCompleted =
                diffMs >= config.autoCompleteAfterMs;

            const allCompleted =
                allManuallyCompleted || hasAutoCompleted;

            const isWithinCycle =
                diffMs < config.autoCompleteAfterMs;

            const status: DerivedJourney["status"] =
                isWithinCycle && !allCompleted
                    ? "ongoing"
                    : "completed";

            return {
                id: group.id,
                title: group.title,
                date: group.date,
                practices: derivedPractices,
                status,
                diffMs,
                isWithinCycle,
                allCompleted,
            };
        })
        .sort((a, b) => b.date.getTime() - a.date.getTime());
}