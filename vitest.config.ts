import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      // Printed to the terminal only, so a test run leaves no files behind.
      reporter: ["text", "text-summary"],
      // The backend and logic: every rule, server function and server helper, plus the endpoints outside services call.
      include: ["src/lib/**/*.ts", "src/routes/api/**/*.ts"],
      // Error-page plumbing supplied by the hosting platform is not this project's logic.
      exclude: ["src/lib/lovable-error-reporting.ts", "src/lib/error-capture.ts", "src/lib/error-page.ts"],
      // `npm run test:coverage` fails when any of these drops below 60%.
      thresholds: { statements: 60, branches: 60, functions: 60, lines: 60 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
