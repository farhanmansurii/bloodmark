import { defineConfig, devices, webkit } from "@playwright/test";

const projects = [
  { name: "chromium", use: devices["Desktop Chrome"] },
  { name: "firefox", use: devices["Desktop Firefox"] },
];
// WebKit, the engine of Safari, needs libraries that not every Linux has.
try {
  await (await webkit.launch()).close();
  projects.push({ name: "webkit", use: devices["Desktop Safari"] });
} catch {
  if (!process.env.TEST_WORKER_INDEX) console.log("NOT TESTED: WebKit (Safari). It does not start on this computer.");
}

export default defineConfig({
  testMatch: ["packages/*/browser/*.spec.ts", "demo/browser/*.spec.ts"],
  outputDir: "node_modules/.cache/playwright",
  workers: Number(process.env.WORKERS ?? 1),
  reporter: "list",
  projects,
});
