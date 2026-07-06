import { chromium } from "@playwright/test";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const appUrl = process.env.APP_URL ?? "http://127.0.0.1:3000";
const testUrl = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

const browser = await chromium.launch({
  executablePath: edgePath,
  headless: true,
});

const page = await browser.newPage();
const logs = [];

await page.addInitScript(() => {
  window.showSaveFilePicker = async () => ({
    createWritable: async () => ({
      write: async () => {},
      close: async () => {},
    }),
  });
});

page.on("console", (message) => {
  if (message.type() === "error") {
    logs.push(`console:${message.text()}`);
  }
});
page.on("pageerror", (error) => {
  logs.push(`pageerror:${error.message}`);
});
page.on("requestfailed", (request) => {
  logs.push(`requestfailed:${request.method()} ${request.url()} ${request.failure()?.errorText}`);
});
page.on("response", (response) => {
  if (response.status() >= 400) {
    logs.push(`response:${response.status()} ${response.url()}`);
  }
});

try {
  await page.goto(appUrl, { waitUntil: "networkidle" });
  await page.getByLabel("Video URL").fill(testUrl);
  await page.getByRole("button", { name: "Analyze" }).click();

  await page.getByText("Me at the zoo", { exact: false }).waitFor({ timeout: 90_000 });
  await page.getByRole("button", { name: "Best video" }).waitFor({ timeout: 10_000 });

  await page.getByRole("button", { name: "Download", exact: true }).click();
  await page
    .locator("body")
    .filter({ hasText: /Downloading|Processing|Completed|Preparing/i })
    .waitFor({ timeout: 30_000 });
  await page.getByRole("link", { name: "Download file" }).waitFor({ timeout: 120_000 });

  const statusText = await page.locator("body").innerText();
  if (!statusText.includes("Completed")) {
    throw new Error("Download finished link appeared, but Completed status was not visible.");
  }

  console.log("SMOKE_E2E_OK");
} finally {
  await browser.close();
}

if (logs.length > 0) {
  console.log("Browser diagnostics:");
  for (const log of logs) {
    console.log(log);
  }
}
