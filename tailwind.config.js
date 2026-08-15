/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./screens/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // Shalem Design System Colors from Figma (EXACT)
        dark: "#1C1F33",
        night: "#252941",
        light: "#F4F6FF",
        peach: "#FFC479",
        sky: "#95DCFF",
        gray: "#9E9E9E",
      },
      fontFamily: {
        // Body text font (Bricolage Grotesque)
        sans: ["BricolageGrotesque-Regular", "system-ui", "sans-serif"],
        // Heading font (Young Serif)
        serif: ["YoungSerif-Regular", "serif"],
        // Specific weights for Bricolage Grotesque
        "bricolage": ["BricolageGrotesque-Regular"],
        "bricolage-medium": ["BricolageGrotesque-Medium"],
        "bricolage-semibold": ["BricolageGrotesque-SemiBold"],
        "bricolage-bold": ["BricolageGrotesque-Bold"],
        // Young Serif for taglines/headings
        "young-serif": ["YoungSerif-Regular"],
      },
      borderRadius: {
        "2xl": "16px",
        "3xl": "20px",
        "4xl": "24px",
        "5xl": "30px",
      },
    },
  },
  plugins: [],
}
