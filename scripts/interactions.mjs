import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';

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

  /* ---- format listbox: named groups, type-ahead and APG keys ---- */
  const activeLabel = () =>
    page.evaluate(() => document.activeElement?.querySelector?.('.label')?.textContent ?? '');
  await page.focus('.fmt-button');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#format-sheet');
  const formatGroups = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#format-sheet [role="group"]')).map((group) => {
      const label = document.getElementById(group.getAttribute('aria-labelledby') ?? '');
      return {
        name: label?.textContent?.trim() ?? '',
        options: group.querySelectorAll('[role="option"]').length,
        presentationalLabels: group.querySelectorAll('[role="presentation"]').length,
      };
    }),
  );
  if (formatGroups.map((group) => group.name).join(',') !== 'Diagrams,Data,Schemas,Code') {
    failures.push(`format groups were named: ${formatGroups.map((group) => group.name).join(',') || '(none)'}`);
  }
  if (formatGroups.some((group) => group.options === 0)) failures.push('a format group had no options');
  if (formatGroups.some((group) => group.presentationalLabels > 0)) failures.push('format groups still use presentational labels');
  if (formatGroups.reduce((total, group) => total + group.options, 0) !== 12) failures.push('format groups did not expose all 12 options');

  await page.keyboard.type('sql', { delay: 40 });
  const typedFormat = await activeLabel();
  if (typedFormat !== 'SQL') failures.push(`type-ahead "sql" focused "${typedFormat}" instead of SQL`);

  await page.waitForTimeout(700);
  await page.keyboard.press('m');
  const firstM = await activeLabel();
  await page.keyboard.press('m');
  const secondM = await activeLabel();
  await page.keyboard.press('m');
  const thirdM = await activeLabel();
  if (!(firstM.startsWith('M') && secondM.startsWith('M') && firstM !== secondM && thirdM === firstM)) {
    failures.push(`repeated "m" did not cycle the matches: ${firstM} -> ${secondM} -> ${thirdM}`);
  }

  await page.keyboard.press('Home');
  const homeFormat = await activeLabel();
  await page.keyboard.press('End');
  const endFormat = await activeLabel();
  await page.keyboard.press('ArrowDown');
  const wrappedDown = await activeLabel();
  await page.keyboard.press('ArrowUp');
  const wrappedUp = await activeLabel();
  if (homeFormat !== 'PlantUML') failures.push(`Home focused "${homeFormat}" instead of PlantUML`);
  if (endFormat !== 'Code') failures.push(`End focused "${endFormat}" instead of Code`);
  if (wrappedDown !== 'PlantUML') failures.push(`ArrowDown did not wrap to PlantUML: "${wrappedDown}"`);
  if (wrappedUp !== 'Code') failures.push(`ArrowUp did not wrap to Code: "${wrappedUp}"`);

  await page.keyboard.press('Escape');
  const formatEscape = await page.evaluate(() => ({
    closed: !document.querySelector('#format-sheet'),
    restored: Boolean(document.activeElement?.classList.contains('fmt-button')),
  }));
  if (!formatEscape.closed) failures.push('Escape did not close the format sheet');
  if (!formatEscape.restored) failures.push('Escape did not return focus to the format trigger');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#format-sheet');
  await page.keyboard.type('sql', { delay: 40 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#format-sheet'));
  const enteredFormat = await page.evaluate(() => ({
    label: document.querySelector('.fmt-button')?.textContent?.trim() ?? '',
    restored: Boolean(document.activeElement?.classList.contains('fmt-button')),
  }));
  if (!enteredFormat.label.includes('SQL')) failures.push(`Enter chose "${enteredFormat.label}" instead of SQL`);
  if (!enteredFormat.restored) failures.push('Enter did not return focus to the format trigger');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#format-sheet');
  await page.keyboard.type('j', { delay: 40 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !document.querySelector('#format-sheet'));
  const spacedFormat = await page.evaluate(() => ({
    label: document.querySelector('.fmt-button')?.textContent?.trim() ?? '',
    restored: Boolean(document.activeElement?.classList.contains('fmt-button')),
  }));
  if (!spacedFormat.label.includes('JSON')) failures.push(`Space chose "${spacedFormat.label}" instead of JSON`);
  if (!spacedFormat.restored) failures.push('Space did not return focus to the format trigger');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#format-sheet');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  const formatTab = await page.evaluate(() => ({
    closed: !document.querySelector('#format-sheet'),
    leftPicker: !document.activeElement?.closest?.('.fmt-picker'),
  }));
  if (!formatTab.closed) failures.push('Tab did not close the format sheet');
  if (!formatTab.leftPicker) failures.push('Tab left focus inside the format picker');

  /* Changing format re-renders; wait for export to be possible again. */
  await page.waitForFunction(() => document.querySelector('.seam-lamp')?.getAttribute('data-state') === 'idle', { timeout: 20000 });

  /* ---- export menu: APG keys and focus restoration ---- */
  const activeExportTitle = () => page.evaluate(() => document.activeElement?.getAttribute('title') ?? '');
  await page.focus('.export-trigger');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#export-menu');
  await page.waitForFunction(() => document.activeElement?.getAttribute('title') === 'Copy image', { timeout: 5000 });
  const exportMenu = await page.evaluate(() => ({
    items: document.querySelectorAll('#export-menu [role="menuitem"]').length,
    first: document.activeElement?.getAttribute('title'),
  }));
  if (exportMenu.items !== 5) failures.push(`export menu exposed ${exportMenu.items} items instead of 5`);
  if (exportMenu.first !== 'Copy image') failures.push(`export menu opened on "${exportMenu.first}" instead of Copy image`);

  await page.keyboard.press('ArrowDown');
  const exportSecond = await activeExportTitle();
  await page.keyboard.press('ArrowDown');
  const exportThird = await activeExportTitle();
  await page.keyboard.press('ArrowDown');
  const exportFourth = await activeExportTitle();
  await page.keyboard.press('ArrowDown');
  const exportFifth = await activeExportTitle();
  await page.keyboard.press('ArrowDown');
  const exportWrapped = await activeExportTitle();
  await page.keyboard.press('End');
  const exportEnd = await activeExportTitle();
  await page.keyboard.press('Home');
  const exportHome = await activeExportTitle();
  if (exportSecond !== 'Download SVG') failures.push(`export ArrowDown focused "${exportSecond}" instead of Download SVG`);
  if (exportThird !== 'Download PNG') failures.push(`export ArrowDown focused "${exportThird}" instead of Download PNG`);
  if (exportFourth !== 'Open a source file from this computer')
    failures.push(`export ArrowDown focused "${exportFourth}" instead of Open a source file`);
  if (exportFifth !== 'Download the source file')
    failures.push(`export ArrowDown focused "${exportFifth}" instead of Download the source file`);
  if (exportWrapped !== 'Copy image') failures.push(`export ArrowDown did not wrap: "${exportWrapped}"`);
  if (exportEnd !== 'Download the source file') failures.push(`export End focused "${exportEnd}" instead of Download the source file`);
  if (exportHome !== 'Copy image') failures.push(`export Home focused "${exportHome}" instead of Copy image`);

  await page.keyboard.press('Escape');
  const exportEscape = await page.evaluate(() => ({
    closed: !document.querySelector('#export-menu'),
    restored: Boolean(document.activeElement?.classList.contains('export-trigger')),
  }));
  if (!exportEscape.closed) failures.push('Escape did not close the export menu');
  if (!exportEscape.restored) failures.push('Escape did not return focus to the export trigger');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#export-menu');
  await page.keyboard.press('ArrowDown');
  const keyboardSvgDownload = page.waitForEvent('download', { timeout: 15000 });
  await page.keyboard.press('Enter');
  const keyboardSvg = await keyboardSvgDownload;
  const afterKeyboardSvg = await page.evaluate(() => ({
    closed: !document.querySelector('#export-menu'),
    restored: Boolean(document.activeElement?.classList.contains('export-trigger')),
  }));
  if (!keyboardSvg.suggestedFilename().endsWith('.svg')) failures.push('Enter on an export item did not download a SVG');
  if (!afterKeyboardSvg.closed || !afterKeyboardSvg.restored) failures.push('Enter on an export item did not close and restore focus');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#export-menu');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const keyboardPngDownload = page.waitForEvent('download', { timeout: 20000 });
  await page.keyboard.press('Space');
  const keyboardPng = await keyboardPngDownload;
  const afterKeyboardPng = await page.evaluate(() => ({
    closed: !document.querySelector('#export-menu'),
    restored: Boolean(document.activeElement?.classList.contains('export-trigger')),
  }));
  if (!keyboardPng.suggestedFilename().endsWith('.png')) failures.push('Space on an export item did not download a PNG');
  if (!afterKeyboardPng.closed || !afterKeyboardPng.restored) failures.push('Space on an export item did not close and restore focus');

  await page.keyboard.press('Enter');
  await page.waitForSelector('#export-menu');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  const exportTab = await page.evaluate(() => ({
    closed: !document.querySelector('#export-menu'),
    leftPicker: !document.activeElement?.closest?.('.export-picker'),
  }));
  if (!exportTab.closed) failures.push('Tab did not close the export menu');
  if (!exportTab.leftPicker) failures.push('Tab left focus inside the export picker');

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
  await shared.waitForTimeout(500);
  const readOnly = await shared.evaluate(() => ({
    error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
    block: document.querySelector('.titleblock')?.textContent ?? '',
    editor: Boolean(document.querySelector('.editor-host, .monaco-editor')),
    library: Boolean(document.querySelector('.library')),
    openStudio: Boolean(
      [...document.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === 'Open in studio'),
    ),
  }));
  if (readOnly.error) failures.push(`shared link failed to render: ${readOnly.error.split('\n')[0]}`);
  if (!readOnly.block.toLowerCase().includes('json')) failures.push('shared link restored the wrong format');
  if (readOnly.editor || readOnly.library) failures.push('a share link booted the studio shell');
  if (!readOnly.openStudio) failures.push('a share link offered no explicit Open in studio');
  await shared.screenshot({ path: `${OUT}/41-shared.png` });

  // The studio is an explicit transition, and it receives the shared source.
  await shared.getByRole('button', { name: 'Open in studio' }).first().click();
  await shared.waitForSelector('.monaco-editor', { timeout: 30000 });
  await shared.waitForTimeout(600);
  const restored = await shared.evaluate(() => ({
    format: document.querySelector('.fmt-button')?.textContent ?? '',
    block: document.querySelector('.titleblock')?.textContent ?? '',
    error: document.querySelector('.sheet-error-detail')?.textContent ?? null,
    code: document.querySelector('.monaco-editor')?.textContent?.includes('billing') ?? false,
  }));
  if (restored.error) failures.push(`shared source failed in the studio: ${restored.error.split('\n')[0]}`);
  if (!restored.format.toLowerCase().includes('json')) failures.push('shared link restored the wrong format in the studio');
  if (!restored.code) failures.push('shared link restored the wrong source in the studio');
  await shared.screenshot({ path: `${OUT}/42-shared-studio.png` });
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

  /* ---- restoring a backup replaces the Library instead of stacking on it ---- */
  await page.getByRole('button', { name: 'Library' }).click();
  await page.waitForSelector('.library');
  await page.setInputFiles('.library input[type="file"]', {
    name: 'graphver-library.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'graphver-library',
        version: 1,
        exportedAt: new Date().toISOString(),
        docs: [
          {
            id: 'doc-backup',
            name: 'Backup drawing',
            format: 'mermaid',
            code: 'flowchart LR\n  A --> B',
            updatedAt: Date.now(),
          },
        ],
      }),
    ),
  });
  await page.waitForSelector('#restore-title', { timeout: 5000 });
  const restoreStack = await page.evaluate(() => ({
    library: Boolean(document.querySelector('.library')),
    dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
    focusInDialog: Boolean(
      document.querySelector('#restore-title')?.closest('[role="dialog"]')?.contains(document.activeElement),
    ),
  }));
  if (restoreStack.library) failures.push('the Library stayed open under the restore prompt');
  if (restoreStack.dialogs !== 1) failures.push(`restore prompt had ${restoreStack.dialogs} live dialogs`);
  if (!restoreStack.focusInDialog) failures.push('the restore prompt did not take focus');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(250);
  const restoreFocus = await page.evaluate(() =>
    Boolean(document.activeElement?.closest('.rail-actions')),
  );
  if (!restoreFocus) failures.push('closing the restore prompt did not restore focus to the rail');

  /* ---- source files: guard, override, exact download while the preview is blocked ---- */
  const openedSourceText = 'flowchart LR\r\n  a["Café"] --> b["Büro"]\r\n';
  const openedSourceBytes = Buffer.from(openedSourceText, 'utf8');
  const sourceInput = '.export-picker input[type="file"]';
  await page.setInputFiles(sourceInput, {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]),
  });
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent?.includes('looks binary'), {
    timeout: 5000,
  });
  const afterBinaryFile = await page.evaluate(() => ({
    dialog: Boolean(document.querySelector('#replace-title')),
    source: document.querySelector('.monaco-editor')?.textContent?.includes('billing') ?? false,
  }));
  if (afterBinaryFile.dialog) failures.push('a binary file reached the replacement prompt');
  if (!afterBinaryFile.source) failures.push('a binary file changed the editor source');

  await page.setInputFiles(sourceInput, {
    name: 'deploy.mmd',
    mimeType: 'text/plain',
    buffer: openedSourceBytes,
  });
  await page.waitForSelector('#replace-title', { timeout: 10000 });
  await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();
  const afterFileCancel = await page.evaluate(() => ({
    format: document.querySelector('.fmt-button')?.textContent ?? '',
    file: document.querySelector('.pane-file')?.textContent ?? '',
    source: document.querySelector('.monaco-editor')?.textContent?.includes('billing') ?? false,
  }));
  if (!afterFileCancel.format.toLowerCase().includes('json')) failures.push('cancelling a file open changed the format');
  if (!afterFileCancel.file.includes('graphver-json')) failures.push('cancelling a file open changed the filename');
  if (!afterFileCancel.source) failures.push('cancelling a file open changed the editor source');

  await page.setInputFiles(sourceInput, {
    name: 'deploy.mmd',
    mimeType: 'text/plain',
    buffer: openedSourceBytes,
  });
  await page.waitForSelector('#replace-title', { timeout: 10000 });
  await page.locator('.dialog').getByRole('button', { name: 'Discard and open' }).click();
  await page.waitForFunction(() => document.querySelector('.pane-file')?.textContent?.includes('deploy.mmd'), {
    timeout: 10000,
  });
  const afterFileOpen = await page.evaluate(() => ({
    format: document.querySelector('.fmt-button')?.textContent ?? '',
    file: document.querySelector('.pane-file')?.textContent ?? '',
  }));
  if (!afterFileOpen.format.toLowerCase().includes('mermaid')) failures.push('a .mmd file did not open as Mermaid');
  if (!afterFileOpen.file.includes('deploy.mmd')) failures.push('an opened file kept the wrong filename');

  // The user overrides the hint; the source stays and the download extension follows the format.
  await page.click('.fmt-button');
  await page.locator('.menu-item', { hasText: 'PlantUML' }).first().click();
  await page.waitForSelector('#remote-title', { timeout: 10000 });
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.waitForSelector('text=This one needs a server', { timeout: 5000 });
  await page.locator('.export-trigger').click();
  const sourceExportBlocked = await page.locator('button[title="Download SVG"]').isDisabled();
  if (!sourceExportBlocked) failures.push('SVG export stayed available with the preview blocked');
  const sourceDownloadEvent = page.waitForEvent('download', { timeout: 15000 });
  await page.click('button[title="Download the source file"]');
  const sourceDownload = await sourceDownloadEvent;
  const sourceDownloadedAs = sourceDownload.suggestedFilename();
  const sourceDownloadPath = await sourceDownload.path();
  const sourceDownloadBytes = sourceDownloadPath ? await readFile(sourceDownloadPath) : Buffer.alloc(0);
  if (sourceDownloadedAs !== 'deploy.puml') {
    failures.push(`source download was named "${sourceDownloadedAs}" instead of deploy.puml`);
  }
  if (!sourceDownloadBytes.equals(openedSourceBytes)) failures.push('source download did not match the opened bytes');

  /* ---- share links keep the document title ---- */
  await page.keyboard.press('Control+S');
  await page.waitForTimeout(600);
  const namedShareTitle = (await page.textContent('.doc-name'))?.trim() ?? '';
  await page.click('text=Share');
  await page.waitForFunction(
    () => {
      const input = document.querySelector('#share-link');
      return input && input.value.startsWith('http');
    },
    { timeout: 15000 },
  );
  const namedShareUrl = await page.inputValue('#share-link');
  let namedShare = null;
  try {
    namedShare = await decodeShare(namedShareUrl);
  } catch (error) {
    failures.push(`named share payload could not be decoded: ${error.message}`);
  }
  if (namedShare && namedShare.n !== namedShareTitle) {
    failures.push(`share link lost the document title (${namedShare.n} instead of ${namedShareTitle})`);
  }
  await page.keyboard.press('Escape');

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
        keyboardSvg: keyboardSvg.suggestedFilename(),
        keyboardPng: keyboardPng.suggestedFilename(),
        formatGroups,
        typedFormat,
        typeAheadCycle: [firstM, secondM, thirdM],
        enteredFormat,
        spacedFormat,
        shareUrlLength: shareUrl.length,
        restored,
        libraryShown,
        libraryHidden,
        restoreStack,
        restoreFocus,
        sourceDownloadedAs,
        sourceBytesExact: sourceDownloadBytes.equals(openedSourceBytes),
        namedShareTitle,
        namedShareName: namedShare?.n ?? null,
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
