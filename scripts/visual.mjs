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

async function closeLibrary(page) {
  const close = page.locator('.library button[aria-label="Close the library"]');
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await page.waitForTimeout(150);
  }
}

function dimensions(box) {
  return box ? { width: Math.round(box.width), height: Math.round(box.height) } : null;
}

/** Every primary action is a touch target: visible, and at least 24x24 CSS px. */
async function expectTarget(page, name, locator, width) {
  const count = await locator.count();
  if (count !== 1) {
    failures.push(`${width}px: expected one ${name} target, found ${count}`);
    return null;
  }
  if (!(await locator.isVisible())) {
    failures.push(`${width}px: ${name} is not visible`);
    return null;
  }
  const box = await locator.boundingBox();
  const size = dimensions(box);
  if (!box || box.width < 24 || box.height < 24) {
    failures.push(`${width}px: ${name} target is ${size?.width ?? '?'}x${size?.height ?? '?'}, below the 24x24 minimum`);
  }
  return box;
}

function fitsHorizontally(box, width) {
  return Boolean(box) && box.x >= -1 && box.x + box.width <= width + 1;
}

/** Parse one narrow viewport the way a touch-only user meets it. */
async function checkNarrowActions(width) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  watch(page);
  const report = { width, bounds: {}, overflow: null, share: null, theme: null };
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    await page.waitForTimeout(500);

    report.overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
    }));
    if (report.overflow.scrollWidth > report.overflow.clientWidth) {
      failures.push(`${width}px: page scrolls horizontally by ${report.overflow.scrollWidth - report.overflow.clientWidth}px`);
    }
    if (report.overflow.scrollHeight > report.overflow.clientHeight) {
      failures.push(`${width}px: page scrolls vertically by ${report.overflow.scrollHeight - report.overflow.clientHeight}px`);
    }

    await page.screenshot({ path: `${OUT}/32-mobile-${width}.png` });

    const targets = {
      format: page.locator('.fmt-button'),
      share: page.getByRole('button', { name: /^Share/ }),
      export: page.getByRole('button', { name: /^Export/ }),
      library: page.getByRole('button', { name: /^Library/ }),
      theme: page.getByRole('button', { name: /bench/i }),
      settings: page.getByRole('button', { name: 'Settings', exact: true }),
    };

    for (const [name, target] of Object.entries(targets)) {
      const box = await expectTarget(page, name, target, width);
      if (box) report.bounds[name] = dimensions(box);
    }

    // Share must work with a finger alone: tap, wait for the link, close.
    if ((await targets.share.count()) === 1 && (await targets.share.isVisible())) {
      await targets.share.tap();
      await page.waitForSelector('#share-link', { timeout: 15000 });
      await page.waitForFunction(
        () => {
          const input = document.querySelector('#share-link');
          return input instanceof HTMLInputElement && input.value.startsWith('http');
        },
        { timeout: 15000 },
      );
      const dialogBox = await page.getByRole('dialog').boundingBox();
      const link = await page.inputValue('#share-link');
      report.share = { dialog: dimensions(dialogBox), link: link.slice(0, 48) };
      if (!fitsHorizontally(dialogBox, width)) failures.push(`${width}px: share dialog left the viewport`);
      const copy = page.getByRole('button', { name: 'Copy', exact: true }).first();
      const copyBox = await expectTarget(page, 'share copy', copy, width);
      if (copyBox) report.bounds['share-copy'] = dimensions(copyBox);
      if (width === 320) await page.screenshot({ path: `${OUT}/33-share-320.png` });
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      await page.waitForSelector('#share-link', { state: 'detached', timeout: 5000 });
    }

    await targets.format.tap();
    const formatSheet = page.locator('.format-sheet');
    await formatSheet.waitFor({ state: 'visible', timeout: 5000 });
    const formatBox = await formatSheet.boundingBox();
    if (!fitsHorizontally(formatBox, width)) failures.push(`${width}px: format sheet left the viewport`);
    await targets.format.tap();

    await targets.export.tap();
    const exportMenu = page.locator('.export-menu');
    await exportMenu.waitFor({ state: 'visible', timeout: 5000 });
    const exportBox = await exportMenu.boundingBox();
    report.exportMenu = dimensions(exportBox);
    if (!fitsHorizontally(exportBox, width)) {
      failures.push(`${width}px: export menu left the viewport (x ${Math.round(exportBox?.x ?? -1)})`);
    }
    await targets.export.tap();

    await targets.library.tap();
    await page.waitForSelector('.library', { timeout: 5000 });
    const saveBox = await expectTarget(page, 'save', page.getByRole('button', { name: 'Save diagram' }), width);
    if (saveBox) report.bounds.save = dimensions(saveBox);
    await page.locator('.library button[aria-label="Close the library"]').tap();

    await targets.settings.tap();
    await page.waitForSelector('#settings-title', { timeout: 5000 });
    await page.getByRole('button', { name: 'Done', exact: true }).tap();
    await page.waitForSelector('#settings-title', { state: 'detached', timeout: 5000 });

    const themeBefore = await page.evaluate(() => document.documentElement.dataset.theme);
    await targets.theme.tap();
    await page.waitForTimeout(150);
    const themeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
    report.theme = { before: themeBefore, after: themeAfter };
    if (themeBefore === themeAfter) failures.push(`${width}px: theme toggle did not respond to a tap`);
    await targets.theme.tap();
  } catch (cause) {
    failures.push(`${width}px: ${String(cause.message ?? cause).split('\n')[0]}`);
  } finally {
    await page.close();
  }
  return report;
}

try {
  // 1. Error state + line jump
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await closeLibrary(page);
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('flowchart LR\n  A[[[ B\n  C -->');
  await page.waitForSelector('.sheet-error', { timeout: 15000 });
  const errorState = await page.evaluate(() => ({
    heading: document.querySelector('.sheet-error h2')?.textContent ?? null,
    message: document.querySelector('.sheet-error-detail')?.textContent ?? null,
    quote: document.querySelector('.sheet-error-quote')?.textContent ?? null,
    jump: document.querySelector('.sheet-error .link-btn')?.textContent ?? null,
  }));
  if (!errorState.heading || !/broke the drawing|could not be drawn/i.test(errorState.heading)) {
    failures.push(`error state heading was missing (was ${errorState.heading})`);
  }
  if (!errorState.message?.toLowerCase().includes('parse error')) failures.push('error message did not explain the parse failure');
  if (!errorState.quote) failures.push('error state did not quote the failing line');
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
  await closeLibrary(empty);
  await empty.click('.monaco-editor');
  await empty.keyboard.press('Control+A');
  await empty.keyboard.press('Backspace');
  await empty.waitForSelector('.sheet-empty h2', { timeout: 15000 });
  const emptyState = (await empty.textContent('.sheet-empty h2'))?.trim();
  if (emptyState !== 'The sheet is blank.') failures.push(`empty state heading was missing (was ${emptyState})`);
  await empty.screenshot({ path: `${OUT}/31-empty.png` });
  await empty.close();

  // 3. Narrow layouts: every primary action stays a touch target.
  const narrow = [];
  for (const width of [320, 390, 430]) {
    narrow.push(await checkNarrowActions(width));
  }

  if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);

  console.log(JSON.stringify({ errorState, emptyState, narrow, errors, failures }, null, 1));
} finally {
  await browser.close();
}

if (failures.length > 0) {
  process.exitCode = 1;
}
