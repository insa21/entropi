/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  safelist: [
    { pattern: /bg-white\/(3|5|6|7|8|10|20|30|40|50)/ },
    { pattern: /border-white\/(3|5|6|7|8|10|20)/ },
    { pattern: /text-white\/(20|30|40|50|60|70|80)/ },
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      colors: {
        brand: {
          50: "hsl(220, 100%, 97%)",
          100: "hsl(220, 90%, 92%)",
          200: "hsl(220, 80%, 82%)",
          300: "hsl(220, 75%, 70%)",
          400: "hsl(220, 70%, 60%)",
          500: "hsl(220, 70%, 50%)",
          600: "hsl(220, 75%, 42%)",
          700: "hsl(220, 80%, 35%)",
          800: "hsl(220, 85%, 25%)",
          900: "hsl(220, 90%, 18%)",
        },
        surface: {
          50: "hsl(220, 20%, 98%)",
          100: "hsl(220, 16%, 94%)",
          200: "hsl(220, 14%, 88%)",
          800: "hsl(220, 20%, 12%)",
          900: "hsl(220, 22%, 8%)",
          950: "hsl(220, 25%, 5%)",
        },
        success: {
          400: "hsl(142, 71%, 55%)",
          500: "hsl(142, 76%, 45%)",
        },
        warning: {
          400: "hsl(38, 92%, 60%)",
          500: "hsl(38, 92%, 50%)",
        },
        danger: {
          400: "hsl(0, 84%, 65%)",
          500: "hsl(0, 84%, 55%)",
        },
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-brand":
          "linear-gradient(135deg, hsl(220,70%,50%) 0%, hsl(250,70%,55%) 100%)",
        "gradient-dark":
          "linear-gradient(135deg, hsl(220,25%,8%) 0%, hsl(240,22%,6%) 100%)",
      },
      animation: {
        "fade-in": "fadeIn 0.3s ease-in-out",
        "slide-up": "slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        shimmer: "shimmer 1.5s infinite",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { transform: "translateY(16px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      boxShadow: {
        glass: "0 8px 32px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255,255,255,0.1)",
        glow: "0 0 20px rgba(99, 102, 241, 0.4)",
        "glow-sm": "0 0 10px rgba(99, 102, 241, 0.25)",
      },
    },
  },
  plugins: [],
};
