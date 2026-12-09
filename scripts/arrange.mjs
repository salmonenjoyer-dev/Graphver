import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { closeLibrary } from './lib.mjs';

/**
 * The arrange checks: a Graphviz drawing is the one format whose source carries
 * coordinates, so it is where the preview may move a shape and write the move
 * back. These checks hold the promise together — the drag reaches the source,
 * the drawing follows, undo takes it back, and the sheet stays vector-sharp
 * because the camera lays the SVG out at the size it shows rather than scaling
 * a finished raster.
 */
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = process.env.SHOT_DIR ?? '/tmp/graphver-shots';
const failures = [];
const errors = [];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  permissions: ['clipboard-read', 'clipboard-write'],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1.5,
});
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const DOT = `digraph Shop {
  rankdir=LR;
  customer [label="Customer"];
  order [label="Order"];
  payment [label="Payment"];
  customer -> order [label="places"];
  order -> payment [label="pays"];
}`;

async function setSource(text) {
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+A');
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press('Control+V');
}

async function readTail() {
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+End');
  await page.waitForTimeout(300);
  return (await page.locator('.monaco-editor .view-lines').innerText()).replace(/\u00a0/g, ' ');
}

async function nodes() {
  return page.evaluate(() =>
    [...(document.querySelector('.diagram-frame')?.shadowRoot?.querySelectorAll('g.node') ?? [])].map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        title: node.querySelector('title')?.textContent,
        x: Math.round(rect.x),
        y: Math.round(rect.y),
      };
    }),
  );
}

const report = {};
try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg', { timeout: 30000 });
  await closeLibrary(page);

  // The format sheet is the studio's own way in; using it also proves the
  // placement capability follows the format rather than a fixed document.
  await page.click('.fmt-button');
  await page.waitForTimeout(150);
  await page.getByRole('option', { name: /Graphviz/ }).click();
  await page.waitForTimeout(600);
  await setSource(DOT);
  await page.waitForFunction(
    () =>
      document.querySelector('.diagram-frame')?.shadowRoot?.querySelector('svg')?.textContent?.includes('Payment') ??
      false,
    null,
    { timeout: 20000 },
  );
  await page.waitForTimeout(500);

  report.placeable = await page.getAttribute('.diagram-frame', 'data-placeable');
  if (report.placeable !== 'true') failures.push(`arrange: a Graphviz sheet was not placeable (${report.placeable})`);

  // The zoom the reader sees must be layout, never a CSS scale: a scaled layer
  // keeps its old raster and turns the arrows soft. The width check proves the
  // frame was actually laid out larger, not just left unscaled.
  const zoomWidthBefore = await page.evaluate(
    () => document.querySelector('.diagram-frame').getBoundingClientRect().width,
  );
  const plus = page.getByRole('button', { name: /zoom in/i }).first();
  for (let step = 0; step < 4; step += 1) await plus.click();
  await page.waitForTimeout(250);
  report.zoom = await page.evaluate(() => {
    const frame = document.querySelector('.diagram-frame');
    const matrix = new DOMMatrixReadOnly(getComputedStyle(frame).transform);
    return { readout: document.querySelector('.zoom-readout')?.textContent, a: matrix.a, d: matrix.d, width: frame.getBoundingClientRect().width };
  });
  if (Math.abs(report.zoom.a - 1) > 0.001 || Math.abs(report.zoom.d - 1) > 0.001) {
    failures.push(`arrange: the camera scaled a raster (${report.zoom.a} × ${report.zoom.d}) instead of laying the drawing out`);
  }
  if (!(report.zoom.width > zoomWidthBefore + 20)) {
    failures.push(
      `arrange: zooming in left the frame at ${report.zoom.width}px (was ${zoomWidthBefore}px) instead of laying it out larger`,
    );
  }
  await page.getByRole('button', { name: 'Fit to sheet' }).click();
  await page.waitForTimeout(200);

  const before = await nodes();
  // Park the caret somewhere known, so the check below can tell whether the
  // source write moved it.
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+Home');
  await page.waitForTimeout(200);
  const caretBefore = (await page.locator('.plate-item').first().textContent())?.trim();
  const target = await page.evaluate(() => {
    const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
    for (const node of shadow?.querySelectorAll('g.node') ?? []) {
      if (node.querySelector('title')?.textContent === 'order') {
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
    }
    return null;
  });
  if (!target) throw new Error('the order node was not drawn');

  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(target.x + step * 12, target.y + step * 9);
  }
  await page.mouse.up();
  await page.waitForTimeout(2200);

  // Read the caret before touching the editor again: opening the tail below
  // moves it to the end on purpose.
  const caretAfter = (await page.locator('.plate-item').first().textContent())?.trim();
  const tail = await readTail();
  report.source = {
    hasBlock: tail.includes('graphver:positions begin'),
    hasOrder: tail.includes('order [pos='),
    hasEnd: tail.includes('graphver:positions end'),
  };
  for (const [name, present] of Object.entries(report.source)) {
    if (!present) failures.push(`arrange: the dropped position did not reach the source (${name} missing)`);
  }
  report.caret = { before: caretBefore, after: caretAfter };
  if (caretBefore !== 'Ln 1, Col 1' || caretAfter !== 'Ln 1, Col 1') {
    failures.push(`arrange: writing the position moved the caret from "${caretBefore}" to "${caretAfter}"`);
  }

  const moved = await nodes();
  const beforeOrder = before.find((node) => node.title === 'order');
  const afterOrder = moved.find((node) => node.title === 'order');
  const beforeCustomer = before.find((node) => node.title === 'customer');
  const afterCustomer = moved.find((node) => node.title === 'customer');
  report.delta = {
    order: { x: afterOrder.x - beforeOrder.x, y: afterOrder.y - beforeOrder.y },
    customer: { x: afterCustomer.x - beforeCustomer.x, y: afterCustomer.y - beforeCustomer.y },
  };
  // The pointer moved 6 × (12, 9) = (72, 54). Measured against the node that
  // did not move, the dropped node must land in that same direction and near
  // that distance; a sign flip or a scale slip would show up here.
  const follow = {
    x: report.delta.order.x - report.delta.customer.x,
    y: report.delta.order.y - report.delta.customer.y,
  };
  report.follow = follow;
  if (Math.abs(follow.x - 72) > 12 || Math.abs(follow.y - 54) > 12) {
    failures.push(`arrange: the dropped node did not follow the pointer (moved ${follow.x}, ${follow.y}; expected 72, 54)`);
  }
  await page.screenshot({ path: `${OUT}/50-arrange-dropped.png` });

  // Clicking a shape still takes the reader to its line, now that the node is
  // inside an arranged layout.
  const pick = await page.evaluate(() => {
    const shadow = document.querySelector('.diagram-frame')?.shadowRoot;
    for (const node of shadow?.querySelectorAll('g.node') ?? []) {
      if (node.querySelector('title')?.textContent === 'customer') {
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
    }
    return null;
  });
  await page.mouse.click(pick.x, pick.y);
  await page.waitForTimeout(500);
  report.pick = { plate: (await page.locator('.plate-item').first().textContent())?.trim() };
  if (report.pick.plate !== 'Ln 3, Col 1') {
    failures.push(`arrange: clicking the customer node left the caret at "${report.pick.plate}"`);
  }

  // Play/stop is presentation only: it marks connectors and clears them, and
  // never edits the source.
  const play = page.locator('.flow-toggle');
  report.flow = { visible: await play.count() };
  if (report.flow.visible !== 1) failures.push('arrange: the play control was missing from a drawing with connectors');
  await play.click();
  await page.waitForTimeout(300);
  report.flow.marked = await page.evaluate(
    () => document.querySelector('.diagram-frame')?.shadowRoot?.querySelectorAll('[data-gv-flow]').length ?? 0,
  );
  if (!(report.flow.marked > 0)) failures.push('arrange: Play marked no connectors');
  await page.screenshot({ path: `${OUT}/51-arrange-playing.png` });
  await play.click();
  await page.waitForTimeout(200);
  report.flow.afterStop = await page.evaluate(
    () => document.querySelector('.diagram-frame')?.shadowRoot?.querySelectorAll('[data-gv-flow]').length ?? 0,
  );
  if (report.flow.afterStop !== 0) failures.push('arrange: Stop left connectors marked');

  // Undo takes the whole arrangement back out of the source.
  await page.click('.monaco-editor');
  await page.keyboard.press('Control+Z');
  await page.waitForTimeout(1500);
  const undone = await readTail();
  report.undo = { blockGone: !undone.includes('graphver:positions') };
  if (!report.undo.blockGone) failures.push('arrange: undo left the positions block in the source');
} catch (cause) {
  failures.push(`arrange: ${String(cause.message ?? cause).split('\n')[0]}`);
}

await browser.close();
if (errors.length > 0) failures.push(`browser errors: ${errors.join(' | ').slice(0, 300)}`);
console.log(JSON.stringify({ ...report, failures }, null, 1));
if (failures.length > 0) process.exitCode = 1;
