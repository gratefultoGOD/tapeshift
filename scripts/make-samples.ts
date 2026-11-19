/**
 * Generates the bundled sample recordings with the real encoder and the seeded impairment simulator,
 * then verifies that each one decodes to the original file. Runs before `dev` and `build`.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeRecording, encodeFile, parseWav, writeWav16 } from '../src/codec/index';
import { applyImpairments } from '../src/codec/impairments';
import { PRESETS } from '../src/codec/presets';

const dir = 'public/samples';
const source = new Uint8Array(readFileSync(`${dir}/field-notes.txt`));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

const enc = await encodeFile({ bytes: source, name: 'field-notes.txt', mime: 'text/plain' }, { profile: 'reliable' });
writeFileSync(`${dir}/field-notes.tapeshift.wav`, enc.wav);

const worn = PRESETS.find((p) => p.id === 'worn-tape')!;
const damaged = applyImpairments(parseWav(enc.wav).samples, 48000, { ...worn.settings, seed: 7 });
const wornWav = writeWav16(damaged.samples, 48000);
writeFileSync(`${dir}/field-notes.worn.wav`, wornWav);

for (const [name, wav] of [
  ['field-notes.tapeshift.wav', enc.wav],
  ['field-notes.worn.wav', wornWav],
] as const) {
  const r = await decodeRecording(wav);
  const ok = r.status === 'recovered' && sha(r.file!.bytes) === sha(source);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${wav.length} B  ${r.status}  corrected ${r.totals.correctedBytes} B`);
  if (!ok) process.exit(1);
}
