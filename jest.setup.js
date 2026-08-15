import "@testing-library/jest-native/extend-expect";

// Mock AsyncStorage
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

// Mock environment variables
process.env.EXPO_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
process.env.EXPO_PUBLIC_ENV = "test";

// Mock Supabase client
jest.mock("./lib/supabase", () => {
  const mockSubscription = {
    unsubscribe: jest.fn(),
  };

  return {
    supabase: {
      auth: {
        getSession: jest
          .fn()
          .mockResolvedValue({ data: { session: null }, error: null }),
        getUser: jest
          .fn()
          .mockResolvedValue({ data: { user: null }, error: null }),
        onAuthStateChange: jest.fn((callback) => ({
          data: { subscription: mockSubscription },
        })),
        signInWithPassword: jest.fn(),
        signUp: jest.fn(),
        signOut: jest.fn(),
      },
      from: jest.fn((table) => ({
        select: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        upsert: jest.fn().mockReturnThis(),
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    },
    getCurrentUserId: jest.fn().mockResolvedValue(null),
    isAuthenticated: jest.fn().mockResolvedValue(false),
  };
});

// Mock expo-router
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(false),
  }),
  useSegments: jest.fn(() => []),
  useRootNavigationState: jest.fn(() => ({ key: "test" })),
  usePathname: jest.fn(() => "/"),
  useLocalSearchParams: jest.fn(() => ({})),
  useGlobalSearchParams: jest.fn(() => ({})),
  useFocusEffect: jest.fn(),
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  Link: "Link",
  Redirect: "Redirect",
  Stack: {
    Screen: "Stack.Screen",
  },
}));

// Mock expo-font (incl. the Font.isLoaded/isLoading that @expo/vector-icons calls)
jest.mock("expo-font", () => ({
  useFonts: jest.fn(() => [true, null]),
  loadAsync: jest.fn(),
  isLoaded: jest.fn(() => true),
  isLoading: jest.fn(() => false),
}));

// Mock RevenueCat
jest.mock("react-native-purchases", () => ({
  configure: jest.fn(),
  getCustomerInfo: jest.fn().mockResolvedValue({
    entitlements: { active: {} },
    activeSubscriptions: [],
  }),
  logIn: jest.fn(),
  logOut: jest.fn(),
  getOfferings: jest.fn().mockResolvedValue({ current: null }),
  purchasePackage: jest.fn(),
  restorePurchases: jest.fn(),
  addCustomerInfoUpdateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// Mock expo-notifications
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn().mockResolvedValue({ status: "undetermined" }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: "test-token" }),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
}));

// Mock expo-device
jest.mock("expo-device", () => ({
  isDevice: true,
}));

// Mock expo-in-app-updates — native module unavailable in jest env.
jest.mock("expo-in-app-updates", () => ({
  checkForUpdateAsync: jest.fn().mockResolvedValue({ updateAvailable: false }),
  startUpdateAndReloadAsync: jest.fn().mockResolvedValue(undefined),
}));

// Mock react-native-appsflyer — native bridge unavailable in jest env.
jest.mock("react-native-appsflyer", () => ({
  initSdk: jest.fn((_opts, success) => success && success("ok")),
  onInstallConversionData: jest.fn(() => () => {}),
  onAppOpenAttribution: jest.fn(() => () => {}),
  trackEvent: jest.fn(),
  logEvent: jest.fn(),
}));

// Mock react-native-track-player — native player unavailable in jest env.
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    setupPlayer: jest.fn().mockResolvedValue(undefined),
    add: jest.fn(),
    play: jest.fn(),
    pause: jest.fn(),
    reset: jest.fn(),
    seekTo: jest.fn(),
    setRate: jest.fn(),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  State: { Playing: "playing", Paused: "paused", Stopped: "stopped" },
  Event: {},
  Capability: {},
  AppKilledPlaybackBehavior: {},
}));

// Mock expo-av — native audio APIs unavailable in jest env.
jest.mock("expo-av", () => ({
  Audio: {
    Sound: {
      createAsync: jest.fn().mockResolvedValue({
        sound: { playAsync: jest.fn(), unloadAsync: jest.fn() },
      }),
    },
    getPermissionsAsync: jest
      .fn()
      .mockResolvedValue({ status: "granted", canAskAgain: true }),
    requestPermissionsAsync: jest
      .fn()
      .mockResolvedValue({ status: "granted" }),
  },
}));

// Mock @miblanchard/react-native-slider — gesture handler unavailable.
jest.mock("@miblanchard/react-native-slider", () => ({
  Slider: "Slider",
}));

// Mock @10play/tentap-editor — webview unavailable in jest env.
jest.mock("@10play/tentap-editor", () => ({
  useEditorBridge: () => ({
    getHTML: jest.fn().mockResolvedValue(""),
    _subscribeToEditorStateUpdate: jest.fn(() => () => {}),
    blur: jest.fn(),
    focus: jest.fn(),
  }),
  RichText: "RichText",
  TenTapStartKit: [],
  useBridgeState: () => ({ isFocused: false }),
}));

// Mock expo-audio — native module unavailable in jest env.
jest.mock("expo-audio", () => ({
  useAudioRecorder: () => ({
    record: jest.fn(),
    stop: jest.fn().mockResolvedValue({ uri: "test-uri" }),
    prepareToRecordAsync: jest.fn(),
  }),
  useAudioRecorderState: () => ({ isRecording: false, durationMillis: 0 }),
  useAudioPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
    setPlaybackRate: jest.fn(),
    remove: jest.fn(),
  }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, didJustFinish: false }),
  AudioModule: { setAudioModeAsync: jest.fn() },
  RecordingOptionsPresets: { HIGH_QUALITY: {} },
  RecordingPresets: { HIGH_QUALITY: {} },
}));

// Mock expo-image-manipulator
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn().mockResolvedValue({ uri: "test-uri" }),
  SaveFormat: { JPEG: "jpeg", PNG: "png" },
}));

// Mock expo-file-system
jest.mock("expo-file-system", () => ({
  File: class MockFile {
    uri: string;
    constructor(uri: string) { this.uri = uri; }
  },
  Paths: { document: { uri: "file://document/" }, cache: { uri: "file://cache/" } },
  documentDirectory: "file://document/",
  cacheDirectory: "file://cache/",
}));

// Mock react-native-bootsplash — native splash module unavailable in jest env.
jest.mock("react-native-bootsplash", () => ({
  __esModule: true,
  default: {
    hide: jest.fn().mockResolvedValue(undefined),
    show: jest.fn().mockResolvedValue(undefined),
    isVisible: jest.fn().mockResolvedValue(false),
    useHideAnimation: jest.fn(() => ({ container: {}, logo: {} })),
  },
}));

// Mock react-native-webview — native webview module unavailable in jest env.
jest.mock("react-native-webview", () => ({
  __esModule: true,
  WebView: "WebView",
  default: "WebView",
}));

// Mock expo-speech-recognition — native module unavailable in jest env.
jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
    requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    getStateAsync: jest.fn().mockResolvedValue("inactive"),
  },
  useSpeechRecognitionEvent: jest.fn(),
}));

// Mock the decorative orb animation (SVG + setInterval). Its rendered tree
// serializes to a pathologically huge snapshot string ("Invalid string length")
// and it's irrelevant to layout/text-truncation regression — render a leaf.
jest.mock("@/components/ui/GlowingAnimation", () => ({
  __esModule: true,
  GlowingAnimation: "GlowingAnimation",
}));

// Mock @react-navigation/native hooks so screens can render without a real
// NavigationContainer (snapshot tests render screens bare).
jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useIsFocused: () => true,
    useFocusEffect: () => {},
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      setOptions: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
      isFocused: () => true,
    }),
    useRoute: () => ({ params: {} }),
  };
});

// Silence console warnings during tests
const originalConsoleWarn = console.warn;
console.warn = (...args) => {
  if (
    typeof args[0] === "string" &&
    (args[0].includes("Animated") || args[0].includes("NativeWind"))
  ) {
    return;
  }
  originalConsoleWarn.apply(console, args);
};
