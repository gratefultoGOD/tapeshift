import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { EncodeResponse } from '../worker/protocol';
import { DEMO_KEY, DemoGuide, type DemoStep } from './components/DemoGuide';
import { Button, Icon } from './components/ui';
import { cx } from './lib/format';
import { AboutPage } from './pages/AboutPage';
import { LabPage, type LabSource } from './pages/LabPage';
import { RecoverPage } from './pages/RecoverPage';
import { StorePage, type SourceFile } from './pages/StorePage';

type Tab = 'store' | 'recover' | 'lab' | 'about';
const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'store', label: 'Store to Tape', icon: 'wave' },
  { id: 'recover', label: 'Recover from Tape', icon: 'download' },
  { id: 'lab', label: 'Signal Lab', icon: 'flask' },
  { id: 'about', label: 'How it works', icon: 'info' },
];

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
      <rect x="2" y="6" width="28" height="20" rx="3" className="fill-stone-900 stroke-amber-400" strokeWidth="2" />
      <rect x="7" y="10" width="18" height="8" rx="2" className="fill-amber-400" />
      <circle cx="11.5" cy="14" r="2.2" className="fill-stone-900" />
      <circle cx="20.5" cy="14" r="2.2" className="fill-stone-900" />
      <path d="M9 26l2-4h10l2 4" className="fill-none stroke-amber-400" strokeWidth="2" />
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
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.07),transparent_55%)]">
      <header className="border-b border-stone-800/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <div className="text-lg font-semibold tracking-tight text-stone-50">TapeShift</div>
              <div className="text-xs text-stone-500">Files to sound and back, the way home computers used cassettes</div>
            </div>
          </div>
          <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200 sm:flex">
            <Icon name="shield" className="size-3.5" /> Runs locally · nothing is uploaded
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pt-8 pb-16">
        <section className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-semibold tracking-tight text-stone-50 sm:text-4xl">
              Store a file as sound. <span className="text-amber-300">Get every byte back.</span>
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-stone-400">
              TapeShift encodes small files as cassette-style audio tones, protects them with Reed-Solomon codes, and recovers them from the WAV alone. A
              SHA-256 check proves each byte survived.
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

        <div role="tablist" aria-label="TapeShift sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-stone-800" onKeyDown={onTabKey}>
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
              className={cx(
                '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                tab === t.id ? 'border-amber-400 text-stone-50' : 'border-transparent text-stone-400 hover:text-stone-200',
              )}
            >
              <Icon name={t.icon} />
              {t.label}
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

      <footer className="border-t border-stone-800/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-stone-500 sm:flex-row sm:justify-between">
          <span>TapeShift · MIT licensed · Built with Kiro for Kiroween 2026 (Resurrection)</span>
          <span>No accounts, no analytics, no uploads. Format v1.</span>
        </div>
      </footer>
    </div>
  );
}
