/**
 * WAV writer (mono 16-bit PCM, only `fmt ` + `data`) and a defensive parser for WAVs coming back
 * from audio editors: PCM 8/16/24/32-bit, IEEE float 32/64-bit, WAVE_FORMAT_EXTENSIBLE, 1-8 channels.
 */
import { TapeShiftError } from './errors';
import { MAX_AUDIO_FRAMES, MAX_AUDIO_SECONDS, MAX_SAMPLE_RATE, MAX_WAV_BYTES, MIN_SAMPLE_RATE } from './profiles';

const FORMAT_PCM = 1;
const FORMAT_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;
const MAX_CHUNKS = 64;

export function writeWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const v = new DataView(out.buffer);
  const ascii = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, FORMAT_PCM, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return out;
}

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  format: 'pcm' | 'float';
  /** Frames (samples per channel) actually decoded. */
  frames: number;
  durationSec: number;
  chunks: string[];
  warnings: string[];
  /** 0-based channel decoded on its own because the channels cancel when mixed. Absent for mono and for the mix. */
  decodedChannel?: number;
}

export interface ParsedWav {
  info: WavInfo;
  /** Mono mix in [-1, 1]. */
  samples: Float32Array;
}

function fourcc(b: Uint8Array, off: number): string {
  return String.fromCharCode(b[off]!, b[off + 1]!, b[off + 2]!, b[off + 3]!);
}

/** Four printable ASCII bytes and a size that fits in the file: what a real chunk header after an empty data chunk looks like. */
function plausibleChunkHeader(b: Uint8Array, v: DataView, off: number): boolean {
  if (off + 8 > b.length) return false;
  for (let i = 0; i < 4; i++) if (b[off + i]! < 0x20 || b[off + i]! > 0x7e) return false;
  return off + 8 + v.getUint32(off + 4, true) <= b.length;
}

const clampFinite = (s: number) => (Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0);

export function parseWav(bytes: Uint8Array): ParsedWav {
  if (!(bytes instanceof Uint8Array)) throw new TapeShiftError('WAV_INVALID', 'Input must be bytes.');
  if (bytes.length > MAX_WAV_BYTES) throw new TapeShiftError('INPUT_TOO_LARGE', 'WAV file exceeds 200 MiB.');
  if (bytes.length < 12) throw new TapeShiftError('WAV_INVALID', 'File is too short to be a WAV.');
  if (fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WAVE') {
    throw new TapeShiftError('WAV_INVALID', 'Missing RIFF/WAVE signature.');
  }
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const warnings: string[] = [];
  const chunks: string[] = [];
  const riffSize = v.getUint32(4, true);
  const riffEnd = Math.min(bytes.length, 8 + riffSize);
  if (8 + riffSize > bytes.length) warnings.push('RIFF size is larger than the file (file may be truncated).');

  let fmt: { format: number; channels: number; sampleRate: number; bits: number; blockAlign: number } | null = null;
  let dataOff = -1;
  let dataLen = 0;
  let off = 12;
  let count = 0;
  /** Returns true when the scan ended because the next chunk header did not fit before `end`. */
  const scan = (end: number): boolean => {
    while (off + 8 <= end) {
      if (count++ >= MAX_CHUNKS) return false;
      const id = fourcc(bytes, off);
      const size = v.getUint32(off + 4, true);
      const body = off + 8;
      chunks.push(id);
      if (id === 'fmt ') {
        if (size < 16 || body + 16 > bytes.length) throw new TapeShiftError('WAV_INVALID', 'Truncated fmt chunk.');
        let format = v.getUint16(body, true);
        const channels = v.getUint16(body + 2, true);
        const sampleRate = v.getUint32(body + 4, true);
        const blockAlign = v.getUint16(body + 12, true);
        const bits = v.getUint16(body + 14, true);
        if (format === FORMAT_EXTENSIBLE) {
          if (size < 40 || body + 26 > bytes.length) throw new TapeShiftError('WAV_INVALID', 'Truncated extensible fmt chunk.');
          format = v.getUint16(body + 24, true); // first two bytes of the SubFormat GUID
        }
        fmt = { format, channels, sampleRate, bits, blockAlign };
      } else if (id === 'data') {
        dataOff = body;
        dataLen = size;
        if (size === 0 && body < bytes.length && !plausibleChunkHeader(bytes, v, body)) {
          // A recorder that stopped before patching the header leaves size 0 in front of real samples.
          dataLen = bytes.length - body;
          warnings.push(
            `data chunk size field is 0, but ${dataLen} bytes follow its header; they were read as samples. The recorder probably did not finalize the header.`,
          );
        } else if (body + size > bytes.length) {
          dataLen = Math.max(0, bytes.length - body);
          warnings.push(`data chunk is truncated: ${dataLen} of ${size} bytes present.`);
        }
        return false; // samples follow; ignore anything after the data chunk
      }
      const next = body + size + (size & 1);
      if (next <= off) return false;
      off = next;
    }
    return true;
  };
  const ranOut = scan(riffEnd);
  if (dataOff < 0 && ranOut && riffEnd < bytes.length && count < MAX_CHUNKS) {
    warnings.push(
      `RIFF size field (${riffSize} bytes) is smaller than the file; chunks were read up to the end of the file. The recorder probably did not finalize the header.`,
    );
    scan(bytes.length);
  }

  if (!fmt) throw new TapeShiftError('WAV_INVALID', 'Missing fmt chunk.');
  if (dataOff < 0) throw new TapeShiftError('WAV_INVALID', 'Missing data chunk.');

  const { format, channels, sampleRate, bits, blockAlign } = fmt;
  const pcmOk = format === FORMAT_PCM && (bits === 8 || bits === 16 || bits === 24 || bits === 32);
  const floatOk = format === FORMAT_FLOAT && (bits === 32 || bits === 64);
  if (!pcmOk && !floatOk) {
    throw new TapeShiftError('WAV_UNSUPPORTED', `Unsupported sample format (format ${format}, ${bits} bits).`);
  }
  if (channels < 1 || channels > 8) throw new TapeShiftError('WAV_UNSUPPORTED', `Unsupported channel count ${channels}.`);
  if (sampleRate < MIN_SAMPLE_RATE || sampleRate > MAX_SAMPLE_RATE) {
    throw new TapeShiftError('WAV_UNSUPPORTED', `Unsupported sample rate ${sampleRate} Hz.`);
  }
  const bytesPerSample = bits / 8;
  if (blockAlign !== bytesPerSample * channels) throw new TapeShiftError('WAV_INVALID', 'Block alignment does not match format.');

  const frames = Math.floor(dataLen / blockAlign);
  if (frames / sampleRate > MAX_AUDIO_SECONDS) throw new TapeShiftError('INPUT_TOO_LARGE', 'Recording is longer than 10 minutes.');
  // Bound the Float32 buffer regardless of sample rate (review finding: 192 kHz x 600 s needed 461 MB).
  if (frames > MAX_AUDIO_FRAMES) throw new TapeShiftError('INPUT_TOO_LARGE', 'Recording has too many samples to decode.');
  if (dataLen % blockAlign !== 0) warnings.push('data chunk ends with a partial sample frame.');

  const samples = new Float32Array(frames);
  const read = (p: number): number => {
    if (format === FORMAT_FLOAT) return bits === 32 ? v.getFloat32(p, true) : v.getFloat64(p, true);
    switch (bits) {
      case 8:
        return (bytes[p]! - 128) / 128;
      case 16:
        return v.getInt16(p, true) / 32768;
      case 24: {
        const x = bytes[p]! | (bytes[p + 1]! << 8) | (bytes[p + 2]! << 16);
        return ((x << 8) >> 8) / 8388608;
      }
      default:
        return v.getInt32(p, true) / 2147483648;
    }
  };
  let decodedChannel: number | undefined;
  if (channels === 1) {
    for (let i = 0; i < frames; i++) samples[i] = clampFinite(read(dataOff + i * blockAlign));
  } else {
    // Mix to mono as before, and measure per-channel and mix energy in the same pass (at most 8 channels).
    const energy = new Float64Array(channels);
    let mixEnergy = 0;
    for (let i = 0; i < frames; i++) {
      let acc = 0;
      const base = dataOff + i * blockAlign;
      for (let c = 0; c < channels; c++) {
        const x = read(base + c * bytesPerSample);
        acc += x;
        const e = clampFinite(x);
        energy[c]! += e * e;
      }
      const s = clampFinite(acc / channels);
      mixEnergy += s * s;
      samples[i] = s;
    }
    let best = 0;
    for (let c = 1; c < channels; c++) if (energy[c]! > energy[best]!) best = c;
    // Without anti-correlation the average keeps at least energy[best] / N^2 (one active channel of N).
    // Far below that, the channels cancel (inverted polarity): decode the strongest channel on its own.
    if (mixEnergy < energy[best]! / (4 * channels * channels)) {
      for (let i = 0; i < frames; i++) samples[i] = clampFinite(read(dataOff + i * blockAlign + best * bytesPerSample));
      decodedChannel = best;
      const below = mixEnergy > 0 ? `${(10 * Math.log10(energy[best]! / mixEnergy)).toFixed(0)} dB below` : 'silent compared with';
      warnings.push(
        `Channels cancel each other when mixed to mono (the mix is ${below} channel ${best + 1}); decoded channel ${best + 1} of ${channels} on its own. One channel may be wired with inverted polarity.`,
      );
    }
  }

  return {
    info: {
      sampleRate,
      channels,
      bitsPerSample: bits,
      format: format === FORMAT_FLOAT ? 'float' : 'pcm',
      frames,
      durationSec: frames / sampleRate,
      chunks,
      warnings,
      ...(decodedChannel !== undefined ? { decodedChannel } : {}),
    },
    samples,
  };
}
