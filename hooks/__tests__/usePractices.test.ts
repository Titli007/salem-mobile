import { renderHook, waitFor } from "@testing-library/react-native";
import { usePractices } from "../usePractices";
import { useUserStore } from "@/stores/userStore";
import { useReflectionStore } from "@/stores/reflectionStore";
import { reflectionService } from "@/services/reflectionService";

// Mock Stores
jest.mock("@/stores/userStore");
jest.mock("@/stores/reflectionStore");
jest.mock("@/services/reflectionService");

describe("usePractices Hook logic", () => {
    const mockUserId = "user-123";
    const mockReflection = {
        id: "refl-123",
        user_id: mockUserId,
        created_at: "2026-02-13T10:00:00Z", // Day 0
        practice_day_0: "Day 0 Instruction",
        practice_day_1: "Day 1 Instruction",
        practice_day_2: "Day 2 Instruction",
        practices_theme: "Empathy",
    };

    beforeEach(() => {
        jest.clearAllMocks();
        jest.useRealTimers();

        (useUserStore as unknown as jest.Mock).mockReturnValue({
            user: { id: mockUserId },
        });

        (useReflectionStore as unknown as jest.Mock).mockReturnValue({
            reflections: [mockReflection],
            currentReflection: mockReflection,
            isSyncing: false,
            syncError: null,
            syncFromServer: jest.fn(),
            isStale: jest.fn().mockReturnValue(false),
        });

        (reflectionService.getPracticeProgress as jest.Mock).mockResolvedValue([]);
    });

    it("should mark Day 0 as today and Day 1/2 as future when current time is Day 0", async () => {
        // Current time: 2026-02-13 11:00 (1 hour after creation)
        jest.useFakeTimers().setSystemTime(new Date("2026-02-13T11:00:00Z"));

        const { result } = renderHook(() => usePractices());

        await waitFor(() => expect(result.current.practices.length).toBe(1));

        const p0 = result.current.practices.find(p => p.dayNumber === 0);
        const p1 = result.current.practices.find(p => p.dayNumber === 1);
        const p2 = result.current.practices.find(p => p.dayNumber === 2);

        expect(p0?.isToday).toBe(true);
        expect(p0?.isFuture).toBe(false);

        expect(p1?.isToday).toBe(false);
        expect(p1?.isFuture).toBe(true);

        expect(p2?.isToday).toBe(false);
        expect(p2?.isFuture).toBe(true);
    });

    it("should unlock Day 1 when current time is > 24h after creation", async () => {
        // Current time: 2026-02-14 11:00 (25 hours after creation)
        jest.useFakeTimers().setSystemTime(new Date("2026-02-14T11:00:00Z"));

        const { result } = renderHook(() => usePractices());

        await waitFor(() => expect(result.current.practices.length).toBe(2));

        const p1 = result.current.practices.find(p => p.dayNumber === 1);
        expect(p1?.isToday).toBe(true);
        expect(p1?.isFuture).toBe(false);
    });

    it("should unlock Day 2 when current time is > 48h after creation", async () => {
        // Current time: 2026-02-15 11:00 (49 hours after creation)
        jest.useFakeTimers().setSystemTime(new Date("2026-02-15T11:00:00Z"));

        const { result } = renderHook(() => usePractices());

        await waitFor(() => expect(result.current.practices.length).toBe(3));

        const p2 = result.current.practices.find(p => p.dayNumber === 2);
        expect(p2?.isToday).toBe(true);
        expect(p2?.isFuture).toBe(false);
    });

    it("should mark all as past if cycle ended long ago", async () => {
        // Current time: 2026-02-20
        jest.useFakeTimers().setSystemTime(new Date("2026-02-20T11:00:00Z"));

        const { result } = renderHook(() => usePractices());

        await waitFor(() => expect(result.current.practices.length).toBe(3));

        result.current.practices.forEach(p => {
            expect(p.isPast).toBe(true);
            expect(p.isFuture).toBe(false);
        });
    });

    it("should incorporate completion data into practice items", async () => {
        const mockProgress = [
            { reflection_id: mockReflection.id, practice_index: 0, completion_count: 1, completed_at: "some-date" }
        ];
        (reflectionService.getPracticeProgress as jest.Mock).mockResolvedValue(mockProgress);

        const { result } = renderHook(() => usePractices());

        await waitFor(() => {
            const p0 = result.current.practices.find(p => p.dayNumber === 0);
            expect(p0?.completionCount).toBe(1);
        });
    });
});
