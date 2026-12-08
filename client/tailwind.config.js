/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111014",
        plum: "#a66bff",
        coral: "#ff7d67",
        mint: "#8ce1c3"
      },
      fontFamily: {
        display: ["Manrope", "sans-serif"]
      },
      boxShadow: {
        glow: "0 0 70px rgba(166, 107, 255, .16)"
      }
    }
  },
  plugins: []
};
