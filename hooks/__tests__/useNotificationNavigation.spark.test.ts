import { renderHook, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useNotificationNavigation } from "../useNotificationNavigation";

const mockSetFinalDestination = jest.fn();

jest.mock("expo-router", () => ({
    useRouter: jest.fn(),
}));

jest.mock("expo-notifications", () => ({
    addNotificationResponseReceivedListener: jest.fn(),
    addNotificationReceivedListener: jest.fn(),
    getLastNotificationResponseAsync: jest.fn(),
}));

jest.mock("@/stores/userStore", () => ({
    useUserStore: jest.fn((selector?: (state: any) => unknown) => {
        const state = {
            user: { id: "recipient-123" },
            setFinalDestination: mockSetFinalDestination,
        };

        return selector ? selector(state) : state;
    }),
}));

jest.mock("@/lib/queryClient", () => ({
    queryClient: {
        invalidateQueries: jest.fn(),
    },
}));

describe("useNotificationNavigation spark fallback", () => {
    const replace = jest.fn();
    const push = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();

        (useRouter as jest.Mock).mockReturnValue({ replace, push });
        (Notifications.addNotificationResponseReceivedListener as jest.Mock).mockReturnValue({
            remove: jest.fn(),
        });
        (Notifications.addNotificationReceivedListener as jest.Mock).mockReturnValue({
            remove: jest.fn(),
        });
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
    });

    it("opens spark view instead of replacing authenticated users to home", async () => {
        (Notifications.getLastNotificationResponseAsync as jest.Mock).mockResolvedValue({
            notification: {
                request: {
                    content: {
                        data: {
                            market_referrer:
                                "deep_link_sub1=spark-123&deep_link_sub2=May%20you%20feel%20held&deep_link_sub3=sharer-456",
                        },
                    },
                },
            },
        });

        renderHook(() => useNotificationNavigation("AUTHENTICATED", true));

        await waitFor(() => {
            expect(replace).toHaveBeenCalledWith({
                pathname: "/(screens)/spark/view",
                params: {
                    sparkId: "spark-123",
                    sparkText: "May you feel held",
                    sharerId: "sharer-456",
                },
            });
        });

        expect(replace).not.toHaveBeenCalledWith("/(main)");
        expect(mockSetFinalDestination).toHaveBeenCalledWith("/(screens)/spark/view");
    });

    it("opens Android OneLink referrer spark view even while unauthenticated", async () => {
        (Notifications.getLastNotificationResponseAsync as jest.Mock).mockResolvedValue({
            notification: {
                request: {
                    content: {
                        data: {
                            "android.intent.extra.REFERRER":
                                "https://shalem.onelink.me/mETd?af_dp=shalem%3A%2F%2F&spark_text=Some+words+only+work+the+second+time+you+hear+them.&spark_id=cbc8431a-e7cd-4e8c-b856-6e92cbf426b0&sharer_id=d6f2afde-d9ab-4bb5-a98d-c0d17f52d4f8&deep_link_sub1=cbc8431a-e7cd-4e8c-b856-6e92cbf426b0&deep_link_sub2=Some+words+only+work+the+second+time+you+hear+them.&deep_link_sub3=d6f2afde-d9ab-4bb5-a98d-c0d17f52d4f8&deep_link_value=spark_view",
                            market_referrer:
                                "af_tranid=hNE-lUUQpUDDOyTwjOtLOQ&deep_link_sub1=cbc8431a-e7cd-4e8c-b856-6e92cbf426b0&deep_link_sub2=Some words only work the second time you hear them.&deep_link_sub3=d6f2afde-d9ab-4bb5-a98d-c0d17f52d4f8&deep_link_value=spark_view",
                        },
                    },
                },
            },
        });

        renderHook(() => useNotificationNavigation("UNAUTHENTICATED", true));

        await waitFor(() => {
            expect(replace).toHaveBeenCalledWith({
                pathname: "/(screens)/spark/view",
                params: {
                    sparkId: "cbc8431a-e7cd-4e8c-b856-6e92cbf426b0",
                    sparkText: "Some words only work the second time you hear them.",
                    sharerId: "d6f2afde-d9ab-4bb5-a98d-c0d17f52d4f8",
                },
            });
        });

        expect(replace).not.toHaveBeenCalledWith("/(onboarding)/journey");
        expect(replace).not.toHaveBeenCalledWith("/(main)");
        expect(mockSetFinalDestination).toHaveBeenCalledWith("/(screens)/spark/view");
    });
});
