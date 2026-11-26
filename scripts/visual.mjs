import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = process.env.SHOT_DIR ?? '/tmp/graphver-shots';
const failures = [];
const errors = [];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

function watch(page) {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
}

try {
  // 1. Error state + line jump
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('flowchart LR\n  A[[[ B\n  C -->');
  await page.waitForSelector('.sheet-error', { timeout: 15000 });
  const errorState = await page.evaluate(() => ({
    heading: document.querySelector('.sheet-error h2')?.textContent ?? null,
    message: document.querySelector('.sheet-error pre')?.textContent ?? null,
    jump: document.querySelector('.sheet-error .link-btn')?.textContent ?? null,
  }));
  if (errorState.heading !== 'This could not be drawn') failures.push('error state heading was missing');
  if (!errorState.message?.toLowerCase().includes('parse error')) failures.push('error message did not explain the parse failure');
  if (!errorState.jump) failures.push('error state had no line jump');
  await page.screenshot({ path: `${OUT}/30-error.png` });
  if (errorState.jump) {
    await page.click('.sheet-error .link-btn');
    await page.waitForTimeout(300);
  }
  await page.close();

  // 2. Empty state
  const empty = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(empty);
  await empty.goto(BASE, { waitUntil: 'networkidle' });
  await empty.waitForSelector('.sheet-canvas svg');
  await empty.click('.monaco-editor');
  await empty.keyboard.press('Control+A');
  await empty.keyboard.press('Backspace');
  await empty.waitForSelector('.sheet-empty h2', { timeout: 15000 });
  const emptyState = (await empty.textContent('.sheet-empty h2'))?.trim();
  if (emptyState !== 'Nothing to draw yet') failures.push('empty state heading was missing');
  await empty.screenshot({ path: `${OUT}/31-empty.png` });
  await empty.close();

  // 3. Mobile layout
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
  watch(mobile);
  await mobile.goto(BASE, { waitUntil: 'networkidle' });
  await mobile.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await mobile.waitForTimeout(600);
  await mobile.screenshot({ path: `${OUT}/32-mobile.png` });
  const mobileOverflow = await mobile.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (mobileOverflow.scrollWidth > mobileOverflow.clientWidth) {
    failures.push(`mobile layout overflows by ${mobileOverflow.scrollWidth - mobileOverflow.clientWidth}px`);
  }
  await mobile.close();

  if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);

  console.log(JSON.stringify({ errorState, emptyState, mobileOverflow, errors, failures }, null, 1));
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.exitCode = 1;
}
