// Concise checks for Kiro agent hooks. Always exits 0 so the summary reaches the agent's context;
// the first line says PASS or FAIL. Calls tool binaries directly (no npm/npx startup cost).
//   node scripts/hooks/run-check.mjs typecheck
//   node scripts/hooks/run-check.mjs codec-tests
//   node scripts/hooks/run-check.mjs verify
import { spawnSync } from 'node:child_process';

const node = process.execPath;
const run = (args) => {
  const r = spawnSync(node, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const tsc = (project) => run(['node_modules/typescript/bin/tsc', '-p', project, '--pretty', 'false']);
const vitest = (...extra) => run(['node_modules/vitest/vitest.mjs', 'run', '--reporter=dot', ...extra]);
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const head = (s, n) => strip(s).split(/\r?\n/).filter((l) => l.trim()).slice(0, n).join('\n');

function typecheck() {
  const errors = [];
  for (const p of ['tsconfig.app.json', 'tsconfig.node.json']) {
    const r = tsc(p);
    if (r.code !== 0) errors.push(...strip(r.out).split(/\r?\n/).filter((l) => /error TS\d+/.test(l)));
  }
  return errors.length === 0
    ? 'PASS typecheck (app + node configs)'
    : `FAIL typecheck: ${errors.length} error(s)\n${errors.slice(0, 15).join('\n')}`;
}

function tests(project) {
  const r = vitest('--project', project);
  const out = strip(r.out);
  const summary = out.split(/\r?\n/).filter((l) => /Test Files|Tests\s/.test(l)).join(' | ');
  if (r.code === 0) return `PASS ${project} tests  ${summary.replace(/\s+/g, ' ')}`;
  const failures = out.split(/\r?\n/).filter((l) => /FAIL|AssertionError|Error:|expected/.test(l));
  return `FAIL ${project} tests  ${summary.replace(/\s+/g, ' ')}\n${failures.slice(0, 25).join('\n')}`;
}

function verify() {
  const lines = [typecheck()];
  // ESLint 10 removed the "unix" formatter; summarise the JSON report instead.
  const lint = run(['node_modules/eslint/bin/eslint.js', '.', '--format', 'json']);
  if (lint.code === 0) lines.push('PASS lint');
  else {
    let detail = head(lint.out, 15);
    try {
      const files = JSON.parse(lint.out);
      detail = files
        .flatMap((f) => f.messages.map((m) => `${f.filePath.replace(process.cwd(), '.')}:${m.line} ${m.ruleId ?? ''} ${m.message.split('\n')[0]}`))
        .slice(0, 15)
        .join('\n');
    } catch {
      /* keep raw output */
    }
    lines.push(`FAIL lint\n${detail}`);
  }
  lines.push(tests('fast'), tests('slow'));
  const build = run(['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error']);
  lines.push(build.code === 0 ? 'PASS build' : `FAIL build\n${head(build.out, 15)}`);
  return lines.join('\n');
}

const mode = process.argv[2];
const t0 = Date.now();
let result;
if (mode === 'typecheck') result = typecheck();
else if (mode === 'codec-tests') result = tests('fast');
else if (mode === 'verify') result = verify();
else result = `FAIL unknown mode "${mode}"`;
console.log(`[hook ${mode}] ${result}\n(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(0);
