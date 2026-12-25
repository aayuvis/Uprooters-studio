import { defineConfig } from "@playwright/test";
// The tool, served under its real sub-path. The videos come from the live app, as they do for the owner.
export default defineConfig({
  testDir: "tests", fullyParallel: true, use: { baseURL: "http://localhost:3188", trace: "off", permissions: ["camera", "microphone"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: { command: "node tests/serve.mjs", url: "http://localhost:3188/Uprooters-studio/", reuseExistingServer: false },
});
