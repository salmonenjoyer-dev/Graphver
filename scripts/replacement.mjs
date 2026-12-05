import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const failures = [];
const errors = [];
const checks = [];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

function check(ok, message) {
  if (ok) {
    checks.push(message);
    console.log(`ok   ${message}`);
  } else {
    failures.push(message);
    console.log(`FAIL ${message}`);
  }
}

/** Monaco renders spaces as non-breaking spaces; compare words, not whitespace. */
const sourceText = (target = page) =>
  target.evaluate(() =>
    (document.querySelector('.monaco-editor .view-lines')?.textContent ?? '').replace(/\u00a0/g, ' '),
  );

async function waitForSource(target, fragment, timeout = 8000) {
  await target.waitForFunction(
    (value) =>
      (document.querySelector('.monaco-editor .view-lines')?.textContent ?? '').replace(/\u00a0/g, ' ').includes(value),
    fragment,
    { timeout },
  );
}

async function closeLibrary(target = page) {
  const close = target.locator('.library button[aria-label="Close the library"]');
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await target.waitForTimeout(150);
  }
}

async function openLibrary(target = page) {
  await target.getByRole('button', { name: 'Library', exact: true }).click();
  await target.waitForSelector('.library');
}

async function pickExample(title, target = page) {
  await openLibrary(target);
  await target.locator('.lib-item[data-kind="example"]', { hasText: title }).locator('.lib-main').click();
  await target.waitForTimeout(700);
}

async function pickSaved(name, target = page) {
  await openLibrary(target);
  await target.locator('.lib-item[data-kind="saved"]', { hasText: name }).locator('.lib-main').click();
  await target.waitForTimeout(700);
}

async function saveAs(name, target = page) {
  await openLibrary(target);
  await target.fill('input[aria-label="Diagram name"]', name);
  await target.click('button[aria-label="Save diagram"]');
  await target.waitForTimeout(600);
  await closeLibrary(target);
}

/** Enough of an edit to make the bench dirty, then let the recovery draft settle. */
async function edit(target = page, text = '\n%% dirty') {
  await target.click('.monaco-editor');
  await target.keyboard.press('Control+End');
  await target.keyboard.type(text);
  await target.waitForTimeout(900);
}

const promptOpen = (target = page) => target.locator('#replace-title').isVisible().catch(() => false);
const promptCopy = (target = page) => target.textContent('#replace-copy');
const docTitle = (target = page) => target.textContent('.doc-name');
const formatLabel = (target = page) => target.textContent('.fmt-button');
const libraryOpen = (target = page) => target.locator('.library').isVisible().catch(() => false);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sheet-canvas svg, .sheet-error', { timeout: 30000 });
  await closeLibrary();

  /* ---- a clean source is replaced without a prompt ---- */
  await pickExample('Request lifecycle');
  check(!(await promptOpen()), 'clean source opened an example without a prompt');
  check((await docTitle()).includes('Request lifecycle'), 'clean open replaced the document identity');

  /* ---- a dirty example asks, and cancel keeps everything ---- */
  await edit();
  const beforeSource = await sourceText();
  const beforeFormat = await formatLabel();
  const beforeTitle = await docTitle();
  await openLibrary();
  await page.locator('.lib-item[data-kind="example"]', { hasText: 'Schema sketch' }).locator('.lib-main').click();
  await page.waitForSelector('#replace-title', { timeout: 5000 }).catch(() => undefined);
  check(await promptOpen(), 'dirty example asked before replacing');
  check((await promptCopy()).includes('Schema sketch'), 'prompt named the example');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(500);
  check(!(await promptOpen()), 'cancel closed the prompt');
  check((await sourceText()) === beforeSource, 'cancel kept the source');
  check((await formatLabel()) === beforeFormat, 'cancel kept the format');
  check((await docTitle()) === beforeTitle, 'cancel kept the document identity');
  check(await libraryOpen(), 'cancel returned to the Library where the choice was made');
  await closeLibrary();

  /* ---- a dirty saved document asks; discard opens the other one ---- */
  await saveAs('Dirty example');
  await pickExample('Schema sketch');
  await saveAs('Second doc');
  await pickSaved('Dirty example');
  check(!(await promptOpen()), 'opening a clean saved document did not ask');

  await edit(page, '\n%% more');
  await openLibrary();
  await page.locator('.lib-item[data-kind="saved"]', { hasText: 'Second doc' }).locator('.lib-main').click();
  await page.waitForSelector('#replace-title', { timeout: 5000 }).catch(() => undefined);
  check(await promptOpen(), 'dirty saved document asked before replacing');
  check((await promptCopy()).includes('Second doc'), 'prompt named the saved document');

  await page.getByRole('button', { name: 'Discard and open' }).click();
  await page.waitForTimeout(700);
  check(!(await promptOpen()), 'discard closed the prompt');
  check((await docTitle()).includes('Second doc'), 'discard opened the saved document');
  check(!(await sourceText()).includes('%% more'), 'discard dropped the old source');

  /* ---- save first keeps the work in its document, then opens the target ---- */
  await edit(page, '\n%% save-me');
  await openLibrary();
  await page.locator('.lib-item[data-kind="saved"]', { hasText: 'Dirty example' }).locator('.lib-main').click();
  await page.waitForSelector('#replace-title', { timeout: 5000 }).catch(() => undefined);
  check(await promptOpen(), 'save and open asked first');

  await page.getByRole('button', { name: 'Save and open' }).click();
  await page.waitForTimeout(1200);
  check(!(await promptOpen()), 'save and open closed the prompt');
  check((await docTitle()) === 'Dirty example', 'save and open opened the requested drawing');

  // The edit belonged to Second doc, so reopening it proves the save landed there.
  await pickSaved('Second doc');
  await waitForSource(page, '%% save-me').catch(() => undefined);
  check(!(await promptOpen()), 'save and open left the saved document clean');
  check((await sourceText()).includes('%% save-me'), 'save and open kept the saved edit in its document');

  /* ---- a link dropped into an open tab asks; cancel drops the link ---- */
  await page.click('text=Share');
  await page.waitForSelector('#share-link', { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('#share-link')?.value.startsWith('http'), {
    timeout: 15000,
  });
  const shareUrl = await page.inputValue('#share-link');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  await edit(page, '\n%% share-dirty');
  const shareBefore = await sourceText();
  await page.goto(shareUrl);
  await page.waitForSelector('#replace-title', { timeout: 5000 }).catch(() => undefined);
  check(await promptOpen(), 'a new share link asked before replacing dirty source');
  check((await promptCopy()).includes('diagram from this link'), 'prompt named the share link');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(500);
  check((await sourceText()) === shareBefore, 'cancelling a share link kept the source');
  check(!page.url().includes('#d='), 'cancelling a share link dropped it from the address bar');

  /* ---- a link followed at boot asks over a recovered draft ---- */
  await page.goto(shareUrl);
  await page.waitForSelector('#replace-title', { timeout: 5000 }).catch(() => undefined);
  await page.getByRole('button', { name: 'Discard and open' }).click();
  await page.waitForTimeout(700);
  check(!page.url().includes('#d='), 'opening a share link dropped it from the address bar');
  await edit(page, '\n%% boot-dirty');
  const draftSource = await sourceText();

  const bootPage = await context.newPage();
  bootPage.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  bootPage.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await bootPage.goto(shareUrl, { waitUntil: 'networkidle' });
  // A share link boots the read-only view; entering the studio is the explicit
  // replacement the guard has to ask about over the recovered draft.
  await bootPage.getByRole('button', { name: 'Open in studio' }).first().click();
  await bootPage.waitForSelector('#replace-title', { timeout: 15000 }).catch(() => undefined);
  check(await promptOpen(bootPage), 'entering the studio over a recovered draft asked before the link replaced it');
  await bootPage
    .waitForFunction(() => (document.querySelector('.monaco-editor .view-lines')?.textContent ?? '').length > 0, undefined, {
      timeout: 10000,
    })
    .catch(() => undefined);
  check((await sourceText(bootPage)).includes('%% boot-dirty'), 'the studio kept the recovered draft while asking');

  await bootPage.getByRole('button', { name: 'Cancel' }).click();
  await bootPage.waitForTimeout(500);
  check((await sourceText(bootPage)) === draftSource, 'boot cancel kept the recovered source');
  check(!bootPage.url().includes('#d='), 'boot cancel dropped the link from the address bar');
  await bootPage.close();

  const unexpected = errors.filter((message) => !/Failed to load resource/.test(message));
  check(unexpected.length === 0, `browser reported no errors${unexpected.length ? `: ${unexpected.join(' | ').slice(0, 300)}` : ''}`);
} finally {
  await browser.close();
}

console.log(JSON.stringify({ checks: checks.length, failures }, null, 1));
if (failures.length > 0) process.exitCode = 1;
