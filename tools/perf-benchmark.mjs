import { chromium, firefox, webkit } from "@playwright/test";

const URL = process.env.LH_PERF_URL || "http://localhost:5173/projects";

async function measurePage(browserType, browserName) {
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  const metrics: Record<string, number> = {};

  page.on("console", (msg) => {
    if (msg.type() === "log" && msg.text().startsWith("PERF:")) {
      const [, name, value] = msg.text().split(":");
      metrics[name.trim()] = parseFloat(value.trim());
    }
  });

  const start = process.hrtime.bigint();
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  const domContentLoadedMs = Number(process.hrtime.bigint() - start) / 1_000_000;

  const titleStart = process.hrtime.bigint();
  await page.waitForSelector('text=/LayoutHero/i');
  const firstVisibleTextMs = Number(process.hrtime.bigint() - titleStart) / 1_000_000;

  const navStart = process.hrtime.bigint();
  await page.getByRole("link", { name: "Design" }).click();
  await page.waitForURL(/.*\/design/);
  const stageNavMs = Number(process.hrtime.bigint() - navStart) / 1_000_000;

  await browser.close();

  return {
    browser: browserName,
    domContentLoadedMs: Math.round(domContentLoadedMs * 100) / 100,
    firstVisibleTextMs: Math.round(firstVisibleTextMs * 100) / 100,
    stageNavMs: Math.round(stageNavMs * 100) / 100,
    additionalMetrics: metrics,
  };
}

async function main() {
  const results = [];
  for (const [name, bt] of [
    ["chromium", chromium],
    ["firefox", firefox],
    ["webkit", webkit],
  ]) {
    try {
      results.push(await measurePage(bt, name));
    } catch (err) {
      results.push({ browser: name, error: err.message });
    }
  }
  console.log(JSON.stringify({ measuredAt: new Date().toISOString(), url: URL, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
