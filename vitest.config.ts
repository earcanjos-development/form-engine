import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["packages/**/*.test.ts", "test/**/*.test.ts"],
    server: { deps: { inline: [/@earcanjos\//] } },
  },
  resolve: { conditions: ["@earcanjos/source", "import", "default"] },
});
