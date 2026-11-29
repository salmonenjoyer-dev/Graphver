import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = process.env.SHOT_DIR ?? '/tmp/graphver-shots';
const JSON_INPUT = '{\n  "service": "billing",\n  "flags": { "retries": 3 }\n}';

const failures = [];
const errors = [];

async function decodeShare(url) {
  const payload = new URL(url).hash.replace(/^#/, '').split('=')[1];
  if (!payload) return null;
  const kind = payload[0];
  const body = payload.slice(1);
  const bytes = Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const stream = new Blob([bytes]).stream();
  const text = await new Response(
    kind === 'd' ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream,
  ).text();
  return JSON.parse(text);
}

async function closeLibrary(page) {
  const close = page.locator('.library button[aria-label="Close the library"]');
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await page.waitForTimeout(150);
  }
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ acceptDownloads: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await closeLibrary(page);

  /* ---- PlantUML remote rendering needs explicit consent ---- */
  await page.click('.fmt-button');
  await page.locator('.menu-item', { hasText: 'PlantUML' }).first().click();
  await page.waitForSelector('#remote-title', { timeout: 10000 });
  const consentHeading = (await page.textContent('#remote-title'))?.trim();
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.waitForSelector('text=This one needs a server', { timeout: 5000 });
  const blockedHeading = (await page.textContent('.sheet-empty h2'))?.trim();

  /* ---- format detection ---- */
  await page.evaluate((value) => navigator.clipboard.writeText(value), JSON_INPUT);
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(1200);
  const chip = await page.textContent('.detect-chip').catch(() => null);
  if (chip) {
    await page.click('.detect-chip');
    await page.waitForTimeout(1000);
  }
  await page.waitForFunction(
    () => document.querySelector('.titleblock')?.textContent?.toLowerCase().includes('json'),
    { timeout: 20000 },
  );
  const detected = await page.evaluate(() => ({
    format: document.querySelector('.fmt-button')?.textContent ?? '',
    block: document.querySelector('.titleblock')?.textContent ?? '',
    error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
  }));
  if (!detected.format.toLowerCase().includes('json')) failures.push(`detected format was "${detected.format}"`);
  if (detected.error) failures.push(`detected document failed to render: ${detected.error.split('\n')[0]}`);
  if (!chip) failures.push('format suggestion chip never appeared');

  /* ---- exports: one menu under Export ---- */
  await page.locator('.export-trigger').click();
  const svgDownload = page.waitForEvent('download', { timeout: 15000 });
  await page.click('button[title="Download SVG"]');
  const svgFile = await svgDownload;

  await page.locator('.export-trigger').click();
  const pngDownload = page.waitForEvent('download', { timeout: 20000 });
  await page.click('button[title="Download PNG"]');
  const pngFile = await pngDownload;
  if (!svgFile.suggestedFilename().endsWith('.svg')) failures.push('SVG export had the wrong filename');
  if (!pngFile.suggestedFilename().endsWith('.png')) failures.push('PNG export had the wrong filename');

  /* ---- share link round trip ---- */
  await page.click('text=Share');
  await page.waitForFunction(() => {
    const input = document.querySelector('#share-link');
    return input && input.value.startsWith('http');
  }, { timeout: 15000 });
  const shareUrl = await page.inputValue('#share-link');
  await page.keyboard.press('Escape');

  let decoded = null;
  try {
    decoded = await decodeShare(shareUrl);
  } catch (error) {
    failures.push(`share payload could not be decoded: ${error.message}`);
  }
  if (!decoded) failures.push('share payload was missing');
  else if (decoded.c !== JSON_INPUT) failures.push('share payload did not contain the edited source');

  const shared = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await shared.goto(shareUrl, { waitUntil: 'networkidle' });
  await shared.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 30000 });
  await shared.waitForTimeout(900);
  await closeLibrary(shared);
  const restored = await shared.evaluate(() => ({
    format: document.querySelector('.fmt-button')?.textContent ?? '',
    block: document.querySelector('.titleblock')?.textContent ?? '',
    error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
    code: document.querySelector('.monaco-editor')?.textContent?.includes('billing') ?? false,
  }));
  if (restored.error) failures.push(`shared link failed to render: ${restored.error.split('\n')[0]}`);
  if (!restored.format.toLowerCase().includes('json')) failures.push('shared link restored the wrong format');
  if (!restored.code) failures.push('shared link restored the wrong source');
  await shared.screenshot({ path: `${OUT}/41-shared.png` });
  await shared.close();

  /* ---- keyboard: Cmd/Ctrl+B opens and closes the Library ---- */
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+B');
  await page.waitForTimeout(250);
  const libraryShown = await page.evaluate(() => Boolean(document.querySelector('.library')));
  await page.keyboard.press('Control+B');
  await page.waitForTimeout(250);
  const libraryHidden = await page.evaluate(() => !document.querySelector('.library'));
  if (!libraryShown || !libraryHidden) failures.push('Ctrl/Cmd+B did not toggle the Library');

  if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);

  console.log(
    JSON.stringify(
      {
        consentHeading,
        blockedHeading,
        chip,
        detected,
        svg: svgFile.suggestedFilename(),
        png: pngFile.suggestedFilename(),
        shareUrlLength: shareUrl.length,
        restored,
        libraryShown,
        libraryHidden,
        errors,
        failures,
      },
      null,
      1,
    ),
  );
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.exitCode = 1;
}
