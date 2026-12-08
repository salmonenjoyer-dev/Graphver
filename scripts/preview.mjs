import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { closeLibrary } from './lib.mjs';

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

const FLOW_SOURCE = `flowchart LR
  alphaNode[Alpha node] --> betaNode[Beta node]
  betaNode --> gammaNode[Gamma node]`;

/** A page that may paste text: Monaco's auto-closing would corrupt JSON typing. */
async function newPage(options) {
  const context = await browser.newContext({
    permissions: ['clipboard-read', 'clipboard-write'],
    ...options,
  });
  return { context, page: await context.newPage() };
}

/** Replace the whole source through the clipboard, bypassing autorepair. */
async function setSource(page, text) {
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+A');
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press('Control+V');
}

/** Load the studio with a known flowchart instead of the starter. */
async function openStudio(page, source = FLOW_SOURCE) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await closeLibrary(page);
  await setSource(page, source);
  await page.waitForFunction(
    (label) =>
      document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent?.includes(label) ?? false,
    'Gamma node',
    { timeout: 20000 },
  );
  await page.waitForTimeout(400);
}

const readout = (page) => page.locator('.zoom-readout').textContent();
const plate = async (page) => ((await page.locator('.plate-item').first().textContent()) ?? '').trim();
const ring = (page) =>
  page.evaluate(() => {
    const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
    return Array.from(shadow?.querySelectorAll('[data-gv-selected]') ?? []).map((el) => el.getAttribute('data-gv-key'));
  });
const frameBox = (page) => page.locator('.diagram-frame').boundingBox();
const shadowHit = (page, x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
      const element = shadow?.elementFromPoint?.(x, y) ?? null;
      return element?.closest?.('[data-gv-key]')?.getAttribute('data-gv-key') ?? null;
    },
    { x, y },
  );

async function nodeCentre(page, key) {
  const point = await page.evaluate((wanted) => {
    const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
    const element = shadow?.querySelector(`[data-gv-key="${wanted}"]`);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, key);
  if (!point) throw new Error(`Shape ${key} is not on the sheet`);
  return point;
}

async function clickShape(page, label) {
  const point = await nodeCentre(page, label);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(250);
}

/** A share payload in the same shape src/lib/share.ts writes. */
async function encodeShare(state) {
  const json = JSON.stringify({ v: 1, ...state });
  const stream = new Blob([new TextEncoder().encode(json)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (const byte of compressed) binary += String.fromCharCode(byte);
  return `d${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/* ------------------------------------------------------------------ studio */

async function checkCamera() {
  const report = { readout: {}, zoom: null, pan: null, fit: null, typing: null };
  const { context, page } = await newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(page);
  try {
    await openStudio(page);
    report.readout.initial = await readout(page);
    if (report.readout.initial !== 'Fit') failures.push(`preview: started at ${report.readout.initial}, not Fit`);
    if ((await page.locator('.sheet-hint').count()) !== 1) failures.push('preview: the one-time pan/zoom hint was missing');
    if ((await page.evaluate(() => localStorage.getItem('graphver.preview-hint.v1'))) !== null) {
      failures.push('preview: the hint was marked seen before any gesture');
    }

    // Wheel zoom is anchored and honest: a real percentage, never "Fit".
    const sheet = await page.locator('.sheet-canvas').boundingBox();
    const point = { x: sheet.x + sheet.width * 0.35, y: sheet.y + sheet.height * 0.4 };
    const beforeWheel = await frameBox(page);
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(200);
    const afterWheel = await frameBox(page);
    report.zoom = { before: Math.round(beforeWheel.width), after: Math.round(afterWheel.width) };
    report.readout.wheel = await readout(page);
    if (report.readout.wheel === 'Fit' || !report.readout.wheel.endsWith('%')) {
      failures.push(`preview: wheel zoom readout was ${report.readout.wheel}`);
    }
    if (!(afterWheel.width > beforeWheel.width + 20)) failures.push('preview: wheel zoom did not magnify the drawing');
    if ((await page.locator('.sheet-hint').count()) !== 0) failures.push('preview: the hint stayed after the first gesture');
    if ((await page.evaluate(() => localStorage.getItem('graphver.preview-hint.v1'))) !== 'seen') {
      failures.push('preview: the hint was not remembered in localStorage');
    }

    // Drag pans, bounded: the drawing can move but never leave the sheet.
    const beforeDrag = await frameBox(page);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 90, point.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const afterDrag = await frameBox(page);
    report.pan = { dx: Math.round(afterDrag.x - beforeDrag.x) };
    if (report.pan.dx < 20) failures.push(`preview: drag moved the drawing ${report.pan.dx}px`);
    const sheetBox = await page.locator('.sheet').boundingBox();
    if (!(afterDrag.x + afterDrag.width > sheetBox.x + 40)) failures.push('preview: a drag pushed the drawing off the sheet');

    // Double-click on the paper returns to Fit; Actual size is a true 100%.
    const hostBox = await page.locator('.diagram-frame-host').boundingBox();
    await page.mouse.dblclick(hostBox.x + hostBox.width - 10, hostBox.y + 10);
    await page.waitForTimeout(200);
    report.fit = { afterDoubleClick: await readout(page) };
    if (report.fit.afterDoubleClick !== 'Fit') failures.push('preview: double-click on the sheet did not Fit');
    await page.getByRole('button', { name: 'Actual size, 100 percent' }).click();
    await page.waitForTimeout(150);
    report.readout.actual = await readout(page);
    if (report.readout.actual !== '100%') failures.push(`preview: Actual size read ${report.readout.actual}`);

    // A focused sheet pans from the keyboard, so a pointer-free user is not stuck.
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(150);
    await page.locator('.diagram-frame-host').focus();
    const beforeKeys = await frameBox(page);
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(150);
    const afterKeys = await frameBox(page);
    report.keyboardPan = Math.round(Math.abs(afterKeys.x - beforeKeys.x));
    if (report.keyboardPan < 20) {
      failures.push(`preview: arrow-key panning moved the drawing ${report.keyboardPan}px`);
    }
    await page.getByRole('button', { name: 'Actual size, 100 percent' }).click();
    await page.waitForTimeout(150);
    await page.locator('.diagram-frame-host').focus();
    await page.keyboard.press('Control+=');
    await page.waitForTimeout(150);
    report.keyboardShortcut = await readout(page);
    if (report.keyboardShortcut !== '125%') {
      failures.push(`preview: Ctrl+= on the sheet stepped to ${report.keyboardShortcut}, expected 125%`);
    }
    await page.getByRole('button', { name: 'Actual size, 100 percent' }).click();
    await page.waitForTimeout(150);

    // Typing elsewhere in the source must not move the camera.
    await page.locator('.monaco-editor').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' ');
    await page.waitForTimeout(700);
    report.typing = { readout: await readout(page) };
    if (report.typing.readout !== '100%') failures.push(`preview: typing changed the zoom to ${report.typing.readout}`);

    // The hint is shown once per browser, not once per visit.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await page.waitForTimeout(300);
    report.hintAfterReload = await page.locator('.sheet-hint').count();
    if (report.hintAfterReload !== 0) failures.push('preview: the pan/zoom hint came back after a reload');

    // Fit keeps the sheet and the readout in agreement after a source edit.
    await page.getByRole('button', { name: 'Fit to sheet' }).click();
    await page.waitForTimeout(150);
    report.readout.fit = await readout(page);
    if (report.readout.fit !== 'Fit') failures.push('preview: the Fit button did not return to Fit');

    // A chain wide enough to fit below the 25% button floor. Zooming out from
    // Fit must not clamp up to 25% and magnify the drawing.
    const chain = `flowchart LR\n  ${Array.from({ length: 26 }, (_value, index) => `n${index}[Step ${index}]`).join(' --> ')}`;
    await setSource(page, chain);
    await page.waitForFunction(
      () =>
        (document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent ?? '').includes(
          'Step 25',
        ),
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(350);
    const floorBefore = await frameBox(page);
    report.floor = { readout: await readout(page) };
    await page.mouse.move(sheet.x + sheet.width / 2, sheet.y + sheet.height / 2);
    await page.mouse.wheel(0, 320);
    await page.waitForTimeout(200);
    const floorAfter = await frameBox(page);
    report.floor.afterWheelOut = await readout(page);
    report.floor.widthChange = Math.round(Math.abs(floorAfter.width - floorBefore.width));
    if (report.floor.readout !== 'Fit') failures.push('preview: the wide drawing did not start at Fit');
    if (report.floor.afterWheelOut !== 'Fit') {
      failures.push(`preview: zooming out of a below-floor Fit landed on ${report.floor.afterWheelOut}`);
    }
    if (report.floor.widthChange > 2) failures.push('preview: zooming out at the floor magnified the drawing');

    // Zoom in to an explicit scale below the 25% floor, then change the drawing
    // size: the reader's explicit scale must survive the new (higher) fit floor.
    await page.mouse.wheel(0, -260);
    await page.waitForTimeout(200);
    report.floor.explicitReadout = await readout(page);
    await setSource(page, 'flowchart LR\n  one[One] --> two[Two]');
    await page.waitForFunction(
      () =>
        (document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent ?? '').includes(
          'Two',
        ),
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(350);
    report.floor.readoutAfterResize = await readout(page);
    if (report.floor.readoutAfterResize !== report.floor.explicitReadout) {
      failures.push(
        `preview: an explicit zoom changed from ${report.floor.explicitReadout} to ${report.floor.readoutAfterResize} when the drawing size changed`,
      );
    }

    await page.screenshot({ path: `${OUT}/40-preview-camera.png` });
    return report;
  } catch (cause) {
    failures.push(`preview camera: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

async function checkPicking() {
  const report = { mapped: null, reverse: null, cleared: null, noLine: null };
  const { context, page } = await newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  watch(page);
  try {
    await openStudio(page);
    await page.locator('.monaco-editor').click();
    await page.keyboard.press('Control+Home');
    await page.waitForTimeout(250);
    report.start = { plate: await plate(page), ring: await ring(page) };

    await clickShape(page, 'flowchart-alphaNode-0');
    report.mapped = { plate: await plate(page), ring: await ring(page) };
    if (report.mapped.plate !== 'Ln 2, Col 1') {
      failures.push(`preview: clicking the first node left the caret at "${report.mapped.plate}"`);
    }
    if (!report.mapped.ring.includes('flowchart-alphaNode-0')) {
      failures.push('preview: the clicked node was not ringed');
    }

    // A camera gesture re-renders the frame; the ring must survive it.
    const sheetBox = await page.locator('.sheet-canvas').boundingBox();
    await page.mouse.move(sheetBox.x + sheetBox.width / 2, sheetBox.y + sheetBox.height / 2);
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(250);
    report.mapped.ringAfterZoom = await ring(page);
    if (!report.mapped.ringAfterZoom.includes('flowchart-alphaNode-0')) {
      failures.push('preview: zooming dropped the selected shape ring');
    }
    await page.getByRole('button', { name: 'Fit to sheet' }).click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/41-preview-selected.png` });

    // The caret is the other half of the exchange: moving it rings its shape back.
    await page.locator('.monaco-editor').click();
    await page.keyboard.press('Control+Home');
    await page.waitForTimeout(300);
    if ((await ring(page)).length !== 0) failures.push('preview: line 1 left a shape ringed');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(350);
    report.reverse = await ring(page);
    if (!report.reverse.includes('flowchart-alphaNode-0')) {
      failures.push('preview: moving the caret did not ring the node on that line');
    }

    // Escape and a click on the paper both clear the pick.
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    report.cleared = await ring(page);
    if (report.cleared.length !== 0) failures.push('preview: Escape did not clear the picked shape');
    // Moving along the same line (column only) is still a caret move.
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    report.clearedAfterColumn = await ring(page);
    if (!report.clearedAfterColumn.includes('flowchart-gammaNode-3')) {
      failures.push('preview: a same-line caret move did not bring the ring back');
    }

    // A derived tree node with no line says so instead of guessing.
    await page.click('.fmt-button');
    await page.locator('.menu-item', { hasText: 'JSON' }).first().click();
    await page.waitForTimeout(200);
    await setSource(page, '{"service": "billing", "flags": {"beta": true}}');
    await page.waitForFunction(
      () =>
        (document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent ?? '').includes(
          'service',
        ),
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(500);
    const treeNode = await page.evaluate(() => {
      const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
      const node = Array.from(shadow?.querySelectorAll('[data-gv-selectable]') ?? []).find((el) =>
        (el.textContent ?? '').includes('document'),
      );
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, key: node.getAttribute('data-gv-key') };
    });
    if (!treeNode) failures.push('preview: the JSON tree root was not selectable');
    else {
      const before = await plate(page);
      await page.mouse.click(treeNode.x, treeNode.y);
      await page.waitForTimeout(300);
      report.noLine = {
        note: await page.locator('.sheet-selection-note').count(),
        text: (await page.locator('.sheet-selection-note').textContent().catch(() => '')) ?? '',
        caretMoved: (await plate(page)) !== before,
      };
      if (report.noLine.note !== 1) failures.push('preview: a shape without a line showed no sheet note');
      if (report.noLine.caretMoved) failures.push('preview: a shape without a line moved the caret anyway');

      // Moving the caret releases the unmapped pick and its note.
      await page.locator('.monaco-editor').click();
      await page.keyboard.press('Control+Home');
      await page.waitForTimeout(400);
      report.noLine.noteAfterCaretMove = await page.locator('.sheet-selection-note').count();
      report.noLine.ringAfterCaretMove = await ring(page);
      if (report.noLine.noteAfterCaretMove !== 0) {
        failures.push('preview: the no-line note stayed after the caret moved');
      }
      if (report.noLine.ringAfterCaretMove.includes(treeNode.key)) {
        failures.push('preview: an unmapped selected shape stayed ringed after the caret moved');
      }
    }
    return report;
  } catch (cause) {
    failures.push(`preview picking: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

async function checkNarrowPick() {
  const report = {};
  const { context, page } = await newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  watch(page);
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    await page.waitForTimeout(400);
    report.viewBefore = await page.evaluate(() => document.querySelector('.bench')?.getAttribute('data-view'));
    const point = await page.evaluate(() => {
      const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
      const element = shadow?.querySelector('[data-gv-selectable]');
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    if (!point) failures.push('narrow: no selectable shape on the starter drawing');
    else {
      await page.touchscreen.tap(point.x, point.y);
      await page.waitForTimeout(600);
    }
    report.viewAfter = await page.evaluate(() => document.querySelector('.bench')?.getAttribute('data-view'));
    report.editorVisible = await page.locator('.plain-source').isVisible();
    if (report.viewAfter !== 'write') failures.push('narrow: tapping a shape did not open the source pane');
    if (!report.editorVisible) failures.push('narrow: the source editor was not visible after tapping a shape');
    await page.screenshot({ path: `${OUT}/42-preview-narrow.png` });
    return report;
  } catch (cause) {
    failures.push(`preview narrow: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

async function checkShareView() {
  const report = {};
  const payload = await encodeShare({ f: 'mermaid', c: FLOW_SOURCE });
  const { context, page } = await newPage({ viewport: { width: 1200, height: 800 } });
  watch(page);
  try {
    await page.goto(`${BASE}#d=${payload}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    report.controls = await page.locator('.share-draw-head .zoom').count();
    if (report.controls !== 1) failures.push('share view: the zoom plate was missing');
    const box = await page.locator('.sheet-canvas').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(250);
    report.readout = await readout(page);
    if (report.readout === 'Fit') failures.push('share view: the wheel did not zoom');
    const shareState = await page.evaluate(() => {
      const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
      return {
        rings: shadow?.querySelectorAll('[data-gv-selected]').length ?? 0,
        selectable: shadow?.querySelectorAll('[data-gv-selectable]').length ?? 0,
      };
    });
    report.ring = shareState.rings;
    report.selectable = shareState.selectable;
    if (shareState.rings !== 0) failures.push('share view: the read-only view rang a shape');
    if (shareState.selectable !== 0) {
      failures.push('share view: the read-only view left shapes looking clickable');
    }
    await page.screenshot({ path: `${OUT}/43-preview-share.png` });
    return report;
  } catch (cause) {
    failures.push(`preview share: ${String(cause.message ?? cause).split('\n')[0]}`);
    return report;
  } finally {
    await page.close();
    await context.close();
  }
}

async function checkFormats() {
  const cases = [
    {
      name: 'Mermaid sequence',
      format: 'Mermaid',
      source: 'sequenceDiagram\n  participant A as Alice\n  participant B as Browser\n  A->>B: GET /page',
      shape: 'Browser',
      line: 3,
    },
    {
      name: 'Mermaid mindmap',
      format: 'Mermaid',
      source: 'mindmap\n  root((Bench))\n    Source\n    Sheet',
      shape: 'Source',
      line: 3,
    },
    {
      name: 'Graphviz',
      format: 'Graphviz',
      source: 'digraph G {\n  alpha [label="Alpha node"]\n  beta [label="Beta node"]\n  alpha -> beta\n}',
      shape: 'Alpha node',
      line: 2,
    },
    {
      name: 'SQL to ER',
      format: 'SQL',
      source: 'CREATE TABLE customers (\n  id INT PRIMARY KEY\n);',
      shape: 'customers',
      line: 1,
    },
    {
      name: 'Code to class',
      format: 'Code',
      source: 'class Cart {\n  List<Item> items;\n}',
      shape: 'Cart',
      line: 1,
    },
    {
      name: 'Markdown to mindmap',
      format: 'Markdown',
      source: '# Release 2.4\n\n- First thing',
      shape: 'Release 2.4',
      line: 1,
    },
  ];
  const results = [];
  const { context, page } = await newPage({ viewport: { width: 1280, height: 860 } });
  watch(page);
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
    await closeLibrary(page);
    for (const item of cases) {
      await page.click('.fmt-button');
      await page.locator('.menu-item', { hasText: item.format }).first().click();
      await page.waitForTimeout(150);
      await setSource(page, item.source);
      await page.waitForFunction(
        (label) =>
          (document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent ?? '').includes(
            label,
          ),
        item.shape,
        { timeout: 20000 },
      );
      await page.waitForTimeout(350);
      const point = await page.evaluate((label) => {
        const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
        const element = Array.from(shadow?.querySelectorAll('[data-gv-selectable]') ?? []).find((candidate) =>
          (candidate.textContent ?? '').includes(label),
        );
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, item.shape);
      if (!point) {
        failures.push(`formats: ${item.name} had no selectable "${item.shape}"`);
        results.push({ name: item.name, plate: null });
        continue;
      }
      await page.mouse.click(point.x, point.y);
      await page.waitForTimeout(300);
      const cursor = await plate(page);
      results.push({ name: item.name, plate: cursor });
      if (cursor !== `Ln ${item.line}, Col 1`) {
        failures.push(`formats: clicking ${item.name} left the caret at "${cursor}", expected line ${item.line}`);
      }
    }
    return results;
  } catch (cause) {
    failures.push(`formats: ${String(cause.message ?? cause).split('\n')[0]}`);
    return results;
  } finally {
    await page.close();
    await context.close();
  }
}

const report = {};
try {
  report.camera = await checkCamera();
  report.picking = await checkPicking();
  report.formats = await checkFormats();
  report.narrow = await checkNarrowPick();
  report.share = await checkShareView();
} catch (cause) {
  failures.push(`preview: ${String(cause.message ?? cause).split('\n')[0]}`);
}

await browser.close();
if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);
console.log(JSON.stringify({ ...report, failures }, null, 1));
if (failures.length > 0) process.exitCode = 1;
