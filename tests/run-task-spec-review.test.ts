import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidSpecReviewLensReturn } from '../src/orchestrator/phases/spec-review.js';
import { readLensSections, runNamedLens, runValidatedLens } from '../src/orchestrator/phases/code-review.js';

void test('spec lens validates shape, findings, signal, and duplicate markers', () => {
    const render = (shape: string, findings: string, signal: string): string =>
        `SHAPE_CHECK: ${shape}\nFINDINGS: ${findings}\nOVERALL_SIGNAL: ${signal}`;
    const cases: [string, boolean][] = [
        [render('no concerns', 'none', 'approve'), true],
        [render('no concerns.', '(none)', 'approve'), true],
        [render('none', '1. [Blocking] issue', 'changes_requested'), true],
        [render('none', '- [nit] minor\ncontinuation', 'approve'), true],
        [render('none', '- [blocking] task-a: problem\n  - Evidence: spec.md:4', 'changes_requested'), true],
        [render('none', '- [nit] task-a: detail\n  - Evidence: spec.md:4', 'approve'), true],
        [render('none', '- [nit] a\n  - [blocking] b', 'changes_requested'), true],
        ['SHAPE_CHECK: none\nFINDINGS:\n - [nit] a\n  - [blocking] b\nOVERALL_SIGNAL: changes_requested', true],
        ['SHAPE_CHECK: none\nFINDINGS:\n- [nit] a\n  - [blocking] b\nOVERALL_SIGNAL: changes_requested', true],
        [render('none', '- [nit] a\n  - [blocking] b', 'approve'), false],
        [render('none', '- [nit] a\n  - [nit] b', 'approve'), true],
        ['SHAPE_CHECK: none\nFINDINGS:\n  - [nit] a\n- [blocking] b\n - Evidence: source\nOVERALL_SIGNAL: changes_requested', true],
        ['SHAPE_CHECK: none\nFINDINGS:\n- [nit] a\n    - [blocking] b\n  - Evidence: source\nOVERALL_SIGNAL: changes_requested', true],
        ['SHAPE_CHECK: none\nFINDINGS:\n- [nit] a\n    - [blocking] b\n- Untagged peer\nOVERALL_SIGNAL: changes_requested', false],
        [render('none', '- [nit] task-a: detail\n  - Evidence: [blocking] issue', 'approve'), false],
        [render('none', '- [blocking] a\n  - Evidence: source\n- untagged item', 'changes_requested'), false],
        ['SHAPE_CHECK: none\nFINDINGS:\n  - [nit] a\n    - evidence\n  - untagged item\nOVERALL_SIGNAL: approve', false],
        [render('none', '- task-a: [blocking] problem', 'changes_requested'), false],
        [render('none', '**task-a**\n- [blocking] problem', 'changes_requested'), false],
        [render('none', '- [nit] task-a: detail\n\t- evidence', 'approve'), true],
        [render('none', '- [nit] a\n- Untagged: AC-2 cannot be implemented', 'approve'), false],
        [render('none', '- [nit] a\n- none', 'approve'), false],
        [render('none', '- none', 'approve'), true],
        [render('none', '- [nit] a\n1. **P1** [blocking] b', 'approve'), false],
        [render('none', '- [nit] a\n- **Blocking**: AC-2 is wrong', 'approve'), false],
        [render('none', '- [nit] a\n- spec.md:4 [blocking] AC-2 wrong', 'approve'), false],
        [render('none', '- [nit] a\ncontinued [blocking] issue', 'approve'), false],
        [render('none', '- [nit] a\ncontinued [blocking] issue', 'changes_requested'), false],
        [render('none', '- [blocking] a\n- untagged item', 'changes_requested'), false],
        ['FINDINGS: none\nOVERALL_SIGNAL: approve', false],
        ['SHAPE_CHECK: none\nOVERALL_SIGNAL: approve', false],
        ['SHAPE_CHECK: none\nFINDINGS: none', false],
        [render('none', 'none', 'approve') + '\nSHAPE_CHECK: none', false],
        [render('none', 'none', 'approve') + '\nOVERALL_SIGNAL: approve', false],
        [render('**none**', '- [nit] minor', 'APPROVE'), true],
        [render('concern', 'none', 'approve'), false],
        [render('none', '[blocking] problem', 'approve'), false],
        [render('concern', 'none', 'changes_requested'), true],
        [render('none', '[blocking] problem', 'changes_requested'), true],
        [render('none', '[nit] small\n[blocking] problem', 'changes_requested'), true],
        [render('none', '[nit] minor', 'changes_requested'), false],
        [render('none', '', 'approve'), false],
        [render('', 'none', 'approve'), false],
        [render('none', 'untagged prose', 'approve'), false],
        [render('none', 'none', 'unknown'), false],
        [`${render('none', 'none', 'approve')}\nFINDINGS: none`, false],
        ['```\n' + render('none', 'none', 'approve') + '\n```', true],
    ];
    for (const [input, expected] of cases) assert.equal(isValidSpecReviewLensReturn(input), expected, input);
});

void test('lens section reader preserves indentation only when requested', () => {
    const text = 'FINDINGS:\n  - [nit] issue\n    - evidence\nOVERALL_SIGNAL: approve';
    const marker = /^(FINDINGS|OVERALL_SIGNAL):[ \t]*(.*)$/;
    assert.deepEqual(readLensSections(text, marker)?.get('FINDINGS'), ['', '- [nit] issue', '- evidence']);
    assert.deepEqual(readLensSections(text, marker, { preserveIndent: true })?.get('FINDINGS'), ['', '  - [nit] issue', '    - evidence']);
});

void test('shared lens helpers retain defaults and allow spec-review labels', async () => {
    const empty = (): Promise<{ exitCode: number; text: string }> => Promise.resolve({ exitCode: 0, text: '' });
    await assert.rejects(runValidatedLens('test', 'codex', empty, () => false), /No review\.md round was written/);
    await assert.rejects(runValidatedLens('test', 'codex', empty, () => false, 'spec-review.md'), /No spec-review\.md round was written/);
    const fail = (): Promise<string> => Promise.reject(new Error('failure'));
    await assert.rejects(runNamedLens('test', 'codex', fail), /code-review lens failed/);
    await assert.rejects(runNamedLens('test', 'codex', fail, 'spec-review'), /spec-review lens failed/);
});

void test('override guard keeps a completed filled review and resets an unfilled review', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { readStatus, writeStatus } = await import('../src/orchestrator/state.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-guard-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const backend = agentBackendById('codex');
    const original = backend.run.bind(backend);
    try {
        for (const filled of [true, false]) {
            const id = filled ? 'spec-guard-filled-unique' : 'spec-guard-blank-unique';
            fs.mkdirSync(path.join(root, id));
            const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
            Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
            status.phases.spec!.status = 'done';
            fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
            backend.run = () => {
                fs.writeFileSync(path.join(root, id, 'spec-review.md'), filled
                    ? '# Completed review\n\n- [x] **Approved**\n'
                    : fs.readFileSync('.canon/templates/spec-review.md', 'utf8'));
                if (filled) {
                    const current = readStatus(id);
                    current.phases.spec_review!.status = 'done';
                    writeStatus(id, current);
                }
                return Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: '' });
            };
            await runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }], provider: 'mixed', roles: roleConfigFor('mixed'), tier: 'full', isBundle: false }, false, null);
            assert.equal(readStatus(id).phases.spec_review!.status, filled ? 'done' : 'pending');
            assert.equal(fs.readdirSync(path.join(root, id)).some(file => file.startsWith('spec-review-lens-')), false);
        }
    } finally {
        backend.run = original;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('multi-slot lenses run headless before the interactive foreman', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { readStatus } = await import('../src/orchestrator/state.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-lenses-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const claude = agentBackendById('claude');
    const codex = agentBackendById('codex');
    const originalClaude = claude.run.bind(claude), originalCodex = codex.run.bind(codex);
    try {
        const id = 'spec-lenses-unique';
        fs.mkdirSync(path.join(root, id));
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
        status.phases.spec!.status = 'done';
        fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
        fs.writeFileSync(path.join(root, id, 'spec-review-lens-agy.md'), 'stale');
        const calls: string[] = [];
        claude.run = request => {
            calls.push('claude-lens');
            assert.equal(request.interactive, false);
            assert.equal(request.headlessMode, 'lens');
            assert.equal(request.metricAgent, 'claude:spec-review-lens');
            return Promise.resolve({ backend: 'claude', sessionId: 'lens', exitCode: 0, capturedStdout: '', text: 'SHAPE_CHECK: none\nFINDINGS: none\nOVERALL_SIGNAL: approve' });
        };
        codex.run = request => {
            if (request.headlessMode === 'lens') {
                calls.push('codex-lens');
                assert.equal(request.interactive, false);
                return Promise.resolve({ backend: 'codex', sessionId: 'lens', exitCode: 0, capturedStdout: '', text: 'SHAPE_CHECK: none\nFINDINGS: [nit] minor\nOVERALL_SIGNAL: approve' });
            }
            calls.push('foreman');
            assert.equal(request.interactive, true);
            assert.ok(fs.existsSync(path.join(root, id, 'spec-review-lens-claude.md')));
            assert.ok(fs.existsSync(path.join(root, id, 'spec-review-lens-codex.md')));
            assert.ok(request.prompt.indexOf('spec-Claude') < request.prompt.indexOf('spec-Codex'));
            fs.writeFileSync(path.join(root, id, 'spec-review.md'), '# Completed\n');
            return Promise.resolve({ backend: 'codex', sessionId: 'foreman', exitCode: 0, capturedStdout: '', text: '' });
        };
        const roles = { ...roleConfigFor('mixed'), spec_reviewers: ['claude', 'codex'] as const };
        const result = await runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }], provider: 'mixed', roles, tier: 'full', isBundle: false }, true, null);
        assert.deepEqual(calls, ['claude-lens', 'codex-lens', 'foreman']);
        assert.equal(result?.sessionId, 'foreman');
        assert.equal(fs.existsSync(path.join(root, id, 'spec-review-lens-agy.md')), false);
        assert.equal(readStatus(id).sessions?.spec_reviewer, undefined);
    } finally {
        claude.run = originalClaude; codex.run = originalCodex;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('failed lenses restore counters, publish no artifacts, and strip lens sessions', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { AgentSessionError } = await import('../src/orchestrator/agents/errors.js');
    const { readStatus, writeStatus } = await import('../src/orchestrator/state.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-lens-failure-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const claude = agentBackendById('claude'), codex = agentBackendById('codex');
    const originalClaude = claude.run.bind(claude), originalCodex = codex.run.bind(codex);
    try {
        const id = 'spec-lens-failure-unique';
        fs.mkdirSync(path.join(root, id));
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
        status.phases.spec!.status = 'done';
        Object.assign(status.phases.spec_review!, { verdict: 'changes_requested', iterations: 1, iterations_current_loop: 1, iterations_total: 2, changes_requested_total: 1, preflight_rejections_current_loop: 1 });
        status.sessions = { spec_reviewer: 'foreman-1' };
        fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
        claude.run = () => {
            const current = readStatus(id);
            Object.assign(current.phases.spec_review!, { verdict: 'approved', iterations: 9, iterations_current_loop: 9, iterations_total: 9, changes_requested_total: 9, preflight_rejections_current_loop: 9 });
            writeStatus(id, current);
            return Promise.reject(new AgentSessionError({ agent: 'claude', kind: 'exit_code', sessionId: 'lens-1', reason: 'failed' }));
        };
        codex.run = () => Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 1, capturedStdout: '', text: '', usageLimit: true, failureMessage: 'quota' });
        const roles = { ...roleConfigFor('mixed'), spec_reviewer: 'claude' as const, spec_reviewers: ['claude', 'codex'] as const };
        await assert.rejects(runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 2, rerouteCount: 0 }], provider: 'mixed', roles, tier: 'full', isBundle: false }, false, null), error => {
            assert.ok(error instanceof AgentSessionError);
            assert.equal(error.kind, 'usage_limit');
            assert.equal(error.sessionId, null);
            return true;
        });
        const restored = readStatus(id).phases.spec_review!;
        assert.deepEqual([restored.verdict, restored.iterations, restored.iterations_current_loop, restored.iterations_total, restored.changes_requested_total, restored.preflight_rejections_current_loop], ['changes_requested', 1, 1, 2, 1, 1]);
        assert.equal(readStatus(id).sessions?.spec_reviewer, 'foreman-1');
        assert.equal(fs.readdirSync(path.join(root, id)).some(file => file.startsWith('spec-review-lens-')), false);
        codex.run = () => Promise.resolve({ backend: 'codex', sessionId: 'lens-ok', exitCode: 0, capturedStdout: '', text: 'SHAPE_CHECK: none\nFINDINGS: none\nOVERALL_SIGNAL: approve' });
        await assert.rejects(runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 2, rerouteCount: 0 }], provider: 'mixed', roles, tier: 'full', isBundle: false }, false, null), error => {
            assert.ok(error instanceof AgentSessionError);
            assert.equal(error.agent, 'claude');
            assert.equal(error.sessionId, null);
            assert.match(error.reason, /spec-Claude spec-review lens failed/);
            return true;
        });
        assert.equal(readStatus(id).sessions?.spec_reviewer, 'foreman-1');
        const { withAgentSessionPark } = await import('../src/orchestrator/main.js');
        const { usableSessionId } = await import('../src/orchestrator/state.js');
        const beforePark = readStatus(id);
        beforePark.session_backends = { spec_reviewer: 'claude' };
        writeStatus(id, beforePark);
        const originalExit = process.exit.bind(process);
        process.exit = () => { throw new Error('park-exit'); };
        try {
            await assert.rejects(withAgentSessionPark('spec_review', [id], () => runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 2, rerouteCount: 0 }], provider: 'mixed', roles, tier: 'full', isBundle: false }, false, null)), /park-exit/);
        } finally { process.exit = originalExit; }
        const parked = readStatus(id);
        assert.equal(parked.phases.spec_review!.status, 'blocked');
        assert.equal(parked.sessions?.spec_reviewer, 'foreman-1');
        assert.equal(parked.session_backends?.spec_reviewer, 'claude');
        assert.equal(usableSessionId([id], 'spec_reviewer', roles), 'foreman-1');
    } finally {
        claude.run = originalClaude; codex.run = originalCodex;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('Claude prompt measurement uses the same role prefix as launch for fresh and resumed sessions', async () => {
    const { promptArgFor } = await import('../src/orchestrator/agents/backend.js');
    const { claudeRolePrompt, claudePromptArg } = await import('../src/orchestrator/agents/claude.js');
    for (const resumeId of [null, 'resume-id']) {
        const options = { interactive: false, resumeId, role: 'spec_reviewer' as const };
        assert.equal(promptArgFor('claude', 'review', options), claudePromptArg(claudeRolePrompt('review', options), options));
        assert.notEqual(promptArgFor('claude', 'review', options), promptArgFor('claude', 'review', { interactive: false, resumeId }));
        assert.equal(promptArgFor('claude', 'review', { ...options, role: 'reviewer' }), promptArgFor('claude', 'review', { interactive: false, resumeId }));
    }
});

void test('large lens returns fall back to written override paths', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-lens-large-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const claude = agentBackendById('claude'), codex = agentBackendById('codex');
    const originalClaude = claude.run.bind(claude), originalCodex = codex.run.bind(codex);
    try {
        const id = 'spec-lens-large-unique';
        fs.mkdirSync(path.join(root, id));
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
        status.phases.spec!.status = 'done';
        fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
        const lensText = `SHAPE_CHECK: none\nFINDINGS: [nit] ${'x'.repeat(60000)}\nOVERALL_SIGNAL: approve`;
        claude.run = () => Promise.resolve({ backend: 'claude', sessionId: null, exitCode: 0, capturedStdout: '', text: lensText });
        codex.run = request => {
            if (request.headlessMode === 'lens') return Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: lensText });
            assert.ok(request.prompt.includes(path.join(root, id, 'spec-review-lens-claude.md')));
            assert.ok(request.prompt.includes(path.join(root, id, 'spec-review-lens-codex.md')));
            assert.equal(request.prompt.includes('x'.repeat(1000)), false);
            fs.writeFileSync(path.join(root, id, 'spec-review.md'), '# Review\n');
            return Promise.resolve({ backend: 'codex', sessionId: 'foreman', exitCode: 0, capturedStdout: '', text: '' });
        };
        const roles = { ...roleConfigFor('mixed'), spec_reviewers: ['claude', 'codex'] as const };
        await runSpecReviewPhase({ tasks: [{ taskId: id, title: id, status, specReviewVerdict: '', iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }], provider: 'mixed', roles, tier: 'full', isBundle: false }, false, null);
    } finally {
        claude.run = originalClaude; codex.run = originalCodex;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('Claude foreman budget includes role prefix and respects interactive mode near the boundary', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById, promptArgFor } = await import('../src/orchestrator/agents/backend.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { CODE_REVIEW_PROMPT_BYTE_BUDGET } = await import('../src/orchestrator/phases/code-review.js');
    const { promptSpecReviewForeman } = await import('../src/orchestrator/prompts/index.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-budget-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const claude = agentBackendById('claude'), codex = agentBackendById('codex');
    const originalClaude = claude.run.bind(claude), originalCodex = codex.run.bind(codex);
    try {
        const id = 'spec-budget-unique';
        fs.mkdirSync(path.join(root, id));
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
        status.phases.spec!.status = 'done';
        fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
        const roles = { ...roleConfigFor('mixed'), spec_reviewer: 'claude' as const, spec_reviewers: ['codex'] as const };
        const state = { tasks: [{ taskId: id, title: id, status, specReviewVerdict: '' as const, iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }], provider: 'mixed' as const, roles, tier: 'full' as const, isBundle: false };
        const options = { isReroute: false, fullSendActive: false };
        const lensPath = path.join(root, id, 'spec-review-lens-codex.md');
        const makeText = (n: number): string => `SHAPE_CHECK: none\nFINDINGS: [nit] ${'x'.repeat(n)}\nOVERALL_SIGNAL: approve`;
        const render = (text: string): string => promptSpecReviewForeman(state, [{ backend: 'codex', label: 'spec-Codex', path: lensPath, findings: text }], 'inline', options);
        const base = render(makeText(0));
        const unprefixedBytes = Buffer.byteLength(promptArgFor('claude', base, { interactive: false, resumeId: null }));
        const prefix = Buffer.byteLength(promptArgFor('claude', base, { interactive: false, resumeId: null, role: 'spec_reviewer' })) - unprefixedBytes;
        const lensText = makeText(CODE_REVIEW_PROMPT_BYTE_BUDGET - unprefixedBytes - Math.floor(prefix / 2));
        const inline = render(lensText);
        assert.ok(Buffer.byteLength(promptArgFor('claude', inline, { interactive: false, resumeId: null })) <= CODE_REVIEW_PROMPT_BYTE_BUDGET);
        assert.ok(Buffer.byteLength(promptArgFor('claude', inline, { interactive: false, resumeId: null, role: 'spec_reviewer' })) > CODE_REVIEW_PROMPT_BYTE_BUDGET);
        codex.run = () => Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: lensText });
        let interactive = false;
        claude.run = request => {
            assert.equal(request.interactive, interactive);
            assert.equal(request.prompt.includes('x'.repeat(1000)), interactive);
            if (!interactive) assert.ok(request.prompt.includes(lensPath));
            fs.writeFileSync(path.join(root, id, 'spec-review.md'), '# Review\n');
            return Promise.resolve({ backend: 'claude', sessionId: null, exitCode: 0, capturedStdout: '', text: '' });
        };
        await runSpecReviewPhase(state, false, null);
        interactive = true;
        await runSpecReviewPhase(state, true, null);
        const { promptSpecReviewLens } = await import('../src/orchestrator/prompts/index.js');
        const sizeFor = (size: number): { lens: number; foreman: number; state: typeof state } => {
            const oversizedState = { ...state, tasks: [{ ...state.tasks[0], title: 'T'.repeat(size) }] };
            const lensPrompt = promptSpecReviewLens(oversizedState, { ...options, backend: 'codex' });
            const foremanPrompt = promptSpecReviewForeman(oversizedState, [{ backend: 'codex', label: 'spec-Codex', path: lensPath, findings: makeText(0) }], 'by_path', options);
            return { state: oversizedState,
                lens: Buffer.byteLength(promptArgFor('codex', lensPrompt, { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' })),
                foreman: Buffer.byteLength(promptArgFor('claude', foremanPrompt, { interactive: false, resumeId: null, role: 'spec_reviewer' })) };
        };
        const initial = sizeFor(0);
        const candidate = sizeFor(CODE_REVIEW_PROMPT_BYTE_BUDGET - initial.lens);
        assert.ok(candidate.lens <= CODE_REVIEW_PROMPT_BYTE_BUDGET && candidate.foreman > CODE_REVIEW_PROMPT_BYTE_BUDGET);
        {
            let calls = 0;
            const { readStatus, writeStatus } = await import('../src/orchestrator/state.js');
            codex.run = () => {
                const current = readStatus(id);
                current.phases.spec_review!.iterations_total = 9;
                writeStatus(id, current);
                return Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: makeText(0) });
            };
            claude.run = () => { calls++; throw new Error('foreman must not launch'); };
            await assert.rejects(runSpecReviewPhase(candidate.state, false, null), /spec_review foreman.*prompt budget/);
            assert.equal(calls, 0);
            assert.equal(readStatus(id).phases.spec_review!.iterations_total, 0);
        }
    } finally {
        claude.run = originalClaude; codex.run = originalCodex;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('Claude backend launches exactly the measured prompt argument', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { claudeBackend } = await import('../src/orchestrator/agents/claude.js');
    const { promptArgFor } = await import('../src/orchestrator/agents/backend.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-argv-'));
    const previous = process.env.PATH;
    const capture = path.join(root, 'argv');
    fs.writeFileSync(path.join(root, 'claude'), [
        `#!${process.execPath}`,
        `require('node:fs').appendFileSync(${JSON.stringify(capture)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
        'console.log(JSON.stringify({type:"result",result:"done"}));',
    ].join('\n'), { mode: 0o755 });
    process.env.PATH = `${root}${path.delimiter}${previous ?? ''}`;
    try {
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        const tasks = [{ taskId: 'argv-fixture', title: 'argv', status, specReviewVerdict: '' as const, iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }];
        for (const role of ['spec_reviewer', 'reviewer'] as const) {
            for (const resumeId of [null, 'previous-session']) {
                const options = { role, interactive: false, resumeId };
                await claudeBackend.run({ ...options, phase: role === 'reviewer' ? 'code_review' : 'spec_review', tasks, prompt: 'spec prompt', cwd: root });
                const args = JSON.parse(fs.readFileSync(capture, 'utf8').trim().split('\n').at(-1)!) as string[];
                assert.equal(args[args.indexOf('-p') + 1], promptArgFor('claude', 'spec prompt', options));
                if (role === 'reviewer') assert.equal(promptArgFor('claude', 'spec prompt', options), promptArgFor('claude', 'spec prompt', { interactive: false, resumeId }));
            }
        }
    } finally {
        if (previous === undefined) delete process.env.PATH; else process.env.PATH = previous;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('one lens, Gemini bundle, failure mapping, and oversized lens', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { AgentSessionError } = await import('../src/orchestrator/agents/errors.js');
    const { readStatus } = await import('../src/orchestrator/state.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-matrix-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const codex = agentBackendById('codex'), agy = agentBackendById('agy');
    const originalCodex = codex.run.bind(codex), originalAgy = agy.run.bind(agy);
    const good = 'SHAPE_CHECK: none\nFINDINGS: none\nOVERALL_SIGNAL: approve';
    try {
        const ids = ['spec-matrix-one', 'spec-matrix-two'];
        const tasks = ids.map(id => {
            fs.mkdirSync(path.join(root, id));
            const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
            Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
            status.phases.spec!.status = 'done';
            status.phases.spec_review!.iterations_total = 2;
            fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
            fs.writeFileSync(path.join(root, id, 'spec-review-lens-claude.md'), 'stale');
            return { taskId: id, title: id, status, specReviewVerdict: '' as const, iterations: 0, iterations_current_loop: 0, iterations_total: 2, rerouteCount: 0 };
        });
        const roles = { ...roleConfigFor('mixed'), spec_reviewers: ['agy', 'codex'] as const };
        const state = { tasks, provider: 'mixed' as const, roles, tier: 'full' as const, isBundle: true };
        const seen: string[] = [];
        let releaseAgy: (() => void) | undefined;
        agy.run = request => {
            seen.push('agy');
            assert.equal(request.metricAgent, 'agy:spec-review-lens');
            assert.equal(request.resumeId, null);
            assert.equal(request.wrapForResume, false);
            return new Promise(resolve => { releaseAgy = () => resolve({ backend: 'agy', sessionId: null, exitCode: 0, capturedStdout: '', text: good }); });
        };
        codex.run = request => {
            if (request.headlessMode === 'lens') {
                seen.push('codex');
                releaseAgy?.();
                assert.equal(request.metricAgent, 'codex:spec-review-lens');
                return Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: good });
            }
            seen.push('foreman');
            for (const id of ids) fs.writeFileSync(path.join(root, id, 'spec-review.md'), fs.readFileSync('.canon/templates/spec-review.md'));
            return Promise.resolve({ backend: 'codex', sessionId: null, exitCode: 0, capturedStdout: '', text: '' });
        };
        await runSpecReviewPhase(state, false, null);
        assert.deepEqual(seen, ['agy', 'codex', 'foreman']);
        for (const id of ids) {
            assert.equal(fs.readFileSync(path.join(root, id, 'spec-review-lens-agy.md'), 'utf8'), good);
            assert.equal(fs.readFileSync(path.join(root, id, 'spec-review-lens-codex.md'), 'utf8'), good);
            assert.equal(fs.existsSync(path.join(root, id, 'spec-review-lens-claude.md')), false);
            assert.equal(readStatus(id).phases.spec_review!.status, 'pending');
        }
        seen.length = 0;
        await runSpecReviewPhase({ ...state, tasks: [tasks[0]], isBundle: false, roles: { ...roles, spec_reviewers: ['codex'] } }, false, null);
        assert.deepEqual(seen, ['codex', 'foreman']);
        let calls = 0;
        for (const failure of ['invalid', 'exit', 'limit'] as const) {
            calls = 0;
            codex.run = () => {
                calls++;
                return Promise.resolve({ backend: 'codex', sessionId: 'lens', exitCode: failure === 'invalid' ? 0 : 3, capturedStdout: '', text: 'invalid', ...(failure === 'limit' ? { usageLimit: true, failureMessage: 'quota' } : {}) });
            };
            await assert.rejects(runSpecReviewPhase({ ...state, tasks: [tasks[0]], isBundle: false, roles: { ...roles, spec_reviewers: ['codex'] } }, false, null), error => {
                assert.ok(error instanceof AgentSessionError);
                assert.equal(error.kind, failure === 'limit' ? 'usage_limit' : 'exit_code');
                assert.equal(error.sessionId, null);
                if (failure === 'invalid') assert.match(error.reason, /No spec-review\.md round was written/);
                return true;
            });
            assert.equal(calls, failure === 'invalid' ? 2 : 1);
            assert.equal(readStatus(ids[0]).phases.spec_review!.iterations_total, 2);
        }
        calls = 0;
        agy.run = () => { calls++; return Promise.resolve({ backend: 'agy', sessionId: null, exitCode: 4, capturedStdout: '', text: '', failureMessage: 'gemini failed' }); };
        await assert.rejects(runSpecReviewPhase({ ...state, tasks: [tasks[0]], isBundle: false, roles: { ...roles, spec_reviewers: ['agy'] } }, false, null), error => {
            assert.ok(error instanceof AgentSessionError);
            assert.equal(error.agent, 'agy');
            assert.equal(error.kind, 'exit_code');
            assert.match(error.reason, /gemini failed/);
            return true;
        });
        assert.equal(calls, 1);
        calls = 0;
        const huge = { ...tasks[0], title: 'x'.repeat(100001) };
        await assert.rejects(runSpecReviewPhase({ ...state, tasks: [huge], isBundle: false, roles: { ...roles, spec_reviewers: ['codex'] } }, false, null), /prompt budget/);
        assert.equal(calls, 0);
        assert.equal(readStatus(ids[0]).phases.spec_review!.iterations_total, 2);
        const { withAgentSessionPark } = await import('../src/orchestrator/main.js');
        const exit = process.exit.bind(process);
        process.exit = () => { throw new Error('oversized-park'); };
        try {
            await assert.rejects(withAgentSessionPark('spec_review', [ids[0]], () => runSpecReviewPhase({ ...state, tasks: [huge], isBundle: false, roles: { ...roles, spec_reviewers: ['codex'] } }, false, null)), /oversized-park/);
        } finally { process.exit = exit; }
        assert.equal(readStatus(ids[0]).phases.spec_review!.status, 'blocked');
        assert.equal(readStatus(ids[0]).phases.spec_review!.iterations_total, 2);
        assert.equal(calls, 0);
    } finally {
        codex.run = originalCodex; agy.run = originalAgy;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

void test('resumed multi-slot foreman receives session and budgets the larger fresh fallback', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { agentBackendById, promptArgFor } = await import('../src/orchestrator/agents/backend.js');
    const { runSpecReviewPhase } = await import('../src/orchestrator/phases/spec-review.js');
    const { CODE_REVIEW_PROMPT_BYTE_BUDGET } = await import('../src/orchestrator/phases/code-review.js');
    const { promptSpecReviewForeman } = await import('../src/orchestrator/prompts/index.js');
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-resume-budget-'));
    const old = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = root;
    const claude = agentBackendById('claude'), codex = agentBackendById('codex');
    const originalClaude = claude.run.bind(claude), originalCodex = codex.run.bind(codex);
    try {
        const id = 'spec-resume-budget-unique';
        fs.mkdirSync(path.join(root, id));
        const status = JSON.parse(fs.readFileSync('.canon/templates/status.json', 'utf8')) as import('../src/orchestrator/types.js').StatusJson;
        Object.assign(status, { id, title: id, worktree: false, human_spec_gate: false });
        status.phases.spec!.status = 'done';
        fs.writeFileSync(path.join(root, id, 'status.json'), JSON.stringify(status));
        const roles = { ...roleConfigFor('mixed'), spec_reviewer: 'claude' as const, spec_reviewers: ['codex'] as const };
        const state = { tasks: [{ taskId: id, title: id, status, specReviewVerdict: '' as const, iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0 }], provider: 'mixed' as const, roles, tier: 'full' as const, isBundle: false };
        const lensPath = path.join(root, id, 'spec-review-lens-codex.md');
        const makeText = (n: number): string => `SHAPE_CHECK: none\nFINDINGS: [nit] ${'z'.repeat(n)}\nOVERALL_SIGNAL: approve`;
        const render = (text: string): string => promptSpecReviewForeman(state, [{ backend: 'codex', label: 'spec-Codex', path: lensPath, findings: text }], 'inline', { isReroute: false, fullSendActive: false });
        const prompt = render(makeText(0));
        const bytes = (text: string, resumeId: string | null): number => Buffer.byteLength(promptArgFor('claude', text, { interactive: false, resumeId, role: 'spec_reviewer' }));
        const fresh = bytes(prompt, null), resumed = bytes(prompt, 'foreman-session');
        assert.ok(fresh > resumed, `expected fresh ${fresh} to exceed resumed ${resumed}`);
        const findings = makeText(CODE_REVIEW_PROMPT_BYTE_BUDGET - fresh + Math.floor((fresh - resumed) / 2));
        assert.ok(bytes(render(findings), null) > CODE_REVIEW_PROMPT_BYTE_BUDGET);
        assert.ok(bytes(render(findings), 'foreman-session') <= CODE_REVIEW_PROMPT_BYTE_BUDGET);
        codex.run = request => {
            assert.equal(request.resumeId, null);
            assert.equal(request.headlessMode, 'lens');
            return Promise.resolve({ backend: 'codex', sessionId: 'lens-session', exitCode: 0, capturedStdout: '', text: findings });
        };
        claude.run = request => {
            assert.equal(request.resumeId, 'foreman-session');
            assert.ok(request.prompt.includes(lensPath));
            assert.equal(request.prompt.includes('z'.repeat(1000)), false);
            fs.writeFileSync(path.join(root, id, 'spec-review.md'), '# Review\n');
            return Promise.resolve({ backend: 'claude', sessionId: 'foreman-session', exitCode: 0, capturedStdout: '', text: '' });
        };
        await runSpecReviewPhase(state, false, 'foreman-session');
    } finally {
        claude.run = originalClaude; codex.run = originalCodex;
        if (old === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE; else process.env.CANON_TASKS_DIR_OVERRIDE = old;
        fs.rmSync(root, { recursive: true, force: true });
    }
});
