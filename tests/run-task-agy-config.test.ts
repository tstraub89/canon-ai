import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseAgySection, parseDocsFreshnessConfig } from '../src/orchestrator/docs-freshness.js';
import { getAgyConfig } from '../src/orchestrator/policy.js';
import type { StatusJson } from '../src/orchestrator/types.js';
import {
    combinedOutput, prepareReviewEntryMainFixture, runReviewLoopMain, withTempDir, writeTaskStatus,
} from './run-task-safety-helpers.js';

void test('agy config resolves default, main-checkout config, then call-time env by family', () => {
    withTempDir('agy-config-', root => {
        const previousLight = process.env.AGY_MODEL_LIGHT;
        const previousStrong = process.env.AGY_MODEL_STRONG;
        try {
            delete process.env.AGY_MODEL_LIGHT;
            delete process.env.AGY_MODEL_STRONG;
            const light = [{ taskId: 'light', title: 'Light', iterations: 0, iterations_current_loop: 0, iterations_total: 0, specReviewVerdict: '', rerouteCount: 0, status: { id: 'light', task_size: 'S', phases: {} } }] as const;
            assert.equal(getAgyConfig('implement', light, root).model, 'gemini-4-hydrogen-high');
            assert.equal(getAgyConfig('code_review', [], root).model, 'gemini-4-hydrogen-high');
            fs.mkdirSync(path.join(root, '.canon'));
            fs.writeFileSync(path.join(root, '.canon/config.json'), JSON.stringify({
                agy: { models: { light: 'gemini-config-light', strong: 'gemini-config-strong' } },
            }));
            const strong = [{ ...light[0], status: { ...light[0].status, task_size: 'XL' } }] as const;
            assert.equal(getAgyConfig('implement', light, root).model, 'gemini-config-light-high');
            assert.equal(getAgyConfig('implement', strong, root).model, 'gemini-config-strong-high');
            process.env.AGY_MODEL_LIGHT = 'gemini-env-light';
            process.env.AGY_MODEL_STRONG = 'gemini-env-strong';
            assert.equal(getAgyConfig('implement', light, root).model, 'gemini-env-light-high');
            assert.equal(getAgyConfig('implement', strong, root).model, 'gemini-env-strong-high');
            process.env.AGY_MODEL_LIGHT = '  ';
            assert.equal(getAgyConfig('implement', light, root).model, 'gemini-config-light-high');
        } finally {
            if (previousLight === undefined) delete process.env.AGY_MODEL_LIGHT;
            else process.env.AGY_MODEL_LIGHT = previousLight;
            if (previousStrong === undefined) delete process.env.AGY_MODEL_STRONG;
            else process.env.AGY_MODEL_STRONG = previousStrong;
        }
    });
});

void test('agy section validates exact keys and the shared whitelist admits agy', () => {
    for (const [agy, key] of [
        [false, 'agy'], [{ models: null }, 'agy.models'], [{ models: { light: 5 } }, 'agy.models.light'],
        [{ models: { light: 'claude-opus-5-5' } }, 'agy.models.light'], [{ models: { light: '' } }, 'agy.models.light'],
        [{ models: { strong: 'gemini-4-neon ' } }, 'agy.models.strong'],
    ] as const) {
        const raw = JSON.stringify({ agy });
        const parsed = parseAgySection(raw);
        assert.equal(parsed.ok, false);
        if (!parsed.ok) assert.ok(parsed.message.includes(`"${key}" must`), parsed.message);
        const docs = parseDocsFreshnessConfig(raw);
        assert.equal(docs.ok, true);
        if (docs.ok) assert.deepEqual(docs.unknownKeys, []);
    }
    const parsed = parseAgySection('{"agy":{"effort":"high","models":{"tiny":"gemini-small"}}}');
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.deepEqual(parsed.unknownKeys, ['agy.effort', 'agy.models.tiny']);
});

void test('only Gemini startup validates agy overrides from env and the main checkout', () => {
    withTempDir('agy-config-startup-', dir => {
        const id = 'agy-config';
        const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
        const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
        status.phases.implement!.status = 'pending';
        for (const root of [fixture.localDir, fixture.worktreeDir]) fs.mkdirSync(path.join(root, '.canon'), { recursive: true });
        const main = path.join(fixture.localDir, '.canon/config.json');
        fs.writeFileSync(path.join(fixture.worktreeDir, '.canon/config.json'), '{"agy":{"models":{"strong":"claude-opus-5-5"}}}');
        const run = (provider: StatusJson['provider'], strong?: string) => {
            writeTaskStatus(fixture.tasksRoot, id, { ...status, provider });
            return runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, ['--dry-run'], {
                AGY_MODEL_LIGHT: undefined, AGY_MODEL_STRONG: strong,
            }, false);
        };
        fs.writeFileSync(main, '{"agy":{"models":{"light":"claude-opus-5-5"}}}');
        const invalidConfig = run('gemini');
        assert.equal(invalidConfig.status, 1, combinedOutput(invalidConfig));
        assert.match(invalidConfig.stderr, /agy\.models\.light.*gemini-/);
        for (const provider of ['mixed', 'claude'] as const) {
            const other = run(provider, 'claude-opus-5-5');
            assert.equal(other.status, 0, combinedOutput(other));
            assert.doesNotMatch(other.stderr, /agy\.models|AGY_MODEL_STRONG/);
        }
        fs.writeFileSync(main, '{"agy":{"typo":true}}');
        const invalidEnv = run('gemini', 'claude-opus-5-5');
        assert.equal(invalidEnv.status, 1, combinedOutput(invalidEnv));
        assert.match(invalidEnv.stderr, /AGY_MODEL_STRONG.*gemini-/);
        const good = run('gemini');
        assert.equal(good.status, 0, combinedOutput(good));
        assert.match(good.stderr, /unknown key.*agy\.typo/);
        assert.doesNotMatch(good.stderr, /agy\.models\.strong/);
        assert.match(good.stdout, /implement: Gemini \/ gemini-4-/);
    });
});
