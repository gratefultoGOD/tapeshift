/**
 * I3 measurement: peak memory (maxRSS) and time of one worker-equivalent decode request, in a fresh Node process.
 *   npx tsx scripts/measure-decode-memory.ts prepare             writes out/memory-599s.wav (deterministic noise, 599 s, 48 kHz)
 *   npx tsx scripts/measure-decode-memory.ts run two-parse       old worker path: decodeRecording, then parseWav again for the view
 *   npx tsx scripts/measure-decode-memory.ts run single-parse    new worker path: decodeRecordingWithAudio, view from its samples
 * Noise makes the demodulator analyse the whole recording (worst case). Run each mode in its own process.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as codec from '../src/codec/index';
import { mulberry32 } from '../src/codec/prng';
import { view } from '../src/worker/view';

const PATH = 'out/memory-599s.wav';
const [mode, variant] = process.argv.slice(2);

if (mode === 'prepare') {
  const fs = 48000;
  const x = new Float32Array(fs * 599);
  const rnd = mulberry32(1);
  for (let i = 0; i < x.length; i++) x[i] = 0.4 * (rnd() - 0.5);
  mkdirSync('out', { recursive: true });
  writeFileSync(PATH, codec.writeWav16(x, fs));
  console.log(`wrote ${PATH}`);
} else if (mode === 'run' && (variant === 'two-parse' || variant === 'single-parse')) {
  const wav = new Uint8Array(readFileSync(PATH));
  const before = process.resourceUsage().maxRSS;
  const t0 = performance.now();
  let status: string;
  if (variant === 'two-parse') {
    const report = await codec.decodeRecording(wav);
    const parsed = codec.parseWav(wav);
    view(parsed.samples, parsed.info.sampleRate);
    status = report.error?.code ?? report.status;
  } else {
    const { report, audio } = await codec.decodeRecordingWithAudio(wav);
    if (audio) view(audio.samples, audio.sampleRate);
    status = report.error?.code ?? report.status;
  }
  const ms = performance.now() - t0;
  const after = process.resourceUsage().maxRSS;
  console.log(
    `${variant}: ${status}  ${(wav.length / 1048576).toFixed(1)} MiB WAV  ${(ms / 1000).toFixed(2)} s  maxRSS ${(before / 1024).toFixed(0)} MiB before decode, ${(after / 1024).toFixed(0)} MiB after`,
  );
} else {
  console.error('usage: measure-decode-memory.ts prepare | run two-parse | run single-parse');
  process.exit(1);
}
