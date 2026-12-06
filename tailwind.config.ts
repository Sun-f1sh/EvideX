import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#171714",
        "ink-deep": "#24231F",
        gold: "#B49353",
        "gold-soft": "#D4BC88",
        parchment: "#F3EBDD",
        "parchment-light": "#FAF7F0",
        paper: "#FFFDF8",
        crimson: "#A52A32",
        "crimson-muted": "#F3DEDE",
        "warm-grey": "#817D73",
        sand: "#DED5C5",
        olive: "#627B56",
      },
      fontFamily: {
        serif: ["'DM Serif Display'", "'Libre Baskerville'", "Georgia", "serif"],
        sans: ["Inter", "'Helvetica Neue'", "Arial", "sans-serif"],
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.06em" }],
      },
      boxShadow: {
        hairline: "0 1px 0 0 rgba(23,23,20,0.04)",
        lift: "0 12px 32px -18px rgba(23,23,20,0.28)",
      },
      borderRadius: {
        sm: "2px",
        DEFAULT: "3px",
        md: "4px",
        lg: "6px",
      },
      maxWidth: {
        page: "1240px",
      },
      transitionTimingFunction: {
        calm: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
