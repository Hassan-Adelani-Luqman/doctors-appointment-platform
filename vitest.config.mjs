import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: root }],
  },
  test: {
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup.js"],
    globalSetup: ["tests/global-setup.js"],
    // The tests share one database, so test files run one at a time
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
    // The suite empties every table: it only ever runs against
    // TEST_DATABASE_URL, never the app's DATABASE_URL
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "" },
  },
});
