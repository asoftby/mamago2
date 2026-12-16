'use strict';
// Coverage invariant for the *already required* CI/typecheck job.
// Deliberately recognize only unconditional, literal run commands. Fail closed
// when the workflow/legacy gate changes shape instead of guessing coverage.
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

function unconditionalCommands(workflow) {
  const match = workflow.match(/^  typecheck:\n([\s\S]*?)(?=^  [\w-]+:\s*$|(?![\s\S]))/m);
  assert.ok(match, 'CI/typecheck job must exist');
  const job = match[1];
  assert.doesNotMatch(job, /^    (?:if|continue-on-error):/m,
    'required typecheck cannot be conditional or allowed to fail');
  const steps = job.split(/^      - /m).slice(1);
  const commands = [];
  for (const step of steps) {
    if (/^        (?:if|continue-on-error):/m.test(step)) continue;
    const run = step.match(/^        run: (.+)$/m);
    if (!run) continue;
    if (run[1] === '|') {
      const after = step.slice(run.index + run[0].length + 1);
      const lines = after.split('\n');
      for (const line of lines) {
        if (line.trim() === '') continue;
        if (!line.startsWith('          ')) break;
        commands.push(line.slice(10));
      }
    } else {
      commands.push(run[1]);
    }
  }
  return commands;
}

test('coverage reader excludes conditional, ignored and commented commands', () => {
  const sample = 'jobs:\n  typecheck:\n    steps:\n      - name: valid\n        run: |\n          pnpm test:yes\n          # pnpm test:comment\n      - name: conditional\n        if: false\n        run: pnpm test:no\n      - name: ignored\n        continue-on-error: true\n        run: pnpm test:ignored\n  other:\n    steps:\n      - run: pnpm test:other\n';
  const commands = unconditionalCommands(sample);
  assert.ok(commands.includes('pnpm test:yes'));
  assert.ok(!commands.includes('pnpm test:no'));
  assert.ok(!commands.includes('pnpm test:ignored'));
  assert.ok(!commands.includes('pnpm test:comment'));
  assert.ok(!commands.includes('pnpm test:other'));
});

test('required CI/typecheck includes every full local gate suite and equivalent production build', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  const commands = unconditionalCommands(readFileSync('.github/workflows/ci.yml', 'utf8'));
  assert.ok(commands.includes('pnpm test:journal'));
  assert.ok(commands.includes('pnpm test:journal-integration'));
  for (const file of ['src/server/article/publicArticleListCacheWiring.test.ts', 'src/lib/analytics/impressionGate.test.ts']) {
    assert.ok(scripts['test:journal'].split(' && ').includes('tsx ' + file), file);
  }
  const full = scripts['check:push:steps'].split(' && ');
  assert.equal(full[0], 'tsc --noEmit', 're-audit local typecheck coverage if the gate changes');
  assert.equal(full.at(-1), 'pnpm build', 're-audit production build coverage if the gate changes');
  assert.equal(scripts.build, scripts['build:ci'], 'CI must build the same application and worker as local');
  assert.ok(commands.includes('NODE_OPTIONS=--max-old-space-size=6144 pnpm tsc --noEmit'));
  assert.ok(commands.includes('pnpm build:ci'));
  const suites = full.slice(1, -1);
  for (const suite of suites) {
    assert.match(suite, /^pnpm test:[\w-]+$/, 'unknown gate command: audit explicitly');
  }
  const missing = suites.filter(suite => !commands.includes(suite));
  assert.deepEqual(missing, [], 'full local gate suites missing from unconditional required CI/typecheck');
});
