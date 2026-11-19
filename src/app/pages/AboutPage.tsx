import { PROFILES } from '../../codec/index';
import { Card, Icon } from '../components/ui';

const PIPELINE = [
  { title: 'Container', body: 'Name, type, SHA-256 and the file (deflated if smaller). Optional Argon2id + AES-256-GCM.' },
  { title: 'Frames', body: '128-byte chunks with header and CRC-32. Parity frames let any P lost frames be rebuilt.' },
  { title: 'Reed-Solomon', body: 'RS(182,150) per frame: fixes up to 16 bad bytes, or 32 when the decoder knows where they are.' },
  { title: 'Whitening', body: 'XOR with a 16-bit LFSR so long runs of identical bits do not starve the timing loop.' },
  { title: '2-FSK', body: 'Each bit becomes one symbol of a phase-continuous tone: 0 = low tone, 1 = high tone.' },
  { title: 'WAV', body: '48 kHz, 16-bit, mono PCM with only fmt and data chunks. The audio is the only carrier.' },
];

export function AboutPage() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="space-y-5">
        <Card title="How a file becomes sound">
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {PIPELINE.map((s, i) => (
              <li key={s.title} className="rounded-xl border border-stone-800 bg-stone-950/40 p-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-stone-100">
                  <span className="grid size-5 place-items-center rounded-full bg-amber-400 font-mono text-[11px] text-stone-950">{i + 1}</span>
                  {s.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-400">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm leading-relaxed text-stone-400">
            Decoding runs the chain backwards from the samples alone: high-pass filter, a pair of sliding tone correlators, a speed estimate from the leader
            tone, Gardner symbol-timing recovery, a search for the sync word <span className="font-mono text-stone-300">0x1ACFFC1D</span>, Reed-Solomon
            decoding with erasure hints from weak symbols, CRC checks, parity rebuild, and finally a SHA-256 comparison. A file is only offered when that hash
            matches.
          </p>
        </Card>

        <Card title="Why cassettes?">
          <div className="space-y-3 text-sm leading-relaxed text-stone-400">
            <p>
              In November 1975, BYTE magazine hosted a symposium in Kansas City that produced the <em>Kansas City Standard</em> for storing data on
              ordinary audio cassettes: a 0 was four cycles of 1200 Hz and a 1 was eight cycles of 2400 Hz, at 300 bits per second. Later 1200-baud variants
              such as CUTS used one and two cycles. For years, home computers loaded their programs this way.
            </p>
            <p>
              TapeShift's Reliable profile uses those same tones and that 1200-baud rate, then adds what the originals lacked: sync words, CRCs, Reed-Solomon
              codes, parity frames, speed correction and cryptographic integrity checks. Its framing is new, so vintage machines cannot load its recordings.
            </p>
            <p>
              The result is an inspectable, offline way to move small files through any audio channel, and a hands-on lab for modulation, timing recovery
              and error correction.
            </p>
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        <Card title="Format v1 at a glance">
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-stone-800">
              {(
                [
                  ['Profiles', `${PROFILES.reliable.label}: ${PROFILES.reliable.baud} Bd, ${PROFILES.reliable.spaceHz}/${PROFILES.reliable.markHz} Hz · ${PROFILES.fast.label}: ${PROFILES.fast.baud} Bd, ${PROFILES.fast.spaceHz}/${PROFILES.fast.markHz} Hz`],
                  ['Leader', '1 s of mark tone (speed reference)'],
                  ['Frame', '48-bit preamble · 32-bit sync · 182-byte codeword'],
                  ['Inner code', 'RS(182,150) over GF(2⁸), poly 0x11d'],
                  ['Outer code', 'P = max(2, ⌈D/8⌉) parity frames'],
                  ['Integrity', 'CRC-32 per frame, SHA-256 per file'],
                  ['Encryption', 'Argon2id (64 MiB, t=3) → AES-256-GCM'],
                  ['Limit', '16 KiB per file (about 3 min at Reliable)'],
                ] as const
              ).map(([k, v]) => (
                <tr key={k}>
                  <th className="py-2 pr-3 align-top font-medium text-stone-500">{k}</th>
                  <td className="py-2 text-stone-300">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Limitations">
          <ul className="space-y-2 text-sm leading-relaxed text-stone-400">
            {[
              'Real cassette decks have not been tested yet. Results come from WAV files and a simulated channel.',
              'Small files only: 16 KiB at most. Audio is a slow medium: about 500–1,400 bit/s of file data, measured, depending on file size and profile.',
              'Speed correction assumes a steady speed. Strong wow and flutter are not modelled.',
              'Microphone and line-in decoding are on the roadmap, not in this version.',
              'Lossy formats (MP3, AAC) are not accepted directly; convert to WAV first.',
            ].map((l) => (
              <li key={l} className="flex gap-2">
                <Icon name="info" className="mt-1 text-stone-500" />
                {l}
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Privacy">
          <ul className="space-y-2 text-sm leading-relaxed text-stone-400">
            {[
              'Everything runs in your browser. Files and recordings never leave your device.',
              'No accounts, analytics, cookies or third-party requests. The production build sets connect-src to self.',
              'Nothing is saved to browser storage. Passwords and decrypted files exist only in memory.',
            ].map((l) => (
              <li key={l} className="flex gap-2">
                <Icon name="shield" className="mt-1 text-emerald-400" />
                {l}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
