import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const OUT = '/tmp/graphver-shots';
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();

// 1. Error state + line jump
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
await page.click('.monaco-editor');
await page.keyboard.press('Control+A');
await page.keyboard.type('flowchart LR\n  A[[[ B\n  C -->');
await page.waitForTimeout(1600);
const errorState = await page.evaluate(() => ({
  heading: document.querySelector('.sheet-error h2')?.textContent ?? null,
  message: document.querySelector('.sheet-error pre')?.textContent ?? null,
  jump: document.querySelector('.sheet-error .link-btn')?.textContent ?? null,
}));
await page.screenshot({ path: `${OUT}/30-error.png` });
if (errorState.jump) {
  await page.click('.sheet-error .link-btn');
  await page.waitForTimeout(300);
}
await page.close();

// 2. Empty state
const empty = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
await empty.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await empty.waitForSelector('.sheet-canvas svg');
await empty.click('.monaco-editor');
await empty.keyboard.press('Control+A');
await empty.keyboard.press('Backspace');
await empty.waitForTimeout(1200);
await empty.screenshot({ path: `${OUT}/31-empty.png` });
await empty.close();

// 3. Mobile layout
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await mobile.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(1800);
await mobile.screenshot({ path: `${OUT}/32-mobile.png` });
const mobileOverflow = await mobile.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
await mobile.close();

await browser.close();
console.log(JSON.stringify({ errorState, mobileOverflow }, null, 1));
