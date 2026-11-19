import type {
  DecodeReport,
  DecodeStage,
  EncodeStats,
  FrameSpan,
  ImpairmentSettings,
  ProfileId,
  RecoveredFile,
  Spectrogram,
  TapeShiftErrorCode,
  WaveformPeaks,
  WavInfo,
} from '../codec/index';

export interface SignalView {
  sampleRate: number;
  totalSamples: number;
  durationSec: number;
  peaks: WaveformPeaks;
  spectrogram: Spectrogram;
}

export interface EncodeResponse {
  wav: Uint8Array;
  name: string;
  mime: string;
  sha256Hex: string;
  stats: EncodeStats;
  frames: FrameSpan[];
  view: SignalView;
}

export interface DecodeResponse {
  report: DecodeReport;
  view: SignalView | null;
}

export interface ImpairResponse {
  wav: Uint8Array;
  applied: string[];
  dropoutSpans: Array<[number, number]>;
  clippedSamples: number;
  report: DecodeReport;
  view: SignalView;
}

export type WorkerRequest =
  | { id: number; op: 'encode'; bytes: Uint8Array; name: string; mime: string; profile: ProfileId; password?: string }
  | { id: number; op: 'decode'; wav: Uint8Array; password?: string }
  | { id: number; op: 'unlock'; container: Uint8Array; password: string }
  | { id: number; op: 'impair'; wav: Uint8Array; settings: ImpairmentSettings };

export type WorkerResult = EncodeResponse | DecodeResponse | RecoveredFile | ImpairResponse;

export type WorkerMessage =
  | { id: number; kind: 'progress'; stage: DecodeStage | 'encode' | 'kdf' | 'impair' | 'analyse' }
  | { id: number; kind: 'result'; result: WorkerResult }
  | { id: number; kind: 'error'; code: TapeShiftErrorCode | 'INTERNAL'; message: string };

export type { WavInfo };
