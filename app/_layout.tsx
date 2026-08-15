import FontAwesome from "@expo/vector-icons/FontAwesome";
import { DarkTheme, ThemeProvider } from "@react-navigation/native";
import { useFonts } from "expo-font";
import { Stack, router } from "expo-router";
import BootSplash from "react-native-bootsplash";
import * as Notifications from "expo-notifications";
import * as Linking from "expo-linking";
import { safeSetBackground } from "@/utils/safeNative";
import { useEffect, useRef, useState } from "react";
import { useHasHydrated } from "@/stores/userStore";
import { Alert, I18nManager, LogBox, Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import "../global.css";
import * as Sentry from "@sentry/react-native";
import {
  AppStateProvider,
  SubscriptionProvider,
  AuthProvider,
} from "@/components/providers";
import { appsFlyerService, AttributionData } from "@/services/appsflyerService";
import { shareTrackingService } from "@/services/shareTrackingService";
import { supabase } from "@/lib/supabase";
import { useUserStore } from "@/stores/userStore";
import { useAttributionStore } from "@/stores/attributionStore";
import { customAlertService } from "@/services/customAlertService";
import { appUpdateService } from "@/services/appUpdateService";
import { OtaUpdatePrompt } from "@/components/OtaUpdatePrompt";
import { GlobalCustomAlert } from "@/components/ui/GlobalCustomAlert";
import { clientLogService } from "@/services";
import { RootErrorBoundary } from "@/components/RootErrorBoundary";
import Application from 'expo-application'
import { syncAppsFlyerAttributionWithRevenueCat } from "@/services/attributionSyncService";
import * as ScreenSizer from "@bam.tech/react-native-screen-sizer";
import { screenSizerDevices } from "@/devtools/screenSizerDevices";

// DEV-ONLY device-size QA. Both `setup()` and `<ScreenSizer.Wrapper>` are
// internally no-ops in production (the lib gates them behind __DEV__), so
// nothing ships to TestFlight/Play Store. `setup()` registers the "Toggle
// ScreenSizer" dev-menu item; once enabled, the floating arrows cycle through
// `screenSizerDevices` one device at a time.
ScreenSizer.setup();

// Ignore specific deprecation warnings
if (!__DEV__) {
  LogBox.ignoreAllLogs(true);
}

// Configure notification handler - MUST be outside component
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Google Fonts
import { YoungSerif_400Regular } from "@expo-google-fonts/young-serif";
import {
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
} from "@expo-google-fonts/bricolage-grotesque";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  initialRouteName: "index",
  // Add custom linking configuration to intercept neshama:// URLs
  linking: {
    prefixes: ["neshama://", "shalem://"],
    config: {
      screens: {
        "(auth)": {
          screens: {
            login: "auth/login",
            "forgot-password": "auth/forgot-password",
            "change-password": "auth/change-password",
            "reset-password": "auth/reset-password",
          },
        },
        // Use a catch-all approach for neshama URLs
        notification: "notification/[...slug]",
      },
    },
  },
};

let hasPatchedNativeAlert = false;
let hasInstalledProductionConsoleBridge = false;

const safeStringifyConsoleArg = (value: unknown): string => {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean" || value == null) {
    return String(value);
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const formatConsoleMessage = (args: unknown[]): string => {
  if (args.length === 0) {
    return "";
  }

  return args.map(safeStringifyConsoleArg).join(" ");
};

// Production console.error → Sentry denylist. Substring match against the
// formatted message. Entries here are recoverable / expected conditions that
// we don't want polluting Sentry's error stream:
//   - Supabase Auth surface logs the refresh-token miss/expiry via
//     console.error from inside the SDK; it's an expected lifecycle event,
//     not an app error, and it self-recovers on next sign-in.
//   - Transient connectivity blips ("Network request failed") that
//     react-query already retries; we don't need a Sentry event per blip.
const SENTRY_ERROR_DENYLIST = [
  "Refresh Token Not Found",
  "Invalid Refresh Token",
  "AuthSessionMissingError",
  "AuthRetryableFetchError",
  "Network request failed",
];

const installProductionConsoleBridge = () => {
  if (__DEV__ || hasInstalledProductionConsoleBridge) {
    return;
  }

  hasInstalledProductionConsoleBridge = true;

  // PERF + signal-to-noise: log/info/debug/warn are no-ops in production.
  // Only console.error reaches Sentry — and even then we filter known-noisy
  // recoverable conditions via SENTRY_ERROR_DENYLIST so genuine errors stay
  // visible above the floor.
  const noop = () => {};
  console.log = noop;
  console.info = noop;
  console.debug = noop;
  console.warn = noop;

  console.error = (...args: any[]) => {
    const message = formatConsoleMessage(args);
    const firstArg = args[0];

    if (message && SENTRY_ERROR_DENYLIST.some((needle) => message.includes(needle))) {
      return;
    }

    Sentry.withScope((scope) => {
      scope.setLevel("error");
      scope.setTag("logger", "console");
      scope.setContext("console", {
        message,
        args: args.map(safeStringifyConsoleArg),
      });

      if (firstArg instanceof Error) {
        Sentry.captureException(firstArg);
        return;
      }

      if (message) {
        Sentry.captureMessage(message, "error");
      }
    });
  };
};

const patchNativeAlert = () => {
  if (hasPatchedNativeAlert) return;

  Alert.alert = (
    title: string,
    message?: string,
    buttons?: Array<{
      text?: string;
      onPress?: () => void;
      style?: "default" | "cancel" | "destructive";
    }>,
    options?: {
      cancelable?: boolean;
      onDismiss?: () => void;
    },
  ) => {
    customAlertService.alert(title, message, buttons, options);
  };

  hasPatchedNativeAlert = true;
};

patchNativeAlert();

// Set root view background color immediately to avoid black flash
// Set root view background color safely to avoid native activity errors
safeSetBackground("#1C1F33");

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const normalizeUuid = (value?: string | null): string | undefined =>
  value && UUID_REGEX.test(value) ? value : undefined;

type SparkShareNavigationParams = {
  sparkId: string;
  sparkText?: string;
  sharerId?: string;
};

const safeDecodeLinkValue = (value?: string | null): string | undefined => {
  if (!value) return undefined;
  const normalized = value.replace(/\+/g, " ");

  try {
    return decodeURIComponent(normalized);
  } catch {
    return normalized;
  }
};

const getSearchParamsFromUrl = (url?: string | null): URLSearchParams | null => {
  if (!url) return null;

  try {
    const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : url;
    return new URLSearchParams(query);
  } catch {
    return null;
  }
};

const getSparkShareParamsFromUrl = (url?: string | null): SparkShareNavigationParams | null => {
  const params = getSearchParamsFromUrl(url);
  if (!params) return null;

  const deepLinkValue = params.get("deep_link_value");
  const sparkId = params.get("spark_id") ?? params.get("deep_link_sub1");
  const sparkText = safeDecodeLinkValue(params.get("spark_text") ?? params.get("deep_link_sub2"));
  const sharerId = params.get("sharer_id") ?? params.get("deep_link_sub3");
  const isSparkShare = deepLinkValue === "spark_view" || Boolean(sparkId && (sparkText || sharerId));

  if (!isSparkShare || !sparkId) return null;

  return {
    sparkId,
    ...(sparkText ? { sparkText } : {}),
    ...(sharerId ? { sharerId } : {}),
  };
};

const navigateToSparkShare = (
  params: SparkShareNavigationParams,
  source: string,
) => {
  const href = {
    pathname: "/(screens)/spark/view" as any,
    params,
  };

  console.log("[RootLayout] Opening spark share", {
    source,
    sparkId: params.sparkId,
    hasSparkText: Boolean(params.sparkText),
    sharerId: params.sharerId,
  });

  useUserStore.getState().setFinalDestination("/(screens)/spark/view");
  router.replace(href);

  // Warm-start links can also be consumed by Expo Router as the bare app URL
  // after AppsFlyer opens the screen. Re-assert the intended route after that
  // router pass so the app doesn't jump back to Home/Journey or the last stack.
  [250, 900].forEach((delay) => {
    setTimeout(() => {
      router.replace(href);
    }, delay);
  });

  setTimeout(() => {
    useUserStore.getState().setFinalDestination(null);
  }, 4000);
};

const getAffiliateEventEnvironment = (): "dev" | "prod" => (__DEV__ ? "dev" : "prod");

const resolveAffiliateSlugFromAttribution = (
  data: AttributionData,
): string | null => {
  return (
    data.affiliate_slug ??
    data.sharer_id ??
    data.deep_link_sub1 ??
    data.deep_link_value ??
    data.deep_link_sub2 ??
    data.campaign ??
    null
  );
};

const resolveAffiliateCampaignFromAttribution = (
  data: AttributionData,
): string | null => {
  return data.affiliate_campaign ?? data.campaign ?? data.deep_link_sub2 ?? null;
};

// Install attribution logging stays here; click tracking is handled by the server route.
const logAffiliateInstallAttributionEvent = async (
  eventType: "install",
  data: AttributionData,
) => {
  const slug = resolveAffiliateSlugFromAttribution(data);
  if (!slug) {
    console.warn(
      `[Attribution] Skipping ${eventType} log – unable to resolve affiliate slug`,
      {
        eventType,
        data,
      },
    );
    return;
  }

  try {
    const appsFlyerId = await appsFlyerService.getAppsFlyerId();
    const userId = useUserStore.getState().user?.id ?? null;

    console.log("[Attribution] Logging affiliate event", {
      eventType,
      slug,
      campaign: resolveAffiliateCampaignFromAttribution(data),
      appsFlyerId,
      userId,
    });

    const { error } = await supabase.rpc("log_affiliate_click_event", {
      p_slug: slug,
      p_campaign: resolveAffiliateCampaignFromAttribution(data) ?? undefined,
      p_event_type: eventType,
      p_appsflyer_id: appsFlyerId ?? undefined,
      p_channel: data.af_channel ?? undefined,
      p_media_source: data.media_source ?? undefined,
      p_spark_id: normalizeUuid(data.spark_id),
      p_user_id: userId ?? undefined,
      p_environment: getAffiliateEventEnvironment(),
    });

    if (error) {
      console.warn("[Attribution] Supabase RPC failed", { eventType, slug, error });
    }
  } catch (error) {
    console.warn(
      `[Attribution] Failed to record affiliate ${eventType} event`,
      error,
    );
  }
};

// Shalem theme colors from Figma (EXACT)
const NeshamaDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: "#95DCFF", // Sky
    background: "#1C1F33", // Dark
    card: "#252941", // Night
    text: "#F4F6FF", // Light
    border: "#252941", // Night
    notification: "#FFC479", // Peach
  },
};

// Initialize Sentry at module level (before wrap)
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (dsn) {
  // Defer Application access to runtime
  const getSentryConfig = () => {
    try {
      const nativeVersion = Application?.nativeApplicationVersion || '1.0.0';
      const nativeBuild = Application?.nativeBuildVersion
        ? Application.nativeBuildVersion.toString()
        : '1';

      return {
        // Correct release structure with fallbacks
        release: `${Application?.applicationId || 'com.neshama.app'}@${nativeVersion}+${nativeBuild}`,
        // Build separated with fallback
        dist: nativeBuild,
      };
    } catch (error) {
      console.warn("Failed to get app info for Sentry:", error);
      return {
        release: 'com.neshama.app@1.0.0+1',
        dist: '1',
      };
    }
  };

  Sentry.init({
    dsn,
    debug: false,

    enabled: !__DEV__,

    integrations: [
      Sentry.reactNativeTracingIntegration(),
    ],

    environment: __DEV__ ? "development" : "production",

    enableAutoSessionTracking: true,
    attachStacktrace: true,
    enableNative: true,
    enableAutoPerformanceTracing: true,

    // PERF: trimmed from 0.2 / 0.1. Profiling in particular has real runtime
    // cost; 5% traces is plenty of signal for a consumer app. Bump temporarily
    // if actively diagnosing a perf regression.
    tracesSampleRate: 0.05,
    profilesSampleRate: 0,

    ...getSentryConfig(),
  });
}

installProductionConsoleBridge();

function RootLayout() {
  useEffect(() => {
    const syncUser = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const userId = data.user?.id;
        Sentry.setTag("app.variant", "production");
        Sentry.setContext("device", {
          os: Platform.OS,
          version: Platform.Version,
        });
        if (userId) {
          Sentry.setUser({ id: userId });
        } else {
          Sentry.setUser(null);
        }

      } catch (error) {
        // Don't throw from telemetry
      }
    };

    void syncUser();
    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        try {
          const userId = session?.user?.id;
          if (userId) {
            Sentry.setUser({ id: userId });
          } else {
            Sentry.setUser(null);
          }
        } catch (error) {
          // Ignore telemetry errors
        }
      },
    );

    return () => {
      authSubscription?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (__DEV__) return;

    const errorUtils = (global as any)?.ErrorUtils as
      | {
        getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
        setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
      }
      | undefined;

    const prevHandler = errorUtils?.getGlobalHandler?.();
    if (errorUtils?.setGlobalHandler) {
      errorUtils.setGlobalHandler((error, isFatal) => {

        Sentry.captureException(error);

        if (isFatal) {
          Sentry.flush();
        }

        void clientLogService.logError({
          event: "global_js_error",
          error,
          screen: "root",
          context: {
            isFatal: !!isFatal,
          },
        });

        prevHandler?.(error, isFatal);

      });
    }

    const onUnhandledRejection = (event: any) => {
      const reason = event?.reason ?? event;
      Sentry.captureException(reason);
      void clientLogService.logError({
        event: "global_unhandled_rejection",
        error: reason,
        screen: "root",
      });
    };

    const maybeAddEventListener = (global as any)?.addEventListener as
      | ((type: string, listener: (event: any) => void) => void)
      | undefined;
    const maybeRemoveEventListener = (global as any)?.removeEventListener as
      | ((type: string, listener: (event: any) => void) => void)
      | undefined;

    maybeAddEventListener?.("unhandledrejection", onUnhandledRejection);

    return () => {
      maybeRemoveEventListener?.("unhandledrejection", onUnhandledRejection);
      if (prevHandler && errorUtils?.setGlobalHandler) {
        errorUtils.setGlobalHandler(prevHandler);
      }
    };
  }, []);

  useEffect(() => {
    I18nManager.allowRTL(false);
    if (I18nManager.isRTL) {
      I18nManager.forceRTL(false);
    }
  }, []);

  const [loaded, error] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
    // Shalem Design System Fonts (from @expo-google-fonts)
    "YoungSerif-Regular": YoungSerif_400Regular,
    "BricolageGrotesque-Regular": BricolageGrotesque_400Regular,
    "BricolageGrotesque-Medium": BricolageGrotesque_500Medium,
    "BricolageGrotesque-SemiBold": BricolageGrotesque_600SemiBold,
    "BricolageGrotesque-Bold": BricolageGrotesque_700Bold,
    ...FontAwesome.font,
  });

  // Prevent duplicate font loaded logs
  const fontsLoggedRef = useRef(false);

  if (!loaded) {
    if (!fontsLoggedRef.current) {
      console.log(`[Perf] Fonts not loaded yet ${Date.now()}`);
    }
  }
  if (loaded) {
    if (!fontsLoggedRef.current) {
      fontsLoggedRef.current = true;
      console.log(`[Perf] Fonts loaded ${Date.now()}`);
    }
  }

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  // Intercept notification URLs before Expo Router processes them
  useEffect(() => {
    const NOTIFICATION_URL = "neshama://notification.click";

    // Check if app was opened via notification
    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl?.toLowerCase().startsWith(NOTIFICATION_URL)) {
          console.log("[RootLayout] Blocking notification URL on app start:", initialUrl);
          // Return early to prevent router from processing this URL
          return;
        }

        const sparkShareParams = getSparkShareParamsFromUrl(initialUrl);
        if (sparkShareParams) {
          navigateToSparkShare(sparkShareParams, "initial-url");
        }
      })
      .catch(() => undefined);

    // Intercept subsequent notification URLs
    const subscription = Linking.addEventListener("url", (event) => {
      if (event.url?.toLowerCase().startsWith(NOTIFICATION_URL)) {
        console.log("[RootLayout] Blocking notification URL:", event.url);
        // Prevent router from processing this URL by not forwarding it
        return;
      }

      const sparkShareParams = getSparkShareParamsFromUrl(event.url);
      if (sparkShareParams) {
        navigateToSparkShare(sparkShareParams, "warm-url");
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const [isAppReady, setIsAppReady] = useState(false);

  // Prevent duplicate BootSplash hide calls
  const bootSplashHiddenRef = useRef(false);

  // Initialize AppsFlyer on app launch
  useEffect(() => {
    let handleAttribution: ((data: AttributionData) => void) | null = null;

    const initializeAppsFlyer = async () => {
      try {
        // Register attribution callback before SDK initialization so we don't
        // miss the initial production install conversion payload.
        handleAttribution = async (data: AttributionData) => {
          const affiliateSlug = resolveAffiliateSlugFromAttribution(data);
          const affiliateCampaign = resolveAffiliateCampaignFromAttribution(data);
          // A spark share is identified by its screen name (deep_link_value)
          // or, for older links, the full spark payload. It must NOT be treated
          // as an affiliate install — otherwise the affiliate resolver mistakes
          // the sharer_id for an affiliate slug and the spark view never opens.
          const isSparkShare =
            data.deep_link_value === "spark_view" ||
            Boolean(data.spark_id && data.spark_text && data.sharer_id);
          const isAffiliateAttribution = Boolean(affiliateSlug) && !isSparkShare;
          const shouldHandleSparkNavigation =
            isSparkShare &&
            Boolean(data.spark_id && data.spark_text && data.sharer_id);
          const isFirstLaunch = data.is_first_launch === true;

          if (!__DEV__) {
            console.log('[AppsFlyer][prod] attribution callback', {
              affiliateSlug,
              affiliateCampaign,
              mediaSource: data.media_source ?? null,
              channel: data.af_channel ?? null,
              afStatus: data.af_status ?? null,
              campaign: data.campaign ?? null,
              isFirstLaunch,
              isAffiliateAttribution,
              hasAppsFlyerId: Boolean(await appsFlyerService.getAppsFlyerId()),
            });
          }

          // Handle navigation for shared sparks (non-affiliate deep links)
          if (shouldHandleSparkNavigation) {
            navigateToSparkShare(
              {
                sparkId: data.spark_id!,
                sparkText: data.spark_text,
                sharerId: data.sharer_id,
              },
              "appsflyer-attribution",
            );
          }

          if (isAffiliateAttribution) {
            const attributionStore = useAttributionStore.getState();
            const appsFlyerId = await appsFlyerService.getAppsFlyerId();

            attributionStore.setAppsFlyerAttribution({
              campaign: affiliateCampaign,
              mediaSource: data.media_source ?? null,
              channel: data.af_channel ?? null,
              affiliateSlug,
              affiliateCampaign,
              appsFlyerId: appsFlyerId ?? null,
            });

            void syncAppsFlyerAttributionWithRevenueCat("identify");

            if (isFirstLaunch || __DEV__) {
              void logAffiliateInstallAttributionEvent("install", data);
            }
          }

          const user = useUserStore.getState().user;
          const hasSparkShareContext = shouldHandleSparkNavigation;

          if (user?.id && hasSparkShareContext) {
            const shareEventId = await shareTrackingService.findShareEventByParams(
              data.spark_id!,
              data.sharer_id!,
            );

            await shareTrackingService.logAttribution({
              shareEventId: shareEventId || undefined,
              newUserId: user.id,
              sharerUserId: data.sharer_id!,
              sparkId: data.spark_id!,
              appsflyerId: (await appsFlyerService.getAppsFlyerId()) || undefined,
            });
          }
        };

        appsFlyerService.onAttribution(handleAttribution);

        await appsFlyerService.initialize();
      } catch (error) {
        console.error("[RootLayout] Failed to initialize AppsFlyer:", error);
      }
    };

    initializeAppsFlyer();

    return () => {
      if (handleAttribution) {
        appsFlyerService.offAttribution(handleAttribution);
      }
    };
  }, []);

  useEffect(() => {
    if (!isAppReady) return;

    appUpdateService.checkOnAppStart();
  }, [isAppReady]);

  // Fail-safe: Hide splash screen after 10 seconds no matter what
  // This prevents the app from being "stuck" on certain devices where
  // initialization might hang (e.g. Pixel devices with specific OS behaviors).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!isAppReady && !bootSplashHiddenRef.current) {
        bootSplashHiddenRef.current = true;
        // console.warn(
        //   "[RootLayout] Fail-safe: Forcing BootSplash hide after 10s timeout",
        // );
        BootSplash.hide({ fade: true }).catch(() => { });
        setIsAppReady(true); // Allow the JS UI to show even if underlying state is weird
      }
    }, 10000);
    return () => clearTimeout(timer);
  }, [isAppReady]);

  if (!loaded) {
    return <View style={{ flex: 1, backgroundColor: "#1C1F33" }} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <ScreenSizer.Wrapper devices={screenSizerDevices}>
        <ThemeProvider value={NeshamaDarkTheme}>
          {/* Wrapping View with background color to prevent black flash during navigation mount */}
          <View style={{ flex: 1, backgroundColor: "#1C1F33" }}>
            <AuthProvider>
              <SubscriptionProvider>
                <AppStateProvider
                  onReady={() => {
                    console.log(
                      `[Perf] AppStateProvider onReady called ${Date.now()}`,
                    );
                    setIsAppReady(true);
                  }}
                >
                  <StatusBar style="light" />
                  <GlobalCustomAlert />
                  <OtaUpdatePrompt />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: "#1C1F33" },
                    }}
                  >
                    <Stack.Screen name="index" />
                    {/* gestureEnabled:false on these top-level destination groups
                        blocks the iOS edge-swipe from popping ACROSS a section
                        boundary. After a logout→login cycle the root stack keeps
                        stale entries beneath the current group (logout replaces
                        to onboarding, journey pushes auth/login, login replaces
                        the top with main — leaving onboarding/auth underneath
                        main), so swiping right on a main tab would pop to that
                        leftover login/welcome screen. Secondary flows
                        ((screens), (sharing)) keep their gesture so detail→main
                        swipe-back still works; nested navigators (auth
                        login↔signup, onboarding steps) keep their own gestures. */}
                    <Stack.Screen name="(onboarding)" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="(paywall)" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="(auth)" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="(main)" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="(screens)" />
                    <Stack.Screen
                      name="(sharing)"
                      options={{
                        // presentation: "modal",
                        // animation: "slide_from_bottom",
                      }}
                    />
                  </Stack>
                </AppStateProvider>
              </SubscriptionProvider>
            </AuthProvider>
          </View>
        </ThemeProvider>
        </ScreenSizer.Wrapper>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}


// RootErrorBoundary is the PARENT of RootLayout so it also catches render-time
// and effect throws from RootLayout itself (e.g. the font-load `throw error`
// above) and from every provider it mounts. Without this, any such throw in a
// production build collapsed the tree to the bare #1C1F33 background and the
// app appeared permanently "stuck" on a dark screen until a full restart.
function RootLayoutWithBoundary() {
  return (
    <RootErrorBoundary>
      <RootLayout />
    </RootErrorBoundary>
  );
}

export default Sentry.wrap(RootLayoutWithBoundary);
