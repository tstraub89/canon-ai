import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { makeBootstrappedTaskWorktreeFixture, runNodeInline, withTempDir, writeReviewLoopFixture, runReviewLoopMain } from './run-task-safety-helpers.js';
import { prepareShipFixture, prepareSharedWorktreeShipFixture, runCanon, setupFakeTools, writeRel, makeGitFixture } from './run-task-ship-helpers.js';

const policyHref = pathToFileURL(path.resolve('src/orchestrator/policy.ts')).href;
const backendHref = pathToFileURL(path.resolve('src/orchestrator/agents/codex.ts')).href;
const docsHref = pathToFileURL(path.resolve('src/orchestrator/docs-freshness.ts')).href;
const cleanEnv = { ...process.env, CODEX_MODEL_MINI: undefined, CODEX_MODEL_DEFAULT: undefined, CODEX_MODEL_FULL: undefined, CODEX_MODEL_DELICATE: undefined };

void test('blank Codex environment models fall through to config models', () => {
    withTempDir('codex-blank-env-', root => {
        writeRel(root, '.canon/config.json', JSON.stringify({ codex: { models: { mini: 'config-mini', full: 'config-full' } } }));
        const result = runNodeInline(`
            import { getCodexConfig } from ${JSON.stringify(policyHref)};
            const tasks = [{ status: { task_size: 'M' } }];
            console.log(JSON.stringify([getCodexConfig('implement', tasks).model, getCodexConfig('code_review', [{ status: { task_size: 'XL' } }]).model]));
        `, { ...cleanEnv, CODEX_MODEL_MINI: '', CODEX_MODEL_FULL: '' }, root);
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout.trim()), ['config-mini', 'config-full']);
    });
});

void test('worktree implement resolution uses main policy, rereads edits and ignores invalid worktree section', () => {
    withTempDir('codex-root-', dir => {
        const taskId = 'codex-root';
        const { localDir, worktreeDir } = makeBootstrappedTaskWorktreeFixture(dir, taskId);
        writeRel(localDir, '.canon/config.json', JSON.stringify({ codex: { models: { mini: 'main-mini' }, implement_effort: { M: 'minimal' } } }));
        writeRel(worktreeDir, '.canon/config.json', JSON.stringify({ codex: { models: { mini: 'worktree-mini' }, implement_effort: { M: 'max' } } }));
        const result = runNodeInline(`
            import fs from 'node:fs';
            import { codexBackend } from ${JSON.stringify(backendHref)};
            import { loadDocsFreshnessConfig, requireDocsFreshnessConfig } from ${JSON.stringify(docsHref)};
            const tasks = [{ status: { task_size: 'M', worktree: true } }];
            console.log(JSON.stringify(codexBackend.resolveConfig('implement', tasks)));
            fs.writeFileSync(${JSON.stringify(path.join(localDir, '.canon/config.json'))}, JSON.stringify({ codex: { models: { mini: 'edited-mini' }, implement_effort: { M: 'low' } } }));
            fs.writeFileSync('.canon/config.json', JSON.stringify({ codex: { models: false, implement_effort: { XXL: 'ultra' } } }));
            console.log(JSON.stringify(codexBackend.resolveConfig('implement', tasks)));
            // Startup uses load; spec, QA and validation use require. Neither descends into codex.
            console.log(JSON.stringify(loadDocsFreshnessConfig(process.cwd())));
            console.log(JSON.stringify(requireDocsFreshnessConfig(process.cwd())));
        `, cleanEnv, worktreeDir);
        assert.equal(result.status, 0, result.stderr);
        const rows = result.stdout.trim().split('\n').map(line => JSON.parse(line) as unknown);
        assert.deepEqual(rows[0], { model: 'main-mini', effort: 'minimal' });
        assert.deepEqual(rows[1], { model: 'edited-mini', effort: 'low' });
        assert.deepEqual(rows[2], { ok: true, source: 'file', config: null, shipMergeMethod: 'squash', unknownKeys: [] });
        assert.equal(rows[3], null);
    });
});

void test('code review config default root remains the main checkout after changing to the task worktree', () => {
    withTempDir('code-review-main-root-', dir => {
        const { localDir, worktreeDir } = makeBootstrappedTaskWorktreeFixture(dir, 'review-root');
        for (const [mainMode, worktreeMode] of [['carry', 'block'], ['block', 'carry']] as const) {
            writeRel(localDir, '.canon/config.json', JSON.stringify({ code_review: { test_findings: mainMode } }));
            writeRel(worktreeDir, '.canon/config.json', JSON.stringify({ code_review: { test_findings: worktreeMode } }));
            const result = runNodeInline(`
                import process from 'node:process';
                import { requireCodeReviewSection } from ${JSON.stringify(policyHref)};
                process.chdir(${JSON.stringify(worktreeDir)});
                console.log(JSON.stringify(requireCodeReviewSection()));
            `, cleanEnv, localDir);
            assert.equal(result.status, 0, result.stderr);
            assert.deepEqual(JSON.parse(result.stdout.trim()), { testFindings: mainMode });
        }
    });
});

void test('startup dry-run ignores an invalid Codex section in the task worktree', () => {
    withTempDir('codex-worktree-start-', dir => {
        const { localDir, fakeTools } = prepareSharedWorktreeShipFixture(dir, ['codex-a', 'codex-b'], { prNumber: 603 });
        writeRel(localDir, '.canon/config.json', '{"codex":{"models":{"mini":"main-mini"}}}');
        writeRel(path.join(dir, 'worktrees/codex-a'), '.canon/config.json', '{"codex":false}');
        const result = runCanon(localDir, ['codex-a', '--dry-run'], fakeTools, { CANON_WORKTREES_ROOT: path.join(dir, 'worktrees') });
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stderr, /invalid "(?:roles|codex)"|unknown key.*(?:roles|codex)/);
    });
});

for (const provider of ['mixed', 'claude', 'codex', 'agy-codex'] as const) {
    void test(`invalid main Codex policy stops ${provider} startup before spawn, including dry-run and ship dry-run`, () => {
        withTempDir('codex-start-invalid-', dir => {
            const { localDir } = makeGitFixture(dir);
            const bins = path.join(dir, 'fake-tools');
            setupFakeTools(bins);
            const tasksRoot = writeReviewLoopFixture(localDir, 'codex-invalid', 'code_review', 0);
            const statusFile = path.join(tasksRoot, 'codex-invalid/status.json');
            const status = JSON.parse(fs.readFileSync(statusFile, 'utf8')) as Record<string, unknown>;
            status.provider = provider;
            fs.writeFileSync(statusFile, JSON.stringify(status));
            writeRel(localDir, '.canon/config.json', '{"codex":{"implement_effort":{"M":"ultra"}}}');
            const before = fs.readFileSync(statusFile, 'utf8');
            for (const args of [[], ['--dry-run'], ['--ship', '--dry-run']]) {
                const result = runReviewLoopMain(localDir, tasksRoot, bins, 'codex-invalid', 3, args);
                assert.notEqual(result.status, 0);
                assert.match(result.stderr, /codex\.implement_effort\.M.*"ultra".*none\|minimal\|low\|medium\|high\|xhigh\|max/);
                assert.equal(fs.existsSync(path.join(localDir, 'agent-invocations.log')), false);
                assert.equal(fs.readFileSync(statusFile, 'utf8'), before);
            }
        });
    });
}

for (const provider of ['mixed', 'claude', 'gemini'] as const) {
    void test(`invalid code review config stops ${provider} startup before any phase`, () => {
        withTempDir('code-review-start-invalid-', dir => {
            const { localDir } = makeGitFixture(dir);
            const bins = path.join(dir, 'fake-tools');
            setupFakeTools(bins);
            const tasksRoot = writeReviewLoopFixture(localDir, 'code-review-invalid', 'code_review', 0);
            const statusFile = path.join(tasksRoot, 'code-review-invalid/status.json');
            const status = JSON.parse(fs.readFileSync(statusFile, 'utf8')) as Record<string, unknown>;
            status.provider = provider;
            fs.writeFileSync(statusFile, JSON.stringify(status));
            writeRel(localDir, '.canon/config.json', '{"code_review":{"test_findings":true}}');
            const before = fs.readFileSync(statusFile, 'utf8');
            for (const args of [[], ['--dry-run'], ['--ship', '--dry-run']]) {
                const result = runReviewLoopMain(localDir, tasksRoot, bins, 'code-review-invalid', 3, args);
                assert.notEqual(result.status, 0);
                assert.match(result.stderr, /code_review\.test_findings.*received true/);
                assert.equal(fs.existsSync(path.join(localDir, 'agent-invocations.log')), false);
                assert.equal(fs.readFileSync(statusFile, 'utf8'), before);
            }
        });
    });
}

for (const provider of ['gemini', 'agy'] as const) void test(`invalid main Codex policy does not stop ${provider} startup`, () => {
    withTempDir('codex-start-gemini-', dir => {
        const { localDir } = makeGitFixture(dir);
        const bins = path.join(dir, 'fake-tools');
        setupFakeTools(bins);
        const tasksRoot = writeReviewLoopFixture(localDir, 'codex-gemini', 'code_review', 0);
        const statusFile = path.join(tasksRoot, 'codex-gemini/status.json');
        const status = JSON.parse(fs.readFileSync(statusFile, 'utf8')) as Record<string, unknown>;
        status.provider = provider;
        fs.writeFileSync(statusFile, JSON.stringify(status));
        writeRel(localDir, '.canon/config.json', '{"codex":{"implement_effort":{"M":"ultra"}}}');
        const result = runReviewLoopMain(localDir, tasksRoot, bins, 'codex-gemini', 3, ['--dry-run'], { AGY_MODEL_LIGHT: undefined, AGY_MODEL_STRONG: undefined });
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stderr, /codex\.implement_effort/);
    });
});

void test('mid-run invalid main edit stops only the next Codex lookup', () => {
    withTempDir('codex-midrun-', root => {
        writeRel(root, '.canon/config.json', '{}');
        const result = runNodeInline(`
            import fs from 'node:fs';
            import { getCodexConfig, getClaudeConfig, getNominalSize, getEffectiveSize, getMaxReviewLoops } from ${JSON.stringify(policyHref)};
            const tasks = [{ status: { task_size: 'M' } }];
            getCodexConfig('implement', tasks);
            fs.writeFileSync('.canon/config.json', '{"codex":{"implement_effort":{"M":"ultra"}}}');
            console.log(JSON.stringify({ claude: getClaudeConfig('spec', tasks).effort, size: getNominalSize(tasks), effective: getEffectiveSize(tasks), cap: getMaxReviewLoops(tasks) }));
            getCodexConfig('implement', tasks);
            console.log('UNREACHABLE');
        `, { ...cleanEnv, MAX_REVIEW_LOOPS: undefined }, root);
        assert.notEqual(result.status, 0);
        assert.match(result.stdout, /"claude":"medium","size":"M","effective":"M","cap":3/);
        assert.match(result.stderr, /codex\.implement_effort\.M.*"ultra".*allowed efforts/);
        assert.doesNotMatch(result.stdout, /UNREACHABLE/);
    });
});

void test('Codex unknown keys warn once across startup and repeated resolutions', () => {
    withTempDir('codex-warning-', root => {
        writeRel(root, '.canon/config.json', '{"codex":{"reasoning":"high","models":{"large":"x"}}}');
        const result = runNodeInline(`
            import { requireCodexSection, getCodexConfig } from ${JSON.stringify(policyHref)};
            requireCodexSection();
            for (let n = 0; n < 3; n++) getCodexConfig('implement', [{ status: { task_size: 'M' } }]);
        `, cleanEnv, root);
        assert.equal(result.status, 0, result.stderr);
        assert.equal((result.stderr.match(/unknown key/g) ?? []).length, 1);
        assert.match(result.stderr, /codex.reasoning, codex.models.large/);
    });
});

for (const phase of ['spec_review', 'implement', 'code_review'] as const) {
    void test(`config models reach the ${phase} backend invocation path`, () => {
        withTempDir('codex-routing-', root => {
            writeRel(root, '.canon/config.json', '{"codex":{"models":{"mini":"cfg-mini","full":"cfg-full"},"implement_effort":{"M":"low","XL":"max"}}}');
            const calls = path.join(root, 'calls.jsonl');
            const bins = path.join(root, 'bin');
            fs.mkdirSync(bins);
            fs.writeFileSync(path.join(bins, 'codex'), `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)) + '\\n');
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'review complete'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
            const result = runNodeInline(`
                import { codexBackend } from ${JSON.stringify(backendHref)};
                for (const task_size of ['M', 'XL']) {
                    const tasks = [{ status: { task_size } }];
                    const request = { role: '${phase === 'spec_review' ? 'spec_reviewer' : phase === 'implement' ? 'implementer' : 'cold_reviewer'}', phase: '${phase}', tasks, cwd: process.cwd() };
                    ${phase === 'code_review'
                        ? "await codexBackend.coldReview({ ...request, baseBranch: 'main' });"
                        : "await codexBackend.run({ ...request, prompt: 'test', interactive: false, resumeId: null });"}
                }
            `, { ...cleanEnv, PATH: bins + path.delimiter + (process.env.PATH ?? '') }, root);
            assert.equal(result.status, 0, result.stderr);
            const args = fs.readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
            assert.deepEqual(args.map(argv => argv[argv.indexOf('-m') + 1]), ['cfg-mini', 'cfg-full']);
            assert.deepEqual(args.map(argv => argv.find(arg => arg.startsWith('model_reasoning_effort='))),
                phase === 'implement' ? ['model_reasoning_effort=low', 'model_reasoning_effort=max'] : ['model_reasoning_effort=high', 'model_reasoning_effort=high']);
        });
    });
}

void test('--ship skips invalid main role and Codex settings and reaches archive', () => {
    withTempDir('codex-ship-exempt-', dir => {
        const { localDir, fakeTools, branch, tip } = prepareShipFixture(dir, ['codex-ship'], {
            initialFiles: { '.canon/config.json': '{"roles":{"author":"invalid"},"codex":{"implement_effort":{"M":"ultra"}}}' },
        });
        const result = runCanon(localDir, ['codex-ship', '--ship'], fakeTools, {
            FAKE_GH_MERGED_PR_NUMBER: '604', FAKE_GH_PR_HEAD: branch,
            FAKE_GH_PR_BASE: 'main', FAKE_GH_HEAD_REF_OID: tip,
        });
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stderr, /invalid "(?:roles|codex)"|unknown key.*(?:roles|codex)/);
        assert.ok(fs.existsSync(path.join(localDir, 'tasks/_archive/codex-ship/status.json')));
    });
});

void test('--ship skips invalid main code review settings and reaches archive', () => {
    withTempDir('code-review-ship-exempt-', dir => {
        const { localDir, fakeTools, branch, tip } = prepareShipFixture(dir, ['review-ship'], {
            initialFiles: { '.canon/config.json': '{"code_review":{"test_findings":true}}' },
        });
        const result = runCanon(localDir, ['review-ship', '--ship'], fakeTools, {
            FAKE_GH_MERGED_PR_NUMBER: '604', FAKE_GH_PR_HEAD: branch,
            FAKE_GH_PR_BASE: 'main', FAKE_GH_HEAD_REF_OID: tip,
        });
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stderr, /code_review\.test_findings/);
        assert.ok(fs.existsSync(path.join(localDir, 'tasks/_archive/review-ship/status.json')));
    });
});

void test('startup uses main-checkout roles, rejects invalid dry runs, and warns once', () => {
    withTempDir('roles-main-root-', dir => {
        const { localDir, fakeTools } = prepareSharedWorktreeShipFixture(dir, ['codex-a', 'codex-b'], { prNumber: 603 });
        const flags = { CANON_WORKTREES_ROOT: path.join(dir, 'worktrees') };
        writeRel(path.join(dir, 'worktrees/codex-a'), '.canon/config.json', '{"roles":{"author":"wrong-worktree"}}');
        writeRel(localDir, '.canon/config.json', '{"roles":{"author":"codex","foo":true,"cold_reviewers":[]}}');
        const run = runCanon(localDir, ['codex-a', '--dry-run'], fakeTools, flags);
        assert.equal(run.status, 0, run.stderr);
        assert.doesNotMatch(run.stderr, /wrong-worktree/);
        assert.equal(run.stderr.match(/roles\.foo/g)?.length, 1);
        writeRel(localDir, '.canon/config.json', '{"roles":{"author":"wrong-main"}}');
        for (const args of [['--dry-run'], ['--ship', '--dry-run']]) {
            const invalid = runCanon(localDir, ['codex-a', ...args], fakeTools, flags);
            assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
            assert.match(invalid.stderr, /roles\.author.*claude, codex, agy.*"wrong-main"/);
        }
    });
});
