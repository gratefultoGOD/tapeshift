/** Browser checks for the robustness-and-honesty fixes (.kiro/specs/robustness-and-honesty-fixes). */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Minimal 16-bit mono PCM WAV writer, independent of the codec. */
function wav16(samples: Float32Array, rate = 48000): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + i * 2);
  return b;
}

function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Bug 1 froze the main thread; a frozen page never answers this. */
const responsive = (page: Page) =>
  Promise.race([page.evaluate(() => 'responsive'), new Promise<string>((r) => setTimeout(() => r('frozen'), 5000))]);

async function recover(page: Page, name: string, buffer: Buffer) {
  await page.goto('/');
  await page.getByRole('tab', { name: /Recover from Tape/ }).click();
  await page.locator('input[type=file][accept*=".wav"]').first().setInputFiles({ name, mimeType: 'audio/wav', buffer });
}

test('Bug 1: a WAV without samples keeps the page responsive and fails honestly', async ({ page }) => {
  const errors = watchConsole(page);
  await recover(page, 'empty.wav', wav16(new Float32Array(0)));
  await expect(page.getByText('Not recovered')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/The WAV contains no audio samples\./)).toBeVisible();
  expect(await responsive(page)).toBe('responsive');
  expect(errors).toEqual([]);
});

test('Bug 1: Signal Lab survives a zero-sample WAV', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /Signal Lab/ }).click();
  // The Recover page's input is hidden but still in the DOM; the Lab input comes last.
  await page.locator('input[type=file][accept*=".wav"]').last().setInputFiles({ name: 'empty.wav', mimeType: 'audio/wav', buffer: wav16(new Float32Array(0)) });
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await expect(page.getByText('Not recovered')).toBeVisible({ timeout: 30_000 });
  expect(await responsive(page)).toBe('responsive');
});

test('Bug 2: the stage tracker shows where decoding stopped', async ({ page }) => {
  const tone = new Float32Array(96000).map((_, n) => 0.5 * Math.sin((2 * Math.PI * 1800 * n) / 48000));
  await recover(page, 'tone.wav', wav16(tone));
  await expect(page.getByText('Not recovered')).toBeVisible({ timeout: 30_000 });
  const stages = page.locator('ol[aria-label="Decoding stages"] li');
  const states = () => stages.evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
  expect(await states()).toEqual(['done', 'failed', 'not-reached', 'not-reached']);
  await expect(stages.nth(1)).toContainText('failed');

  await page.getByRole('button', { name: /Clean recording/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  expect(await states()).toEqual(['done', 'done', 'done', 'done']);
});

test('Bug 5: speed reads "Not measured" when the leader tone is missing', async ({ page }) => {
  const wav = readFileSync('public/samples/field-notes.tapeshift.wav');
  const n = (wav.length - 44) / 2;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = wav.readInt16LE(44 + i * 2) / 32768;
  // Encoder layout at 48 kHz, Reliable: 0.25 s silence + 1 s leader before frame 0; the last codeword ends
  // 640 (trailer bits) + 9,600 (trailer tone) + 12,000 (silence) samples before the end.
  const leaderless = x.subarray(Math.round(1.27 * 48000), n - 22240 + 4800);
  await recover(page, 'leaderless.wav', wav16(leaderless));
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Not measured', { exact: true })).toBeVisible();
  await expect(page.getByText('no leader tone · nominal speed assumed')).toBeVisible();
});

test('Bug 6: Signal Lab keeps the seed of the run it shows', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /Signal Lab/ }).click();
  await page.getByRole('button', { name: /Generate from sample note/ }).click();
  await expect(page.getByText(/Clean decode: verified/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Two tape dropouts' }).click();
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  await page.getByLabel('Seed').fill('8');
  await expect(page.locator('[data-run-seed]')).toHaveText('7');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Damaged WAV/ }).click()]);
  expect(download.suggestedFilename()).toBe('damaged-seed7.wav');
});

test('Bug 8: a failed sample download shows a message', async ({ page }) => {
  await page.route('**/samples/field-notes.txt', (r) => r.fulfill({ status: 404, body: 'gone' }));
  await page.goto('/');
  await page.getByRole('button', { name: 'field-notes.txt' }).click();
  await expect(page.getByText('Could not load samples/field-notes.txt (404).')).toBeVisible();
});

test('Bug 8: without Web Crypto, loading a file explains why', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'field-notes.txt' }).click();
  await expect(page.getByText(/Web Crypto\) is not available here/)).toBeVisible();
});

test('Bug 8: Signal Lab reports a failed clean decode and still shows the damaged run', async ({ page }) => {
  // Test-only: answer every plain "decode" request with a worker error; "encode" and "impair" pass through.
  await page.addInitScript(() => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]) {
      const m = message as { op?: string; id?: number };
      if (m && m.op === 'decode') {
        setTimeout(() => this.onmessage?.(new MessageEvent('message', { data: { id: m.id, kind: 'error', code: 'INTERNAL', message: 'Simulated worker failure.' } })), 0);
        return;
      }
      return (original as (...a: unknown[]) => void).apply(this, [message, ...rest]);
    } as typeof Worker.prototype.postMessage;
  });
  await page.goto('/');
  await page.getByRole('tab', { name: /Signal Lab/ }).click();
  await page.getByRole('button', { name: /Generate from sample note/ }).click();
  await expect(page.getByText('Clean decode failed: Simulated worker failure.')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /Damage and decode/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
});

test('slide switch: the knob sits left when off, right when on, and never leaves its track', async ({ page }) => {
  await page.goto('/');
  const track = page.getByRole('switch', { name: /Password protection/ });
  const knob = track.locator('[data-knob]');
  const place = async () => {
    await page.waitForTimeout(250); // let the slide transition finish
    const t = (await track.boundingBox())!;
    const k = (await knob.boundingBox())!;
    expect(k.x).toBeGreaterThanOrEqual(t.x);
    expect(k.x + k.width).toBeLessThanOrEqual(t.x + t.width + 0.5);
    return k.x + k.width / 2 < t.x + t.width / 2 ? 'left' : 'right';
  };
  await expect(track).toHaveAttribute('aria-checked', 'false');
  expect(await place()).toBe('left');
  await track.click();
  await expect(track).toHaveAttribute('aria-checked', 'true');
  expect(await place()).toBe('right');
});

test('Bug 9: every frame status has its own shape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /Recover from Tape/ }).click();
  await page.getByRole('button', { name: /Worn recording/ }).click();
  await expect(page.getByText('Recovered and verified')).toBeVisible({ timeout: 60_000 });
  const legend = await page.locator('[data-legend] [data-glyph]').evaluateAll((els) => els.map((e) => e.getAttribute('data-glyph')));
  expect(new Set(legend).size).toBe(4);
  const cells = await page
    .locator('button[data-status]')
    .evaluateAll((els) => els.map((e) => [e.getAttribute('data-status'), e.querySelector('[data-glyph]')?.getAttribute('data-glyph')]));
  expect(cells.length).toBeGreaterThan(0);
  const expected: Record<string, string> = { clean: 'check', corrected: 'stitch', rebuilt: 'ghost', lost: 'grave' };
  for (const [status, glyph] of cells) expect(glyph).toBe(expected[status!]);
});
