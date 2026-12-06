/**
 * Closing the Library is the same first step in every browser check: the
 * panel opens itself on a first visit and covers the bench's own controls.
 */
export async function closeLibrary(page) {
  const close = page.locator('.library button[aria-label="Close the library"]');
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await page.waitForTimeout(150);
  }
}
