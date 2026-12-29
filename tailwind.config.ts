import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      screens: {
        xl: "1200px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        highlight: "hsl(var(--highlight))",
        marigold: {
          DEFAULT: "hsl(var(--marigold))",
          foreground: "hsl(var(--marigold-foreground))",
        },
        band: {
          DEFAULT: "hsl(var(--band))",
          foreground: "hsl(var(--band-foreground))",
        },
        hero: {
          DEFAULT: "hsl(var(--hero))",
          foreground: "hsl(var(--hero-foreground))",
          title: "hsl(var(--hero-title))",
        },
        "danger-band": "hsl(var(--danger-band))",
        ok: {
          DEFAULT: "hsl(var(--ok))",
          foreground: "hsl(var(--ok-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      fontFamily: {
        // Mukta covers Latin and Devanagari, so English and Hindi match. Anek Latin is for headings.
        sans: ["Mukta", "Noto Sans Devanagari", "system-ui", "sans-serif"],
        display: ['"Anek Latin Variable"', "Mukta", "Noto Sans Devanagari", "system-ui", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "var(--radius)",
        bubble: "1.375rem",
        lg: "var(--radius)",
        md: "var(--radius)",
        sm: "2px",
      },
    },
  },
  plugins: [],
} satisfies Config;
