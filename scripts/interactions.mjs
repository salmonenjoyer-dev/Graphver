import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = '/tmp/graphver-shots';
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ acceptDownloads: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });

/* ---- format detection ---- */
await page.click('.monaco-editor');
await page.keyboard.press('Control+A');
await page.keyboard.type('{\n  "service": "billing",\n  "flags": { "retries": 3 }\n}');
await page.waitForTimeout(1200);
const chip = await page.textContent('.detect-chip').catch(() => null);
if (chip) {
  await page.click('.detect-chip');
  await page.waitForTimeout(1000);
}
const detected = await page.evaluate(() => ({
  format: document.querySelector('.fmt-button')?.textContent ?? '',
  block: document.querySelector('.sheet-titleblock')?.textContent ?? '',
}));

/* ---- exports ---- */
const svgDownload = page.waitForEvent('download', { timeout: 15000 });
await page.click('button[title="Download SVG"]');
const svgFile = await svgDownload;

const pngDownload = page.waitForEvent('download', { timeout: 20000 });
await page.click('button[title="Download PNG"]');
const pngFile = await pngDownload;

/* ---- share link round trip ---- */
await page.click('text=Share');
await page.waitForFunction(() => {
  const input = document.querySelector('#share-link');
  return input && input.value.startsWith('http');
}, { timeout: 15000 });
const shareUrl = await page.inputValue('#share-link');
await page.keyboard.press('Escape');

const shared = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await shared.goto(shareUrl, { waitUntil: 'networkidle' });
await shared.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 30000 });
await shared.waitForTimeout(900);
const restored = await shared.evaluate(() => ({
  format: document.querySelector('.fmt-button')?.textContent ?? '',
  block: document.querySelector('.sheet-titleblock')?.textContent ?? '',
  code: document.querySelector('.monaco-editor')?.textContent?.includes('billing') ?? false,
}));
await shared.screenshot({ path: `${OUT}/41-shared.png` });
await shared.close();

/* ---- keyboard ---- */
await page.click('.monaco-editor');
await page.keyboard.press('Control+B');
await page.waitForTimeout(250);
const sidebarHidden = await page.evaluate(() => !document.querySelector('.sidebar'));
await page.keyboard.press('Control+B');
await page.waitForTimeout(250);
const sidebarShown = await page.evaluate(() => Boolean(document.querySelector('.sidebar')));

await browser.close();
console.log(
  JSON.stringify(
    {
      chip,
      detected,
      svg: svgFile.suggestedFilename(),
      png: pngFile.suggestedFilename(),
      shareUrlLength: shareUrl.length,
      restored,
      sidebarHidden,
      sidebarShown,
      errors,
    },
    null,
    1,
  ),
);
