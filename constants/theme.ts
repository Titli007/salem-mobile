// Shalem Design System - Exact colors from Figma
export const colors = {
  dark: "#1C1F33",      // Main dark background
  night: "#252941",     // Cards, containers
  light: "#F4F6FF",     // Text, icons
  peach: "#FFC479",     // Accent, highlights
  sky: "#95DCFF",       // Primary buttons, links
  gray: "#9E9E9E",      // Placeholder, disabled
} as const;

// Gradient colors for the AI orb
export const gradients = {
  orbRadial: ["#95DCFF", "#FFC479"],
  orbLinear: ["#95DCFF", "#FFC479"],
  taglineCard: ["#95DCFF", "#FFC479", "#95DCFF"],
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const borderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 30,
  full: 9999,
} as const;

// Font families from Figma
export const fonts = {
  heading: "YoungSerif",           // For taglines and brand-defining lines
  body: "BricolageGrotesque",      // For body text and buttons
  mono: "SpaceMono",               // For code/numbers
} as const;
