/** Statelessness: encode and decode in two separate OS processes, compare SHA-256 of the files on disk. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeFile, parseWav, writeWav16 } from './index';
import { seededBytes } from './prng';

const tsxCli = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const cli = (...args: string[]) =>
  spawnSync(process.execPath, [tsxCli, 'scripts/cli.ts', ...args], { encoding: 'utf8', env: { ...process.env } });
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

describe('CLI cross-process round trip', () => {
  it('decodes a WAV in a fresh process with no shared state', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tapeshift-'));
    const input = join(dir, 'input.bin');
    writeFileSync(input, seededBytes(1500, 8));
    const wav = join(dir, 'tape.wav');
    const enc = cli('encode', input, wav, '--profile', 'fast');
    expect(enc.status, enc.stderr).toBe(0);
    const outDir = join(dir, 'out');
    const dec = cli('decode', wav, outDir);
    expect(dec.status, dec.stdout + dec.stderr).toBe(0);
    expect(dec.stdout).toMatch(/MATCH/);
    expect(sha(join(outDir, 'input.bin'))).toBe(sha(input));
  });

  it('exits non-zero for a non-TapeShift WAV', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tapeshift-'));
    const bogus = join(dir, 'bogus.wav');
    writeFileSync(bogus, 'RIFF....WAVEjunk');
    const dec = cli('decode', bogus, join(dir, 'o'));
    expect(dec.status).not.toBe(0);
  });

  it.each([
    [['--profile', 'turbo'], /Unknown profile "turbo"\. Valid profiles: reliable, fast\./],
    [['--profile', 'toString'], /Unknown profile "toString"/],
    [['--profile', ''], /Unknown profile ""/],
    [['--profile'], /Missing value for --profile\. Valid profiles: reliable, fast\./],
  ])('rejects %j before encoding and writes nothing (Bug 7)', (flags, message) => {
    const dir = mkdtempSync(join(tmpdir(), 'tapeshift-'));
    const input = join(dir, 'in.bin');
    writeFileSync(input, 'x');
    const wav = join(dir, 'out.wav');
    const r = cli('encode', input, wav, ...flags);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(existsSync(wav)).toBe(false);
  });

  it('says when speed was not measured (Bug 5)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tapeshift-'));
    const enc = await encodeFile({ bytes: seededBytes(400, 2), name: 'l.bin' });
    const x = parseWav(enc.wav).samples;
    const wav = join(dir, 'leaderless.wav');
    writeFileSync(wav, writeWav16(x.slice(Math.round(1.3 * 48000), enc.frames.at(-1)!.endSample + 4800), 48000));
    const r = cli('inspect', wav);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain('speed not measured (no leader tone; nominal speed assumed)');
    expect(r.stdout).not.toContain('speed x');
  });

  it('reads the password from an environment variable, never from argv', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tapeshift-'));
    const input = join(dir, 'note.txt');
    writeFileSync(input, 'locked note');
    const wav = join(dir, 'locked.wav');
    const env = { ...process.env, TS_PW: 'cassette-key' };
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [tsxCli, 'scripts/cli.ts', ...args], { encoding: 'utf8', env });
    expect(run('encode', input, wav, '--password-env', 'TS_PW').status).toBe(0);
    expect(run('decode', wav, join(dir, 'o1')).stdout).toMatch(/needs-password/);
    const ok = run('decode', wav, join(dir, 'o2'), '--password-env', 'TS_PW');
    expect(ok.status, ok.stdout).toBe(0);
    expect(readFileSync(join(dir, 'o2', 'note.txt'), 'utf8')).toBe('locked note');
  }, 120_000);
});
