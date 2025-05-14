/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./src/renderer/src/**/*.{js,ts,jsx,tsx}",
    "./src/renderer/index.html"
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      spacing: {
        '2': '0.5rem',     // 8px - Minimum spacing
        '3': '0.75rem',    // 12px - Compact elements
        '4': '1rem',       // 16px - Standard spacing
        '5': '1.25rem',    // 20px - Comfortable spacing
        '6': '1.5rem',     // 24px - Section spacing
        '8': '2rem',       // 32px - Component spacing
        '10': '2.5rem',    // 40px - Large separations
        '12': '3rem',      // 48px - Major sections
      },
      colors: {
        // Primary brand color with intentional variations
        brand: {
          50: '#f0f9ff',  // Lightest background tint
          100: '#e0f2fe', // Light background/hover
          200: '#bae6fd', // Input borders
          300: '#7dd3fc', // Secondary buttons
          400: '#38bdf8', // Highlights
          500: '#0ea5e9', // Primary brand color
          600: '#0284c7', // Hover states
          700: '#0369a1', // Active states
          800: '#075985', // Text on light backgrounds
          900: '#0c4a6e', // Darkest shade for contrast
        },
        // Grayscale system (Attio uses very subtle grays)
        gray: {
          50: '#f8fafc',  // Background/card surfaces
          100: '#f1f5f9', // Table alternating rows
          200: '#e2e8f0', // Borders, dividers
          300: '#cbd5e1', // Disabled elements
          400: '#94a3b8', // Placeholder text
          500: '#64748b', // Secondary text
          600: '#475569', // Primary text in light mode
          700: '#334155', // Section headers
          800: '#1e293b', // High emphasis text
          900: '#0f172a', // Highest contrast text
        },
        // Semantic colors for status indicators
        success: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
        },
        warning: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
        },
        error: {
          50: '#fef2f2',
          100: '#fee2e2',
          200: '#fecaca',
          300: '#fca5a5',
          400: '#f87171',
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b',
          900: '#7f1d1d',
        },
        info: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e40af',
          900: '#1e3a8a',
        },
        // Map to shadcn semantic variables
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: 0 },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: 0 },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    require('@tailwindcss/forms'),
  ],
}
