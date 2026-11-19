import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const shots = process.env.SCREENSHOTS ? 'docs/screenshots' : null;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const sampleNote = readFileSync('public/samples/field-notes.txt');

function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function shot(page: Page, name: string) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
}

test('judge journey: encode -> download -> fresh browser context -> decode -> identical bytes', async ({ browser }, info) => {
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  const errorsA = watchConsole(a);
  await a.goto('/');
  await shot(a, '01-home');
  await a.getByRole('button', { name: 'field-notes.txt' }).click();
  await a.getByRole('button', { name: /Store to tape/ }).click();
  await expect(a.getByText('Recording ready')).toBeVisible();
  await shot(a, '02-store-result');
  const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Download WAV' }).click()]);
  const wavPath = info.outputPath('field-notes.tapeshift.wav');
  await download.saveAs(wavPath);
  expect(download.suggestedFilename()).toBe('field-notes.tapeshift.wav');
  expect(errorsA).toEqual([]);
  await ctxA.close();

  // A brand-new context shares no memory, storage or cache with the encoder session.
  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  const errorsB = watchConsole(b);
  await b.goto('/');
  await b.getByRole('tab', { name: /Recover from Tape/ }).click();
  await b.locator('input[type=file][accept*=".wav"]').first().setInputFiles(wavPath);
  await expect(b.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(b.getByText('Match', { exact: true })).toBeVisible();
  await shot(b, '03-recover-result');
  const [out] = await Promise.all([b.waitForEvent('download'), b.getByRole('button', { name: 'Download', exact: true }).click()]);
  const outPath = info.outputPath('recovered.txt');
  await out.saveAs(outPath);
  expect(out.suggestedFilename()).toBe('field-notes.txt');
  expect(sha(readFileSync(outPath))).toBe(sha(sampleNote));
  expect(errorsB).toEqual([]);
  await ctxB.close();
});

test('guided demo survives a real page reload', async ({ page }, info) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Try the 60-second demo/ }).click();
  await page.getByRole('button', { name: 'field-notes.txt' }).click();
  await page.getByRole('button', { name: /Store to tape/ }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download WAV' }).click()]);
  const wavPath = info.outputPath('demo.wav');
  await download.saveAs(wavPath);
  await page.getByRole('button', { name: 'Reload now' }).click();
  await page.waitForLoadState('load');
  await expect(page.getByText('Recording ready')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Recover from Tape/ })).toHaveAttribute('aria-selected', 'true');
  await page.locator('input[type=file][accept*=".wav"]').first().setInputFiles(wavPath);
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('The file came back from sound alone')).toBeVisible();
  expect(errors).toEqual([]);
});

test('sample recordings decode, including the worn one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /Recover from Tape/ }).click();
  await page.getByRole('button', { name: /Worn recording/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('See the bits')).toBeVisible();
});

test('Signal Lab: recoverable damage and an honest failure', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await page.getByRole('tab', { name: /Signal Lab/ }).click();
  await page.getByRole('button', { name: /Generate from sample note/ }).click();
  await expect(page.getByText(/Clean decode: verified/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Two tape dropouts' }).click();
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/frame\(s\) rebuilt from parity/)).toBeVisible();
  await shot(page, '04-lab-dropouts');
  await page.getByRole('button', { name: 'Beyond the limit: -6 dB SNR' }).click();
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await expect(page.getByText('Not recovered')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('No file is offered, because it could not be verified.')).toBeVisible();
  await shot(page, '05-lab-failure');
  expect(errors).toEqual([]);
});

test('password protection: locked, wrong password, right password', async ({ browser }, info) => {
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await a.goto('/');
  await a.getByRole('button', { name: 'tiny-cassette.png' }).click();
  await a.getByRole('switch', { name: /Password protection/ }).click();
  await a.getByLabel('Password', { exact: true }).fill('kiroween-2026');
  await a.getByLabel('Confirm').fill('kiroween-2026');
  await a.getByRole('button', { name: /Store to tape/ }).click();
  await expect(a.getByText('Recording ready')).toBeVisible({ timeout: 60_000 });
  const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Download WAV' }).click()]);
  const wavPath = info.outputPath('locked.wav');
  await download.saveAs(wavPath);
  await ctxA.close();

  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await b.goto('/');
  await b.getByRole('tab', { name: /Recover from Tape/ }).click();
  await b.locator('input[type=file][accept*=".wav"]').first().setInputFiles(wavPath);
  await expect(b.getByText('Password protected')).toBeVisible({ timeout: 60_000 });
  await b.getByPlaceholder('Password').fill('wrong-password');
  await b.getByRole('button', { name: 'Unlock' }).click();
  await expect(b.getByText('Could not unlock')).toBeVisible({ timeout: 60_000 });
  await b.getByPlaceholder('Password').fill('kiroween-2026');
  await b.getByRole('button', { name: 'Unlock' }).click();
  await expect(b.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(b.getByRole('img', { name: 'Preview of tiny-cassette.png' })).toBeVisible();
  await shot(b, '06-password-unlocked');
  await ctxB.close();
});

test('mobile layout: no horizontal overflow on any tab (390 x 844)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = watchConsole(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'field-notes.txt' }).click();
  await page.getByRole('button', { name: /Store to tape/ }).click();
  await expect(page.getByText('Recording ready')).toBeVisible();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await shot(page, '07-mobile-store');
  for (const tab of [/Recover from Tape/, /Signal Lab/, /How it works/]) {
    await page.getByRole('tab', { name: tab }).click();
    expect(await overflow(), `overflow on ${tab}`).toBeLessThanOrEqual(0);
  }
  await page.getByRole('tab', { name: /Recover from Tape/ }).click();
  await page.getByRole('button', { name: /Clean recording/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  expect(await overflow()).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
  await ctx.close();
});
