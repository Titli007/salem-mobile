import React from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import * as Sentry from "@sentry/react-native";
import { router } from "expo-router";
import { useUserStore } from "@/stores/userStore";
import { clientLogService } from "@/services";
import { GlowingAnimation } from "./ui";

// App-wide error boundary.
//
// This deliberately does NOT rely on nativewind classes, custom fonts, or any
// provider context: those are exactly the things that may have crashed. It
// renders with plain inline styles + the Shalem palette so the fallback is
// guaranteed to paint even when the rest of the tree is broken.
//
// Previously the only boundary was `export { ErrorBoundary } from "expo-router"`
// at the root layout, which does NOT catch errors thrown by the providers it
// renders or by render-time exceptions in screens — those collapsed the React
// tree to the bare #1C1F33 background ("stuck black screen, must restart").

const COLORS = {
  background: "#1C1F33",
  card: "#252941",
  sky: "#95DCFF",
  peach: "#FFC479",
  light: "#F4F6FF",
  muted: "#9AA0BD",
  dark: "#18201B",
  black: "#000000",
};

type Props = {
  children: React.ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class RootErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Never report in dev/local: the on-screen fallback still renders, but
    // manual/dev crashes must not reach Sentry, client_logs, or the health
    // monitor email. Production reporting only.
    if (__DEV__) return;

    const isAuthenticated = !!useUserStore.getState().isAuthenticated;
    const userId = useUserStore.getState().user?.id ?? null;
    const componentStack = errorInfo?.componentStack ?? null;

    // Verbose Sentry capture: attach the React component stack so we can see
    // exactly which screen/component threw.
    Sentry.withScope((scope) => {
      scope.setLevel("fatal");
      scope.setTag("error_boundary", "root");
      scope.setContext("react", {
        componentStack,
      });
      scope.setContext("app_state", {
        isAuthenticated,
        userId,
      });
      Sentry.captureException(error);
    });
    Sentry.flush().catch(() => undefined);

    // Verbose log → client_logs + immediate email alert (see clientLogService:
    // `app_error_boundary` is in the email-trigger allowlist).
    void clientLogService.logError({
      event: "app_error_boundary",
      error,
      screen: "root",
      tag: "RootErrorBoundary",
      context: {
        name: error?.name ?? null,
        message: error?.message ?? null,
        stack: error?.stack ?? null,
        componentStack,
        isAuthenticated,
        userId,
      },
    });
  }

  private reset = () => {
    this.setState({ hasError: false, error: null });
  };

  // "Try again" keeps the user on whatever route they were on: resetting the
  // boundary re-mounts the subtree while expo-router's navigation state is
  // preserved, so they land back on their last screen.
  private handleTryAgain = () => {
    this.reset();
  };

  // Auth-aware safe escape: signed-in users go to the main tabs home,
  // everyone else goes to the welcome screen.
  private handleGoHome = () => {
    const isAuthenticated = !!useUserStore.getState().isAuthenticated;
    this.reset();
    try {
      router.replace((isAuthenticated ? "/(main)" : "/") as never);
    } catch {
      // If navigation itself is unavailable, the reset above still gives the
      // app a chance to re-render from its current state.
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
           <GlowingAnimation shape="orb" size={150} />
          {/* <Text style={styles.emoji}>🌿</Text> */}
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>
            We hit an unexpected hiccup. Nothing you did caused this, and your
            data is safe. You can try again or head back home.
          </Text>

          <View style={styles.actions}>
            {/* Static `style` (not the ({pressed}) => [] function form):
                nativewind's global jsx wrapper does not apply the function
                style form to the underlying view, which left these as bare
                text. Press feedback via android_ripple keeps it tactile
                without relying on the function form. */}
            <Pressable
              onPress={this.handleTryAgain}
              style={styles.primaryButton}
              android_ripple={{ color: "rgba(24,32,27,0.18)" }}
              accessibilityRole="button"
              accessibilityLabel="Try again"
            >
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>

            <Pressable
              onPress={this.handleGoHome}
              style={styles.secondaryButton}
              android_ripple={{ color: "rgba(149,220,255,0.18)" }}
              accessibilityRole="button"
              accessibilityLabel="Go to home"
            >
              <Text style={styles.secondaryButtonText}>Go to home</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 48,
  },
  emoji: {
    fontSize: 44,
    marginBottom: 20,
  },
  title: {
    color: COLORS.light,
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
    marginVertical: 12,
  },
  body: {
    color: COLORS.muted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 32,
  },
  actions: {
    alignSelf: "stretch",
    width: "100%",
    maxWidth: 380,
    marginTop: 8,
    gap: 12,
  },
  primaryButton: {
    backgroundColor: COLORS.sky,
    paddingVertical: 17,
    paddingHorizontal: 24,
    borderRadius: 999,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: COLORS.sky,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  primaryButtonText: {
    color: COLORS.black,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  secondaryButton: {
    backgroundColor: COLORS.peach,
    paddingVertical: 17,
    paddingHorizontal: 24,
    borderRadius: 999,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: COLORS.peach,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  secondaryButtonText: {
    color: COLORS.black,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
