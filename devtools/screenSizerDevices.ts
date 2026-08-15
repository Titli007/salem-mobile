/**
 * Device matrix for @bam.tech/react-native-screen-sizer (DEV ONLY).
 *
 * The library ships a small set of presets (defaultDevices) that don't cover
 * the phones we QA against, so we define our own. Sizes are logical points/dp
 * and insets approximate the status bar / home indicator / gesture nav so the
 * simulated safe-area overlays roughly match each device.
 *
 * NOTE: ScreenSizer emulates one device at a time, switched via the floating
 * arrows (or the "Toggle ScreenSizer" dev-menu item). The emulated frame must
 * FIT INSIDE the host simulator/emulator — the largest here is the iPhone 15
 * Pro Max (430×932), so run on a host at least that large (an iPhone 15 Pro Max
 * sim, or an iPad) or smaller devices will be clipped and you'll get a console
 * warning.
 */
import { defaultDevices } from '@bam.tech/react-native-screen-sizer';

// The package doesn't re-export its `Device` type from the root, so derive it
// from the public `defaultDevices` export.
type Device = (typeof defaultDevices.all)[number];

export const screenSizerDevices: Device[] = [
  // Worst-case small/short devices first — the most likely to truncate text or
  // clip layouts on <6" phones. QA these before shipping responsive changes.
  {
    name: 'Small Android',
    width: 360,
    height: 640,
    insets: { top: 24, bottom: 0 },
  },
  {
    name: 'iPhone SE',
    width: 375,
    height: 667,
    insets: { top: 20, bottom: 0 },
  },
  {
    name: 'iPhone 15',
    width: 393,
    height: 852,
    insets: { top: 59, bottom: 34 },
  },
  {
    name: 'iPhone 15 Pro Max',
    width: 430,
    height: 932,
    insets: { top: 59, bottom: 34 },
  },
  {
    name: 'Pixel 6',
    width: 412,
    height: 915,
    insets: { top: 24, bottom: 24 },
  },
  {
    name: 'Galaxy S23',
    width: 360,
    height: 780,
    insets: { top: 24, bottom: 16 },
  },
];
