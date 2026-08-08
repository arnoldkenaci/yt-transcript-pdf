/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1c1a17",
        paper: "#faf8f5",
        accent: {
          50: "#fef3f0",
          100: "#fde3db",
          400: "#f0805a",
          500: "#e3623a",
          600: "#c74b28",
          700: "#a13a1f",
        },
      },
    },
  },
  plugins: [],
};
