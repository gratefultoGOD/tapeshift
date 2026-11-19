import type { WorkerMessage, WorkerRequest, WorkerResult } from '../../worker/protocol';

type Progress = Extract<WorkerMessage, { kind: 'progress' }>['stage'];
type Pending = { resolve: (r: WorkerResult) => void; reject: (e: CodecError) => void; onProgress?: (s: Progress) => void };

export class CodecError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../../worker/codec.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (ev: MessageEvent<WorkerMessage>) => {
    const msg = ev.data;
    const p = pending.get(msg.id);
    if (!p) return;
    if (msg.kind === 'progress') p.onProgress?.(msg.stage);
    else {
      pending.delete(msg.id);
      if (msg.kind === 'result') p.resolve(msg.result);
      else p.reject(new CodecError(msg.code, msg.message));
    }
  };
  worker.onerror = (ev) => {
    for (const p of pending.values()) p.reject(new CodecError('INTERNAL', ev.message || 'Worker crashed.'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Sends a request to the codec worker. Byte buffers are copied, so the caller keeps its own data. */
export function callCodec<T extends WorkerResult>(
  req: DistributiveOmit<WorkerRequest, 'id'>,
  onProgress?: (stage: Progress) => void,
): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: WorkerResult) => void, reject, ...(onProgress ? { onProgress } : {}) });
    getWorker().postMessage({ ...req, id } as WorkerRequest);
  });
}

export type { Progress };
