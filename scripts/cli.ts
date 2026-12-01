/**
 * TapeShift CLI. Encode and decode run in separate processes, so this also proves that decoding
 * needs nothing but the WAV file.
 *
 *   npm run tapeshift -- encode <file> <out.wav> [--profile reliable|fast] [--password-env VAR]
 *   npm run tapeshift -- decode <in.wav> <out-dir> [--password-env VAR]
 *   npm run tapeshift -- inspect <in.wav>
 *
 * Passwords are read from an environment variable so they never appear in shell history.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { decodeRecording, encodeFile, isProfileId, PROFILE_LIST, sha256, toHex, unknownProfileMessage, type ProfileId } from '../src/codec/index';

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

/** No --profile flag: reliable. A flag without a value or with an unknown value is an error (checked before any file is read). */
function profileArg(args: string[]): { profile: ProfileId } | { error: string } {
  const i = args.indexOf('--profile');
  if (i < 0) return { profile: 'reliable' };
  const value = args[i + 1];
  if (value === undefined) return { error: `Missing value for --profile. Valid profiles: ${PROFILE_LIST.map((p) => p.id).join(', ')}.` };
  return isProfileId(value) ? { profile: value } : { error: unknownProfileMessage(value) };
}

function password(args: string[]): string | undefined {
  const env = flag(args, '--password-env');
  if (!env) return undefined;
  const v = process.env[env];
  if (!v) throw new Error(`Environment variable ${env} is empty.`);
  return v;
}

async function main(): Promise<number> {
  const [cmd, a, b, ...rest] = process.argv.slice(2);
  const args = [a ?? '', b ?? '', ...rest];
  if (cmd === 'encode' && a && b) {
    const choice = profileArg(args);
    if ('error' in choice) {
      console.error(choice.error);
      return 1;
    }
    const { profile } = choice;
    const bytes = new Uint8Array(readFileSync(a));
    const pw = password(args);
    const res = await encodeFile({ bytes, name: basename(a) }, { profile, ...(pw ? { password: pw } : {}) });
    writeFileSync(b, res.wav);
    const s = res.stats;
    console.log(`input   ${a}  ${bytes.length} B  sha256 ${toHex(await sha256(bytes))}`);
    console.log(`output  ${b}  ${s.wavBytes} B  ${s.durationSec.toFixed(2)} s  ${s.sampleRate} Hz  16-bit mono`);
    console.log(
      `profile ${s.profile} (${s.baud} Bd)  frames ${s.dataFrames}+${s.parityFrames}  compressed=${s.compressed}  encrypted=${s.encrypted}`,
    );
    console.log(`net     ${s.netBitsPerSecond.toFixed(0)} bit/s of file data  encode ${s.encodeMs.toFixed(0)} ms`);
    return 0;
  }
  if ((cmd === 'decode' || cmd === 'inspect') && a) {
    const wav = new Uint8Array(readFileSync(a));
    const pw = password(args);
    const r = await decodeRecording(wav, pw ? { password: pw } : {});
    const t = r.totals;
    console.log(`status  ${r.status}${r.error ? `  (${r.error.code}: ${r.error.detail ?? r.error.message})` : ''}`);
    if (r.wav) console.log(`wav     ${r.wav.sampleRate} Hz  ${r.wav.channels} ch  ${r.wav.bitsPerSample}-bit ${r.wav.format}  ${r.wav.durationSec.toFixed(2)} s`);
    if (r.profile) {
      const speed =
        r.speedRatio !== undefined
          ? `speed x${r.speedRatio.toFixed(4)}  leader ${r.leaderHz?.toFixed(1) ?? '-'} Hz`
          : 'speed not measured (no leader tone; nominal speed assumed)';
      console.log(`signal  profile ${r.profile}  ${speed}  SNR~${r.snrDbEstimate?.toFixed(1) ?? '-'} dB (estimate)`);
      console.log(
        `frames  ${t.framesDecoded} decoded (${t.framesCorrected} corrected), ${t.framesRebuilt} rebuilt, ${t.framesLost} lost of ${(r.dataFrames ?? 0) + (r.parityFrames ?? 0)}; raw bit errors ${t.rawBitErrors}/${t.bitsChecked}`,
      );
    }
    for (const w of r.warnings) console.log(`warning ${w}`);
    console.log(`time    ${r.timings.totalMs.toFixed(0)} ms`);
    if (r.file) {
      console.log(`file    ${r.file.name}  ${r.file.bytes.length} B  ${r.file.mime}`);
      console.log(`sha256  expected ${toHex(r.file.sha256Expected)}`);
      console.log(`sha256  actual   ${toHex(r.file.sha256Actual)}  ${toHex(r.file.sha256Actual) === toHex(r.file.sha256Expected) ? 'MATCH' : 'MISMATCH'}`);
      if (cmd === 'decode' && b) {
        mkdirSync(b, { recursive: true });
        const out = join(b, r.file.name);
        writeFileSync(out, r.file.bytes);
        console.log(`wrote   ${out}`);
      }
    }
    return r.status === 'recovered' ? 0 : 2;
  }
  console.error('usage: tapeshift encode <file> <out.wav> [--profile reliable|fast] [--password-env VAR]');
  console.error('       tapeshift decode <in.wav> <out-dir> [--password-env VAR]');
  console.error('       tapeshift inspect <in.wav>');
  return 1;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
