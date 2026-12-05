import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = process.env.SHOT_DIR ?? '/tmp/graphver-shots';

const FORMATS = [
  'PlantUML',
  'Mermaid',
  'Graphviz',
  'JSON',
  'YAML',
  'TOML',
  'XML',
  'CSV',
  'SQL',
  'DBML',
  'Markdown',
  'Code',
];

const failures = [];
const consoleErrors = [];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await mkdir(OUT, { recursive: true });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 30000 });
  // The Library opens by itself on a first run; close it before using the bench.
  const closeLibrary = async () => {
    const close = page.locator('.library button[aria-label="Close the library"]');
    if (await close.isVisible().catch(() => false)) {
      await close.click();
      await page.waitForTimeout(150);
    }
  };
  await closeLibrary();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/01-mermaid.png` });

  const results = [];

  for (const [index, label] of FORMATS.entries()) {
    await page.click('.fmt-button');
    await page.locator('.menu-item', { hasText: label }).first().click();

    if (label === 'PlantUML') {
      const consent = page.locator('#remote-title');
      if (await consent.isVisible().catch(() => false)) {
        await page.getByRole('button', { name: 'Send diagram' }).click();
      }
    }

    const slug = label.toLowerCase();
    try {
      await page.waitForFunction(
        (expected) => {
          const block = document.querySelector('.titleblock')?.textContent?.toLowerCase() ?? '';
          const stale = document.querySelector('.sheet')?.getAttribute('data-stale') === 'true';
          return block.includes(expected) && !stale;
        },
        slug,
        { timeout: 45000 },
      );
      await page.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 45000 });
      await page.waitForTimeout(450);
    } catch {
      failures.push(`${label}: render did not settle`);
    }

    const info = await page.evaluate(() => ({
      block: document.querySelector('.titleblock')?.textContent ?? '',
      error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
      detect: document.querySelector('.detect-chip')?.textContent ?? null,
      saved: document.querySelector('.pane-head .save-state')?.textContent ?? '',
    }));

    if (info.error) failures.push(`${label}: ${info.error.split('\n')[0].slice(0, 160)}`);
    results.push({ label, block: info.block, error: info.error });

    await page.screenshot({ path: `${OUT}/${String(index + 2).padStart(2, '0')}-${slug}.png` });
  }

  // Light bench
  await page.click('[aria-label="Switch to the light bench"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/20-light.png` });
  await page.click('[aria-label="Switch to the dark bench"]');
  await page.waitForTimeout(300);

  // Share link
  await page.click('text=Share');
  await page.waitForSelector('#share-link', { timeout: 15000 });
  await page.waitForFunction(() => {
    const input = document.querySelector('#share-link');
    return input && input.value.startsWith('http');
  }, { timeout: 15000 });
  const shareUrl = await page.inputValue('#share-link');
  const embed = await page.inputValue('#share-embed');
  if (!shareUrl.includes('#d=')) failures.push('share link has no payload');
  if (!embed.includes('<iframe')) failures.push('embed code is missing');
  await page.screenshot({ path: `${OUT}/21-share.png` });
  await page.keyboard.press('Escape');

  // Save, then reload and confirm it persisted
  await page.getByRole('button', { name: 'Library' }).click();
  await page.waitForSelector('.library', { timeout: 5000 });
  await page.fill('input[aria-label="Diagram name"]', 'Storefront schema');
  await page.click('button[aria-label="Save diagram"]');
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 30000 });
  await page.getByRole('button', { name: 'Library' }).click();
  await page.waitForSelector('.library', { timeout: 5000 });
  await page.waitForTimeout(300);
  const savedCount = await page.locator('.lib-item[data-kind="saved"]').count();
  if (savedCount === 0) failures.push('saved diagram did not survive a reload');
  await page.screenshot({ path: `${OUT}/22-saved.png` });

  // Open the saved doc
  if (savedCount > 0) {
    await page.locator('.lib-item[data-kind="saved"] .lib-main').first().click();
    await page.waitForTimeout(400);
    // A reload can restore a recovery draft that the save never overwrote, so
    // opening the saved drawing asks before replacing it.
    const replace = page.locator('#replace-title');
    if (await replace.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Discard and open' }).click();
      await page.waitForTimeout(600);
    }
    await page.waitForTimeout(500);
  }

  const finalState = await page.evaluate(() => ({
    title: document.title,
    block: document.querySelector('.titleblock')?.textContent ?? '',
    error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
    status: document.querySelector('.plate')?.textContent ?? '',
  }));

  console.log(
    JSON.stringify(
      {
        results,
        shareUrlLength: shareUrl.length,
        shareUrlStart: shareUrl.slice(0, 60),
        embedStart: embed.slice(0, 80),
        savedCount,
        finalState,
        problems: failures,
        consoleErrors: consoleErrors.slice(0, 10),
      },
      null,
      1,
    ),
  );
} finally {
  await browser.close();
}

if (failures.length > 0 || consoleErrors.length > 0) {
  process.exitCode = 1;
}
