/**
 * Devpost gallery images (1440 x 960, 3:2) of the production build, framed on the costume's key moments.
 *   npm run build && npx tsx scripts/gallery-shots.ts
 * Writes docs/screenshots/devpost/*.png. Uses the installed Chrome, like the e2e suite.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Locator, type Page } from '@playwright/test';
import { preview } from 'vite';

const OUT = 'docs/screenshots/devpost';
/** Hidden tabs keep their content in the DOM, so every lookup is limited to what is on screen. */
const shown = (l: Locator) => l.filter({ visible: true }).first();
const PORT = 4176;

async function frame(page: Page, target: Locator, name: string) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => window.scrollBy(0, -28));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`wrote ${OUT}/${name}.png`);
}

const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
mkdirSync(OUT, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const base = `http://localhost:${PORT}/`;
  await page.goto(base);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/01-deck.png` });
  console.log(`wrote ${OUT}/01-deck.png`);

  await page.getByRole('button', { name: 'field-notes.txt' }).click();
  await page.getByRole('button', { name: /Store to tape/ }).click();
  await shown(page.getByText('Recording ready')).waitFor();
  await page.getByRole('button', { name: 'Play recording' }).click();
  await page.waitForTimeout(1800);
  await frame(page, shown(page.locator('section', { hasText: 'Recording ready' })), '02-recording');
  await page.getByRole('button', { name: 'Pause' }).click();

  await page.getByRole('tab', { name: /Recover from Tape/ }).click();
  await page.getByRole('button', { name: /Worn recording/ }).click();
  await shown(page.getByText('Recovered and verified')).waitFor({ timeout: 60_000 });
  await frame(page, page.getByRole('status').filter({ hasText: 'Recovered and verified' }), '03-verified');
  await frame(page, shown(page.locator('section', { hasText: 'Signal and repair report' })), '04-signal-report');

  await page.getByRole('tab', { name: /Signal Lab/ }).click();
  await page.getByRole('button', { name: /Generate from sample note/ }).click();
  await page.getByText(/Clean decode: verified/).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Two tape dropouts' }).click();
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await shown(page.getByText('Recovered and verified')).waitFor({ timeout: 60_000 });
  await frame(page, shown(page.locator('section', { hasText: 'Signal and repair report' })), '05-risen-from-parity');

  await page.getByRole('button', { name: 'Beyond the limit: 10 dropouts' }).click();
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await shown(page.getByText('Not recovered')).waitFor({ timeout: 60_000 });
  await frame(page, page.getByRole('alert').filter({ hasText: 'Not recovered' }), '06-unverified');

  await page.getByRole('tab', { name: /How it works/ }).click();
  await frame(page, page.getByRole('tablist'), '07-costume-notes');
} finally {
  await browser.close();
  await server.close();
}
