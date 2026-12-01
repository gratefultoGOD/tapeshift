import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { EncodeResponse } from '../worker/protocol';
import { DEMO_KEY, DemoGuide, type DemoStep } from './components/DemoGuide';
import { Button, Icon, Lamp } from './components/ui';
import { AboutPage } from './pages/AboutPage';
import { LabPage, type LabSource } from './pages/LabPage';
import { RecoverPage } from './pages/RecoverPage';
import { StorePage, type SourceFile } from './pages/StorePage';

type Tab = 'store' | 'recover' | 'lab' | 'about';
/** The four sections are the deck's piano keys. The small caption is the key's silkscreen. */
const TABS: Array<{ id: Tab; label: string; icon: string; key: string; lamp: 'red' | 'green' | 'amber' | 'ghost' }> = [
  { id: 'store', label: 'Store to Tape', icon: 'rec', key: 'REC', lamp: 'red' },
  { id: 'recover', label: 'Recover from Tape', icon: 'play', key: 'PLAY', lamp: 'green' },
  { id: 'lab', label: 'Signal Lab', icon: 'warp', key: 'TEST', lamp: 'amber' },
  { id: 'about', label: 'How it works', icon: 'info', key: 'NOTES', lamp: 'ghost' },
];

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-9" aria-hidden="true">
      <rect x="2" y="6" width="28" height="20" rx="3" fill="#141210" stroke="#ffb04a" strokeWidth="2" />
      <rect x="7" y="10" width="18" height="8" rx="2" fill="#ffb04a" />
      <circle cx="11.5" cy="14" r="2.2" fill="#141210" />
      <circle cx="20.5" cy="14" r="2.2" fill="#141210" />
      <path d="M9 26l2-4h10l2 4" fill="none" stroke="#ffb04a" strokeWidth="2" />
    </svg>
  );
}

function readDemoStep(): DemoStep {
  try {
    // Only the step name is stored (never file contents), so the demo can continue after a reload.
    const s = sessionStorage.getItem(DEMO_KEY);
    return s === 'recover' ? 'recover' : 'off';
  } catch {
    return 'off';
  }
}

export function App() {
  const [tab, setTab] = useState<Tab>(() => (readDemoStep() === 'recover' ? 'recover' : 'store'));
  const [demo, setDemo] = useState<DemoStep>(readDemoStep);
  const [encoded, setEncoded] = useState<EncodeResponse | null>(null);
  const [labSource, setLabSource] = useState<LabSource | null>(null);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ store: null, recover: null, lab: null, about: null });

  useEffect(() => {
    try {
      sessionStorage.removeItem(DEMO_KEY);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const onEncoded = useCallback((r: EncodeResponse | null, source: SourceFile | null) => {
    setEncoded(r);
    if (r && source) setLabSource({ wav: r.wav, label: `${r.name} (${r.stats.profile}, from Store)`, originalSha: source.sha256, profile: r.stats.profile });
  }, []);

  const demoEvent = useCallback((e: 'loaded' | 'encoded' | 'downloaded') => {
    setDemo((d) => {
      if (d === 'load' && e === 'loaded') return 'encode';
      if (d === 'encode' && e === 'encoded') return 'download';
      if (d === 'download' && e === 'downloaded') return 'reload';
      return d;
    });
  }, []);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = TABS[next]!.id;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  const highlight = demo === 'load' || demo === 'encode' || demo === 'download' ? demo : null;

  return (
    <div className="min-h-screen">
      <header className="border-b border-black bg-[linear-gradient(180deg,#201d1a,#131110)] shadow-[0_1px_0_rgba(255,255,255,0.04)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <div className="flex items-baseline gap-3">
                <span className="text-lg font-bold tracking-[0.2em] text-silk uppercase">TapeShift</span>
                <span className="silk hidden sm:inline">Data recorder · Format v1</span>
              </div>
              <div className="text-xs text-silk-dim">Files to sound and back, the way home computers used cassettes</div>
            </div>
          </div>
          <div className="well hidden items-center gap-2 px-3 py-1.5 text-xs text-silk sm:flex">
            <Lamp color="green" /> Runs locally · nothing is uploaded
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pt-9 pb-16">
        <section className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-semibold tracking-tight text-silk sm:text-4xl">
              Store a file as sound. <span className="text-lamp [text-shadow:0_0_24px_rgba(255,176,74,0.35)]">Get every byte back.</span>
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-silk-dim">
              TapeShift encodes small files as cassette-style audio tones, protects them with Reed-Solomon codes, and recovers them from the WAV alone. A
              SHA-256 check proves each byte survived.
            </p>
            <p className="typed mt-3 text-sm text-[#cfc4a6]">
              Lost frames rise again from parity. Nothing comes back unless its SHA-256 matches.
            </p>
          </div>
          {demo === 'off' && (
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                setDemo('load');
                setTab('store');
              }}
            >
              <Icon name="play" /> Try the 60-second demo
            </Button>
          )}
        </section>

        <DemoGuide
          step={demo}
          onReload={() => {
            try {
              sessionStorage.setItem(DEMO_KEY, 'recover');
            } catch {
              /* ignore */
            }
            window.location.reload();
          }}
          onExit={() => setDemo('off')}
        />

        <div role="tablist" aria-label="TapeShift sections" className="deck scroll-quiet mb-8 flex gap-2.5 overflow-x-auto px-4 pt-3 pb-4" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className="keycap mb-1.5 flex min-w-[9.75rem] shrink-0 flex-col items-start gap-1 px-4 pt-2.5 pb-3 text-left"
            >
              <span className="flex items-center gap-2">
                <Lamp color={t.lamp} on={tab === t.id} />
                <span className="silk">{t.key}</span>
              </span>
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icon name={t.icon} />
                {t.label}
              </span>
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          <div hidden={tab !== 'store'}>
            <StorePage result={encoded} onResult={onEncoded} onDemoEvent={demoEvent} highlight={highlight} />
          </div>
          <div hidden={tab !== 'recover'}>
            <RecoverPage highlight={demo === 'recover'} onRecovered={() => setDemo((d) => (d === 'recover' ? 'done' : d))} />
          </div>
          {tab === 'lab' && <LabPage initialSource={labSource} />}
          {tab === 'about' && <AboutPage />}
        </div>
      </main>

      <footer className="border-t border-black bg-shell-lo">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-silk-dim sm:flex-row sm:justify-between">
          <span>TapeShift · MIT licensed · Built with Kiro for Kiroween 2026</span>
          <span>No accounts, no analytics, no uploads. Format v1.</span>
        </div>
      </footer>
    </div>
  );
}
