/**
 * Writes src/codec/__fixtures__/decode-baseline.json: the decode summaries of the deterministic corpus in
 * src/codec/__fixtures__/decode-corpus.ts. Run once on the code before a behaviour-changing fix; the slow suite
 * (preservation.slow.test.ts) then compares every later decode with it.
 *   npx tsx scripts/capture-decode-baseline.ts <label>
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildCorpus, decodeCorpus } from '../src/codec/__fixtures__/decode-corpus';

const label = process.argv[2] ?? 'unlabelled';
let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout */
}
const entries = await buildCorpus(new Uint8Array(readFileSync('public/samples/field-notes.txt')));
const t0 = performance.now();
const summaries = await decodeCorpus(entries);
const out = { capturedFrom: commit, label, node: process.version, entries: summaries };
writeFileSync('src/codec/__fixtures__/decode-baseline.json', `${JSON.stringify(out, null, 1)}\n`);
console.log(`${entries.length} corpus entries decoded in ${((performance.now() - t0) / 1000).toFixed(1)} s from ${commit} (${label})`);
const byStatus: Record<string, number> = {};
for (const s of Object.values(summaries)) byStatus[s.error?.code ?? s.status] = (byStatus[s.error?.code ?? s.status] ?? 0) + 1;
console.log(JSON.stringify(byStatus));
