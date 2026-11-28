import { chromium } from 'playwright';

const BASE = process.env.MOCK_URL ?? 'http://127.0.0.1:5199/';
const browser = await chromium.launch();

const shots = [
  { name: 'bench-dark', query: '?theme=dark', width: 1680, height: 1050 },
  { name: 'bench-light', query: '?theme=light', width: 1680, height: 1050 },
  { name: 'library', query: '?theme=dark&panel=library', width: 1440, height: 900 },
  { name: 'narrow', query: '?theme=dark', width: 430, height: 932 },
];

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(`[${shot.name}]`, msg.text());
  });
  page.on('pageerror', (err) => console.error(`[${shot.name}] pageerror`, err.message));
  await page.goto(`${BASE}${shot.query}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__mockReady === true, null, { timeout: 30000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: `design/frontend-v2/shots/${shot.name}.png` });
  await context.close();
  console.log(`shot ${shot.name}`);
}

await browser.close();
