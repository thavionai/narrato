import { test, expect, type Page } from '@playwright/test';

const SAMPLE =
  'Hello world from the smoke test. Narrato reads text aloud line by line. ' +
  'This sample has several sentences so the reader has content. ' +
  'The last sentence closes the sample.';

async function loadTextDoc(page: Page) {
  await page.getByRole('button', { name: '📝 Text' }).click();
  await page.getByPlaceholder(/Paste any text/).fill(SAMPLE);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('.paper')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('all tabs render', async ({ page }) => {
  for (const name of ['🌐 Website', '📄 Book', '📝 Text', '✨ AI', '🎤 Translate', '🛟 Support']) {
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: /History/ })).toBeVisible();
});

test('paste text reads: document, highlight, controls', async ({ page }) => {
  await loadTextDoc(page);
  await expect(page.locator('.line').first()).toContainText('Hello world');
  // Auto-play marks the first line as current even in headless.
  await expect(page.locator('.line.current')).toHaveCount(1);
  for (const name of [/Read aloud|Read summary/, /Pause/, /Stop/]) {
    await expect(page.getByRole('button', { name })).toBeVisible();
  }
  // Sleep timer + offline storage indicator (text docs store automatically).
  await expect(page.locator('.controls', { hasText: '⏲ Sleep' })).toBeVisible();
  await expect(page.locator('.offline-badge')).toBeVisible();
});

test('history persists across reload via IndexedDB', async ({ page }) => {
  await loadTextDoc(page);
  await page.waitForTimeout(400); // fire-and-forget IndexedDB write
  await page.reload();
  await page.getByRole('button', { name: /History/ }).click();
  await page.getByRole('button', { name: /Stories/ }).click();
  await expect(page.locator('.history-item')).toHaveCount(1);
  await expect(page.locator('.history-title')).toContainText('Hello world');
});

test('player settings persist across reload', async ({ page }) => {
  await loadTextDoc(page);
  await page.locator('.controls input[type="range"]').first().fill('1.5');
  await expect(page.locator('.controls label', { hasText: 'Speed' })).toContainText('1.5×');
  await page.waitForTimeout(200);
  await page.reload();
  await loadTextDoc(page);
  await expect(page.locator('.controls label', { hasText: 'Speed' })).toContainText('1.5×');
});

test('share target loads shared text', async ({ page }) => {
  await page.goto('/?title=Shared%20note&text=Hello%20shared%20world.%20This%20came%20from%20the%20share%20sheet.');
  await expect(page.locator('.paper')).toBeVisible();
  await expect(page.locator('.line').first()).toContainText('Hello shared world');
});

test('website tab rejects an invalid URL with a friendly error', async ({ page }) => {
  await page.getByPlaceholder('https://example.com/article').fill('not a real url %%%');
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('.error')).toBeVisible();
});

test('AI tab: setup card and key validation copy', async ({ page }) => {
  await page.getByRole('button', { name: /✨ AI/ }).click();
  await expect(page.getByText('Connect your AI')).toBeVisible();
  await expect(page.locator('.ai-card')).toHaveCount(4);
  await page.getByRole('button', { name: 'Validate & Continue' }).click();
  await expect(page.getByText('Paste your API key first.')).toBeVisible();
});

test('translate tab: same-language pairs are blocked', async ({ page }) => {
  await page.getByRole('button', { name: '🎤 Translate' }).click();
  const selects = page.locator('.trans-langs select');
  await selects.nth(0).selectOption({ label: 'English (US)' });
  await selects.nth(1).selectOption({ label: 'English (UK)' });
  await expect(page.locator('.talk')).toBeDisabled();
  await expect(page.getByText('Pick two different languages')).toBeVisible();
});

test('support tab: report form and coffee button', async ({ page }) => {
  await page.getByRole('button', { name: '🛟 Support' }).click();
  await expect(page.getByText('Support & feedback')).toBeVisible();
  // Send is disabled until a message is written.
  await expect(page.getByRole('button', { name: /Send email/ })).toBeDisabled();
  await page.locator('.support-text').fill('Test feedback message');
  await expect(page.getByRole('button', { name: /Send email/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Buy me a coffee/ })).toBeVisible();
});

test('OCR language picker appears for scanned PDFs', async ({ page }) => {
  // A tiny valid-but-textless PDF triggers the OCR offer path.
  const emptyPdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj
xref
0 4
trailer<</Size 4/Root 1 0 R>>
%%EOF`;
  await page.getByRole('button', { name: '📄 Book' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'scanned.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(emptyPdf),
  });
  await expect(page.getByText(/looks scanned/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.ocr-row select')).toBeVisible();
  await expect(page.locator('.ocr-row select option')).toHaveCount(24);
});
