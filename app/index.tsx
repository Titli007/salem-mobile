import { useRef, useState } from "react";
import { useAuthContext } from "@/components/providers";
import { useUserStore } from "@/stores/userStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";

export default function IndexScreen() {
  const { session, isLoading: authLoading } = useAuthContext();
  const hasCompletedOnboarding = useUserStore((s) => s.hasCompletedOnboarding);
  const hasActiveSubscription = useSubscriptionStore((s) =>
    !!s.customerInfo?.entitlements.active?.pro || Object.keys(s.customerInfo?.entitlements.active ?? {}).length > 0
  );
  const redirectedRef = useRef(false);
  const previousSessionRef = useRef(session);
  const [justSignedUp, setJustSignedUp] = useState(false);

  // Don't show anything - let AppStateProvider handle the bootsplash hiding
  // This prevents double splash screen
  return null;
}
