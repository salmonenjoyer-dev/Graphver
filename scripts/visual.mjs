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

/** A touch-only page with clipboard access, the way a phone meets the studio. */
async function openTouchPage(width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const page = await context.newPage();
  watch(page);
  return { context, page };
}

function touchSource(width) {
  return `flowchart LR\n  phone${width}[Touch ${width}] --> sheet[Drawing]`;
}

/** Does the drawing currently show this label? Renderers put it in the shadow SVG. */
function drawingHas(page, label) {
  return page.waitForFunction(
    (text) =>
      document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent?.includes(text) ?? false,
    label,
    { timeout: 20000 },
  );
}

function sheetOverflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
}

/**
 * A finger-only user edits the source, sees it drawn and saves it, at each
 * phone width. The native textarea is the supported editor here.
 */
async function checkNarrowEditing(width) {
  const report = { width, font: null, textarea: null, drawing: null, zoom: null, saved: null };
  const { context, page } = await openTouchPage(width);
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    await page.waitForTimeout(300);

    if ((await page.locator('.monaco-editor').count()) !== 0) {
      failures.push(`${width}px: Monaco mounted on a touch screen by default`);
    }
    const write = page.getByRole('button', { name: 'Write', exact: true });
    const draw = page.getByRole('button', { name: 'Draw', exact: true });
    await expectTarget(page, 'write switch', write, width);
    await expectTarget(page, 'draw switch', draw, width);
    if ((await draw.getAttribute('aria-pressed')) !== 'true') {
      failures.push(`${width}px: the drawing was not the starting view`);
    }

    // The drawing is already on screen instead of below a tall editor.
    const bench = await page.locator('.bench').boundingBox();
    const firstDraw = await page.locator('.draw').boundingBox();
    report.drawing = dimensions(firstDraw);
    if (firstDraw && bench && firstDraw.height < bench.height * 0.8) {
      failures.push(
        `${width}px: the drawing got ${Math.round(firstDraw.height)} of ${Math.round(bench.height)}px of bench`,
      );
    }
    const firstSheet = await page.locator('.sheet-canvas svg').boundingBox();
    if (!firstSheet) failures.push(`${width}px: the drawing was not visible at rest`);
    else if (firstSheet.y + firstSheet.height > 844) failures.push(`${width}px: the drawing sat below the fold`);
    if ((await page.locator('.fmt-button').isVisible()) === false) {
      failures.push(`${width}px: changing format was not reachable from the drawing`);
    }

    // Write view: a labelled native textarea, not a canvas, with the caret in it.
    await write.tap();
    await page.waitForTimeout(300);
    const source = page.locator('.plain-source');
    if (!(await source.isVisible())) failures.push(`${width}px: tapping Write did not show the source`);
    const sourceBox = await expectTarget(page, 'source textarea', source, width);
    report.textarea = dimensions(sourceBox);
    if ((await page.getByRole('textbox', { name: 'Source', exact: true }).count()) !== 1) {
      failures.push(`${width}px: the native editor had no Source label`);
    }
    const font = await source.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    report.font = font;
    if (!(font >= 16)) {
      failures.push(`${width}px: the native editor text is ${font}px, small enough for iOS to zoom the page on focus`);
    }
    if (!(await page.evaluate(() => document.activeElement?.classList.contains('plain-source')))) {
      failures.push(`${width}px: tapping Write did not put the caret in the editor`);
    }

    // Selection, paste and undo are the browser's own, so they work with a finger.
    const starter = await source.inputValue();
    const text = touchSource(width);
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await source.focus();
    await page.keyboard.press('Control+A');
    if (!(await source.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length))) {
      failures.push(`${width}px: the native editor did not select all its text`);
    }
    await page.keyboard.press('Control+V');
    if ((await source.inputValue()) !== text) failures.push(`${width}px: paste did not reach the native editor`);
    await page.keyboard.press('Control+Z');
    if ((await source.inputValue()) !== starter) failures.push(`${width}px: undo did not restore the previous source`);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Control+V');
    if ((await source.inputValue()) !== text) failures.push(`${width}px: the source did not survive undo and paste`);

    // Text zoom: pinch to 200% and keep typing.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    await page.waitForTimeout(200);
    const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1);
    await page.keyboard.press('Control+End');
    await page.keyboard.type('X');
    const typedZoomed = (await source.inputValue()).endsWith('X');
    await page.keyboard.press('Backspace');
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    report.zoom = { scale, typed: typedZoomed };
    if (scale < 2) failures.push(`${width}px: the page could not zoom its text to 200%`);
    if (!typedZoomed) failures.push(`${width}px: typing stopped working at 200% zoom`);
    if ((await source.inputValue()) !== text) failures.push(`${width}px: typing at 200% zoom damaged the source`);

    await page.screenshot({ path: `${OUT}/34-touch-write-${width}.png` });

    // Switch to the drawing: it fills the bench and shows what was typed.
    await draw.tap();
    await page.waitForTimeout(250);
    if (await source.isVisible()) failures.push(`${width}px: the editor stayed on screen over the drawing`);
    await drawingHas(page, `Touch ${width}`);
    const drawAgain = await page.locator('.draw').boundingBox();
    if (drawAgain && bench && drawAgain.height < bench.height * 0.8) {
      failures.push(
        `${width}px: after switching, the drawing got ${Math.round(drawAgain.height)} of ${Math.round(bench.height)}px`,
      );
    }
    if (!(await page.evaluate(() => window.scrollY === 0))) {
      failures.push(`${width}px: switching to the drawing scrolled the page`);
    }
    const drawingOverflow = await sheetOverflow(page);
    if (drawingOverflow.scrollWidth > drawingOverflow.clientWidth) {
      failures.push(`${width}px: the drawing view scrolled horizontally`);
    }
    await page.screenshot({ path: `${OUT}/35-touch-draw-${width}.png` });

    // Save from the drawing view, without a hardware keyboard.
    await page.getByRole('button', { name: /^Library/ }).tap();
    await page.waitForSelector('.library', { timeout: 5000 });
    await page.getByLabel('Diagram name').fill(`Touch ${width}`);
    await page.getByRole('button', { name: 'Save diagram' }).tap();
    await page.waitForFunction(
      (name) =>
        Array.from(document.querySelectorAll('.lib-item[data-kind="saved"] .lib-title')).some(
          (item) => item.textContent === name,
        ),
      `Touch ${width}`,
      { timeout: 10000 },
    );
    report.saved = (await page.locator('.lib-item[data-kind="saved"] .lib-title').first().textContent())?.trim() ?? null;
    await page.locator('.library button[aria-label="Close the library"]').tap();
    await page.waitForTimeout(250);
    await write.tap();
    await page.waitForTimeout(250);
    if ((await page.locator('.save-state').textContent())?.trim() !== 'Saved') {
      failures.push(`${width}px: saving did not settle the save state`);
    }
    return report;
  } catch (cause) {
    failures.push(`${width}px: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

/** A touch tablet wider than a phone still gets the native editor, not Monaco. */
async function checkCoarsePointerFallback() {
  const report = {};
  const cases = [
    {
      name: 'touch tablet',
      options: { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
      plain: true,
    },
    {
      name: 'narrow mouse',
      options: { viewport: { width: 768, height: 1024 } },
      plain: false,
    },
  ];
  for (const item of cases) {
    const context = await browser.newContext(item.options);
    const page = await context.newPage();
    watch(page);
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
      await closeLibrary(page);
      const state = await page.evaluate(() => {
        const viewSwitch = document.querySelector('.view-switch');
        return {
          coarse: matchMedia('(pointer: coarse)').matches,
          monaco: document.querySelectorAll('.monaco-editor').length,
          plain: document.querySelectorAll('.plain-source').length,
          viewSwitch: Boolean(viewSwitch) && getComputedStyle(viewSwitch).display !== 'none',
          sourceVisible: getComputedStyle(document.querySelector('.source')).display !== 'none',
        };
      });
      report[item.name] = state;
      if (item.plain && (state.monaco !== 0 || state.plain !== 1)) {
        failures.push(`touch tablet: expected the native editor, found ${state.monaco} Monaco and ${state.plain} plain`);
      }
      if (!item.plain && (state.monaco !== 1 || state.plain !== 0)) {
        failures.push(`narrow mouse: expected Monaco, found ${state.monaco} Monaco and ${state.plain} plain`);
      }
      if (state.viewSwitch) failures.push(`${item.name}: the phone view switch appeared above 480px`);
      if (!state.sourceVisible) failures.push(`${item.name}: the stacked bench hid the source`);
    } catch (cause) {
      failures.push(`${item.name}: ${String(cause.message ?? cause).split('\n')[0]}`);
    } finally {
      await page.close();
      await context.close();
    }
  }
  return report;
}

/** Draft recovery must survive a reload after switching editors. */
async function checkNarrowRecovery(width) {
  const report = { width, note: null };
  const { context, page } = await openTouchPage(width);
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    await page.getByRole('button', { name: 'Write', exact: true }).tap();
    await page.waitForTimeout(250);

    const text = `flowchart LR\n  recovered${width}[Recovered ${width}] --> sheet[Drawing]`;
    await page.locator('.plain-source').fill(text);
    // The recovery write is debounced; give it time before moving editors.
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Monaco', exact: true }).tap();
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Plain', exact: true }).tap();
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.recovery-note', { timeout: 10000 });
    report.note = (await page.locator('.recovery-note').textContent())?.trim() ?? '';
    if (!/Recovered unsaved changes/.test(report.note)) {
      failures.push(`${width}px: the draft was not reported as recovered`);
    }
    await page.getByRole('button', { name: 'Write', exact: true }).tap();
    await page.waitForTimeout(250);
    if ((await page.locator('.plain-source').inputValue()) !== text) {
      failures.push(`${width}px: the draft did not come back after switching editors and reloading`);
    }
    await page.getByRole('button', { name: 'Draw', exact: true }).tap();
    await drawingHas(page, `Recovered ${width}`);
    return report;
  } catch (cause) {
    failures.push(`${width}px recovery: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

/** The desktop-class editor stays the desktop default, and swapping keeps source and caret. */
async function checkEditorModeSwitch() {
  const report = {};
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(page);
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    if ((await page.locator('.monaco-editor').count()) !== 1) failures.push('desktop: Monaco was not the default editor');
    if (await page.locator('.view-switch').isVisible()) {
      failures.push('desktop: the phone view switch appeared on the wide bench');
    }

    const plate = async () => (await page.locator('.plate-item').first().textContent())?.trim() ?? '';
    await page.click('.monaco-editor');
    await page.keyboard.press('Control+End');
    const monacoCaret = await plate();

    await page.getByRole('button', { name: 'Plain', exact: true }).click();
    await page.waitForTimeout(300);
    const plain = page.locator('.plain-source');
    if (!(await plain.isVisible())) failures.push('desktop: choosing Plain did not show the native editor');
    if ((await page.locator('.monaco-editor').count()) !== 0) {
      failures.push('desktop: Monaco stayed mounted after choosing Plain');
    }
    const caretCarried = await plain.evaluate((el) => el.selectionStart === el.value.length && el.value.length > 0);
    const plainCaret = await plate();
    report.toPlain = { monacoCaret, plainCaret, caretCarried };
    if (!caretCarried) failures.push('desktop: the caret did not carry over from Monaco to the native editor');
    if (monacoCaret !== plainCaret) {
      failures.push(`desktop: the caret moved from ${monacoCaret} to ${plainCaret} switching to Plain`);
    }

    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('touch ');
    const typedCaret = await plate();
    if (!(await plain.inputValue()).includes('touch ')) {
      failures.push('desktop: typing in the native editor did not reach the source');
    }

    await page.getByRole('button', { name: 'Monaco', exact: true }).click();
    await page.waitForTimeout(900);
    if ((await page.locator('.monaco-editor').count()) !== 1) failures.push('desktop: choosing Monaco did not mount it');
    const restoredCaret = await plate();
    report.toMonaco = { typedCaret, restoredCaret };
    if (typedCaret !== restoredCaret) {
      failures.push(`desktop: the caret moved from ${typedCaret} to ${restoredCaret} switching back to Monaco`);
    }

    await page.getByRole('button', { name: 'Plain', exact: true }).click();
    await page.waitForTimeout(300);
    if (!(await plain.inputValue()).includes('touch ')) failures.push('desktop: switching editors lost the edit');
    return report;
  } catch (cause) {
    failures.push(`desktop editor switch: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
  }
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

  // 4. Narrow editing: a finger-only user writes, switches to the drawing and saves.
  const editing = [];
  for (const width of [320, 390, 430]) {
    editing.push(await checkNarrowEditing(width));
  }
  const recovery = await checkNarrowRecovery(390);
  const coarsePointer = await checkCoarsePointerFallback();

  // 5. Desktop editor switch: Monaco stays the default and the caret follows.
  const editorSwitch = await checkEditorModeSwitch();

  if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);

  console.log(
    JSON.stringify(
      { errorState, emptyState, narrow, editing, recovery, coarsePointer, editorSwitch, errors, failures },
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
