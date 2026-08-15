/**
 * responsive.test.tsx — snapshot every screen across the device-size matrix.
 *
 * If a screen renders identically across all profiles, that is itself the bug —
 * responsive screens should change layout between compact / regular / wide. The
 * diff between snapshots is the proof the screen is doing something responsive.
 *
 * NOTE: this is a STRUCTURAL regression guard, not a visual-truncation detector.
 * jest has no real layout engine, so it cannot tell you "this heading clipped at
 * 320dp" — for that, QA visually via the ScreenSizer dev tool (devtools/
 * screenSizerDevices.ts) at the small frames. This test catches accidental
 * structural changes / responsiveness loss across the size bands.
 *
 * Layout is driven through useResponsiveLayout, which reads width/height from
 * useSafeAreaFrame (mocked below via the mutable `mockFrame`) and fontScale from
 * useWindowDimensions (spied below). We deliberately avoid jest.resetModules() +
 * doMock("react-native") here: resetting the module registry mid-suite nulls
 * React's hook dispatcher and crashes every hook.
 */

import { render } from "@testing-library/react-native";
import * as RN from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";

// Test subjects — import every top-level screen here.
import HomeScreen from "@/app/(main)/index";
import CheckinScreen from "@/app/(main)/checkin";
import PracticesScreen from "@/app/(main)/practices";
import ReflectionScreen from "@/app/(main)/reflection";
import JournalScreen from "@/app/(main)/journal";
import ShareRecording from "@/app/(sharing)/recording";
import ShareText from "@/app/(sharing)/text";
import JournalNew from "@/app/(screens)/journal/new";
import NotificationsSettings from "@/app/(screens)/settings/notifications";

const PROFILES = [
  { name: "small-android",    width: 360, height: 640 },  // smallest/shortest <6"
  { name: "huawei-narrow",    width: 360, height: 740 },  // narrow Android
  { name: "iphone-se",        width: 375, height: 667 },  // short iOS
  { name: "iphone-14",        width: 390, height: 844 },  // baseline iOS
  { name: "pixel-8",          width: 411, height: 873 },  // baseline Android
  { name: "ipad-portrait",    width: 768, height: 1024 }, // wide
];

// Mutable per-profile frame. useResponsiveLayout reads width/height from
// useSafeAreaFrame; we drive that here. The `mock` prefix lets jest reference it
// inside the hoisted jest.mock factory below.
const mockFrame = { x: 0, y: 0, width: 390, height: 844 };

function applyProfile(width: number, height: number) {
  mockFrame.width = width;
  mockFrame.height = height;
}

// Mock safe-area-context — stable insets (so they don't dominate snapshots);
// frame driven by the per-profile mockFrame.
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => children,
  SafeAreaProvider: ({ children }: any) => children,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  useSafeAreaFrame: () => mockFrame,
}));

// useWindowDimensions only feeds fontScale into useResponsiveLayout now; keep it
// constant (1x) and mirror the profile size for any stray direct readers.
beforeAll(() => {
  jest
    .spyOn(RN, "useWindowDimensions")
    .mockImplementation(() => ({
      width: mockFrame.width,
      height: mockFrame.height,
      scale: 2,
      fontScale: 1,
    }));
  jest
    .spyOn(RN.Dimensions, "get")
    .mockImplementation(() => ({
      width: mockFrame.width,
      height: mockFrame.height,
      scale: 2,
      fontScale: 1,
    }) as any);
});

// Screens use react-query; queries stay in loading state here (queryFn never
// resolves synchronously), which is fine — we snapshot the resolved layout
// structure, not data. retry:false keeps it quiet.
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity } },
});

function renderScreen(Screen: ComponentType<any>) {
  return render(
    <QueryClientProvider client={queryClient}>
      <Screen />
    </QueryClientProvider>,
  );
}

const SCREENS = [
  ["CheckinScreen", CheckinScreen],
  ["PracticesScreen", PracticesScreen],
  ["ReflectionScreen", ReflectionScreen],
  ["JournalScreen", JournalScreen],
  ["ShareRecording", ShareRecording],
  ["ShareText", ShareText],
  ["JournalNew", JournalNew],
  ["NotificationsSettings", NotificationsSettings],
] as const;

// HomeScreen's rendered tree (boost indicator + center-card switch + animated
// nodes) serializes to a string larger than V8's max length, so we can't
// snapshot it. We still render it at every profile as a CRASH guard — the most
// valuable check for "does it survive a tiny screen?" — just without the JSON.
const CRASH_ONLY_SCREENS = [["HomeScreen", HomeScreen]] as const;

describe("responsive layout matrix", () => {
  for (const profile of PROFILES) {
    describe(`@ ${profile.name} (${profile.width}×${profile.height})`, () => {
      beforeEach(() => {
        applyProfile(profile.width, profile.height);
      });

      for (const [name, Screen] of SCREENS) {
        it(`${name} matches snapshot`, () => {
          const tree = renderScreen(Screen).toJSON();
          expect(tree).toMatchSnapshot();
        });
      }

      for (const [name, Screen] of CRASH_ONLY_SCREENS) {
        it(`${name} renders without crashing`, () => {
          expect(renderScreen(Screen).toJSON()).toBeTruthy();
        });
      }
    });
  }

  it("snapshot output should differ between compact and wide", () => {
    // Sanity check: if narrow (360) and iPad (768) produce identical JSON for a
    // width-driven screen, it is NOT responsive. CheckinScreen sizes its graph
    // off the frame width, so it must differ.
    applyProfile(360, 640);
    const compact = JSON.stringify(renderScreen(CheckinScreen).toJSON());

    applyProfile(768, 1024);
    const wide = JSON.stringify(renderScreen(CheckinScreen).toJSON());

    expect(compact).not.toEqual(wide);
  });
});
