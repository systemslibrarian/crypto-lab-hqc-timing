#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'hqc-timing-mutations-'));
const sourceFile = 'src/challenge/support-recovery.ts';
const original = readFileSync(join(root, sourceFile), 'utf8');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const mutations = [
  ['weight-signal control ignored', 'const constantTime = options.constantTime ?? false;', 'const constantTime = false;'],
  ['selected flip index ignored', 'injected[argument] = 1;', 'injected[0] = 1;'],
  ['support bit order reversed', '(i & 7);', '(7 - (i & 7));'],
  ['exact-support check bypassed', 'const exact = answer.every((byte, index) => byte === expected[index]);', 'const exact = true;'],
  ['full-query-plan check bypassed', 'const fullPlan = infoCalls === 1 && counts.every((count) => count === SAMPLES_PER_BIT);', 'const fullPlan = true;'],
  ['wrong-weight answer accepted', 'if (hammingWeight(bits) !== WEIGHT) {', 'if (false && hammingWeight(bits) !== WEIGHT) {'],
  ['public info budget raised', 'publicLimit: 1,', 'publicLimit: 2,'],
  ['per-position sample cap removed', 'if (counts[argument]! >= SAMPLES_PER_BIT) {', 'if (false && counts[argument]! >= SAMPLES_PER_BIT) {'],
];

try {
  mkdirSync(join(temp, 'src/challenge'), { recursive: true });
  mkdirSync(join(temp, 'python/fixtures'), { recursive: true });
  cpSync(join(root, 'src/challenge/support-recovery.test.ts'), join(temp, 'src/challenge/support-recovery.test.ts'));
  cpSync(join(root, 'python/fixtures/support.json'), join(temp, 'python/fixtures/support.json'));
  cpSync(join(root, 'src/engine.ts'), join(temp, 'src/engine.ts'));
  cpSync(join(root, 'package.json'), join(temp, 'package.json'));
  symlinkSync(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir');
  const target = join(temp, sourceFile);
  const vitest = join(root, 'node_modules/vitest/vitest.mjs');
  const run = (source) => {
    writeFileSync(target, source);
    return spawnSync(process.execPath, [vitest, 'run', 'src/challenge/support-recovery.test.ts'], {
      cwd: temp, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' },
    });
  };
  const baseline = run(original);
  if (baseline.status !== 0) throw new Error(`Baseline tests failed:\n${baseline.stdout}\n${baseline.stderr}`);
  const results = [];
  for (const [name, from, to] of mutations) {
    if (original.split(from).length !== 2) throw new Error(`Mutation target is missing or ambiguous: ${name}`);
    const mutant = original.replace(from, to);
    const result = run(mutant);
    const output = result.stdout + result.stderr;
    const killed = result.status !== 0 && /Test Files\s+1 failed|Tests\s+\d+ failed/.test(output);
    results.push({ name, owner: 'src/challenge/support-recovery.test.ts', killed, mutantSha256: sha(mutant) });
    process.stdout.write(`${killed ? 'KILLED' : 'SURVIVED'} ${name}\n`);
  }
  const report = {
    source: sourceFile,
    sourceSha256: sha(original),
    baselinePassed: true,
    expectedMutationCount: mutations.length,
    mutations: results,
    allKilled: results.every((item) => item.killed),
  };
  writeFileSync(join(root, 'mutation-evidence-challenge.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (!report.allKilled) process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
