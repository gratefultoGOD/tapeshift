import { PROFILES } from '../../codec/index';
import { FrameGlyphIcon } from '../components/FrameMap';
import { Card, Icon, Lamp } from '../components/ui';
import { STATUS_STYLE } from '../lib/frameStatus';

const PIPELINE = [
  { title: 'Container', body: 'Name, type, SHA-256 and the file (deflated if smaller). Optional Argon2id + AES-256-GCM.' },
  { title: 'Frames', body: '128-byte chunks with header and CRC-32. Parity frames let any P lost frames be rebuilt.' },
  { title: 'Reed-Solomon', body: 'RS(182,150) per frame: fixes up to 16 bad bytes, or 32 when the decoder knows where they are.' },
  { title: 'Whitening', body: 'XOR with a 16-bit LFSR so long runs of identical bits do not starve the timing loop.' },
  { title: '2-FSK', body: 'Each bit becomes one symbol of a phase-continuous tone: 0 = low tone, 1 = high tone.' },
  { title: 'WAV', body: '48 kHz, 16-bit, mono PCM with only fmt and data chunks. The audio is the only carrier.' },
];

/** Every spooky element is an instrument: it shows something real. */
const COSTUME: Array<{ title: string; body: string }> = [
  { title: 'VU needle', body: 'The real output level while the recording plays, read from a Web Audio analyser.' },
  { title: 'Green phosphor', body: 'The waveform, spectrogram and scope are drawn from the real samples.' },
  { title: 'Transport lamps', body: 'Where the decoder is, and where it stopped. A stage lights green only when it finished.' },
  { title: 'SNR needle', body: 'The decoder’s SNR estimate, next to the lowest SNR that every simulated trial survived.' },
  { title: 'Rubber stamp', body: '“Verified” is stamped only after the recovered bytes match their SHA-256.' },
];

export function AboutPage() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="min-w-0 space-y-6">
        <Card tone="paper" title="How a file becomes sound">
          <ol className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
            {PIPELINE.map((s, i) => (
              <li key={s.title}>
                <div className="typed flex items-center gap-2 text-sm font-bold">
                  <span className="grid size-6 place-items-center rounded-full border-2 border-rule font-mono text-[11px] text-rule">{i + 1}</span>
                  {s.title}
                </div>
                <p className="typed mt-1.5 text-xs leading-relaxed text-ink-soft">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="typed mt-5 text-sm leading-relaxed text-ink-soft">
            Decoding runs the chain backwards from the samples alone: high-pass filter, a pair of sliding tone correlators, a speed estimate from the leader
            tone, Gardner symbol-timing recovery, a search for the sync word <span className="font-mono text-ink">0x1ACFFC1D</span>, Reed-Solomon decoding
            with erasure hints from weak symbols, CRC checks, parity rebuild, and finally a SHA-256 comparison. A file is only offered when that hash matches.
          </p>
        </Card>

        <Card tone="paper" title="Why cassettes?">
          <div className="typed space-y-3 text-sm leading-relaxed text-ink-soft">
            <p>
              In November 1975, BYTE magazine hosted a symposium in Kansas City that produced the <em>Kansas City Standard</em> for storing data on
              ordinary audio cassettes: a 0 was four cycles of 1200 Hz and a 1 was eight cycles of 2400 Hz, at 300 bits per second. Later 1200-baud variants
              such as CUTS used one and two cycles. For years, home computers loaded their programs this way.
            </p>
            <p>
              TapeShift’s Reliable profile uses those same tones and that 1200-baud rate, then adds what the originals lacked: sync words, CRCs, Reed-Solomon
              codes, parity frames, speed correction and cryptographic integrity checks. Its framing is new, so vintage machines cannot load its recordings.
            </p>
            <p>
              The result is an inspectable, offline way to move small files through any audio channel, and a hands-on lab for modulation, timing recovery
              and error correction.
            </p>
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-6">
        <Card title="The costume is the instrument">
          <ul className="space-y-2.5 text-sm leading-relaxed text-silk-dim">
            {COSTUME.map((c) => (
              <li key={c.title} className="flex gap-2.5">
                <span className="mt-1.5">
                  <Lamp color="amber" />
                </span>
                <span>
                  <span className="font-semibold text-silk">{c.title}.</span> {c.body}
                </span>
              </li>
            ))}
          </ul>
          <div className="silk mt-5 mb-2">Frame map</div>
          <ul className="grid gap-2 text-sm text-silk-dim sm:grid-cols-2">
            {(Object.keys(STATUS_STYLE) as Array<keyof typeof STATUS_STYLE>).map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className="well grid size-6 place-items-center" style={{ color: STATUS_STYLE[s].color }}>
                  <FrameGlyphIcon glyph={STATUS_STYLE[s].glyph} />
                </span>
                <span>
                  <span className="text-silk">{STATUS_STYLE[s].nickname}</span>: {STATUS_STYLE[s].label.toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card tone="paper" title="Format v1 at a glance">
          <table className="typed w-full text-left text-xs">
            <tbody className="divide-y divide-ink/15">
              {(
                [
                  [
                    'Profiles',
                    `${PROFILES.reliable.label}: ${PROFILES.reliable.baud} Bd, ${PROFILES.reliable.spaceHz}/${PROFILES.reliable.markHz} Hz · ${PROFILES.fast.label}: ${PROFILES.fast.baud} Bd, ${PROFILES.fast.spaceHz}/${PROFILES.fast.markHz} Hz`,
                  ],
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
                  <th className="py-2 pr-3 align-top font-bold text-ink-soft">{k}</th>
                  <td className="py-2 text-ink">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Limitations">
          <ul className="space-y-2 text-sm leading-relaxed text-silk-dim">
            {[
              'Real cassette decks have not been tested yet. Results come from WAV files and a simulated channel.',
              'Small files only: 16 KiB at most. Audio is a slow medium: about 500–1,400 bit/s of file data, measured, depending on file size and profile.',
              'Speed correction assumes a steady speed. Strong wow and flutter are not modelled.',
              'Microphone and line-in decoding are on the roadmap, not in this version.',
              'Lossy formats (MP3, AAC) are not accepted directly; convert to WAV first.',
            ].map((l) => (
              <li key={l} className="flex gap-2">
                <Icon name="info" className="mt-1 text-silk-dim" />
                {l}
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Privacy">
          <ul className="space-y-2 text-sm leading-relaxed text-silk-dim">
            {[
              'Everything runs in your browser. Files and recordings never leave your device.',
              'No accounts, analytics, cookies or third-party requests. The production build sets connect-src to self.',
              'Nothing is saved to browser storage. Passwords and decrypted files exist only in memory.',
            ].map((l) => (
              <li key={l} className="flex gap-2">
                <Icon name="shield" className="mt-1 text-phosphor" />
                {l}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
