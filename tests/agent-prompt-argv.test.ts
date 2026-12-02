import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { promptColdReviewAgy } from '../src/orchestrator/prompts/index.js';
import { runAgy, runColdAgyReview } from '../src/orchestrator/agents/agy.js';
import { runClaude } from '../src/orchestrator/agents/claude.js';
import { runCodex } from '../src/orchestrator/agents/codex.js';
import { CODEX_HEADLESS, makePromptArgSafe, toResumePrompt } from '../src/orchestrator/prompts/helpers.js';

void test('prompt argv escaping leaves ordinary content unchanged and replaces every NUL', () => {
    for (const prompt of ['', 'Review café 🐈\n\\0 literal escape\n', 'line\r\ntwo']) {
        assert.equal(makePromptArgSafe(prompt), prompt);
    }
    assert.equal(makePromptArgSafe('\0before\0after\0'), '\\0before\\0after\\0');
});

void test('agent argv safely preserves a text diff with late NUL bytes across session paths', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-prompt-argv-'));
    const previousPath = process.env.PATH;
    try {
        // Git misses binary content when its first NUL is past the initial 8000 bytes.
        const prefix = 'A'.repeat(9000) + '\n';
        fs.writeFileSync(path.join(dir, 'before.pdf'), prefix + 'old\0payload\n');
        fs.writeFileSync(path.join(dir, 'after.pdf'), prefix + 'new\0payload\0\n');
        const diff = spawnSync('git', ['diff', '--no-index', '--', 'before.pdf', 'after.pdf'], {
            cwd: dir, encoding: 'utf8',
        });
        assert.equal(diff.status, 1, diff.stderr);
        assert.ok(diff.stdout.includes('@@'));
        assert.ok(diff.stdout.includes('\0'));
        const prompt = `Review this task diff:\n${diff.stdout}`;
        const expectedPrompt = prompt.replaceAll('\0', '\\0');
        const capture = path.join(dir, 'args.jsonl');
        for (const agent of ['claude', 'codex']) {
            fs.writeFileSync(path.join(dir, agent), [
                '#!/usr/bin/env node',
                `require('node:fs').appendFileSync(${JSON.stringify(capture)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
                "if (process.argv.includes('missing-session')) { console.error('No conversation found with session ID'); process.exit(1); }",
                'console.log(JSON.stringify({type: "result", result: ""}));',
            ].join('\n'), { mode: 0o755 });
        }
        process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;

        for (const agent of ['claude', 'codex'] as const) {
            for (const scenario of ['fresh', 'resumed', 'interactive', 'interactive-resumed', 'unwrapped', 'fallback'] as const) {
                if (agent === 'codex' && scenario === 'fallback') continue;
                fs.writeFileSync(capture, '');
                const interactive = scenario === 'interactive' || scenario === 'interactive-resumed';
                const resumeId = scenario === 'fallback' ? 'missing-session'
                    : scenario === 'resumed' || scenario === 'interactive-resumed' || scenario === 'unwrapped' ? 'session-id' : null;
                const wrapForResume = scenario !== 'unwrapped';
                if (agent === 'claude') {
                    await runClaude(prompt, interactive, resumeId, 'sonnet', 'medium', '1', undefined, dir, wrapForResume);
                } else {
                    await runCodex(prompt, interactive, resumeId, 'gpt-mini', 'high', undefined, dir, wrapForResume);
                }
                const calls = fs.readFileSync(capture, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
                assert.equal(calls.length, scenario === 'fallback' ? 2 : 1, `${agent}: ${scenario}`);
                for (const args of calls) {
                    const sentPrompt = agent === 'claude' && !interactive
                        ? args[args.indexOf('-p') + 1] : args.find(arg => arg.includes('Review this task diff:'));
                    assert.ok(sentPrompt?.endsWith(expectedPrompt), `${agent}: ${scenario} must preserve the diff with visible NUL escapes`);
                    assert.ok(args.every(arg => !arg.includes('\0')), `${agent}: ${scenario} must contain no NUL in argv`);
                }
                if (scenario === 'fallback') assert.ok(!calls[1].includes('--resume'));
            }
        }
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('agy pins exact argv for fresh, resumed, interactive and cold invocations', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-argv-'));
    try {
        const capture = path.join(dir, 'argv.jsonl');
        const agyBinary = path.join(dir, 'agy');
        fs.writeFileSync(agyBinary, [
            `#!${process.execPath}`,
            `require('node:fs').appendFileSync(${JSON.stringify(capture)}, JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2) }) + '\\n');`,
            'console.log(JSON.stringify({event:"init",conversation_id:"agy-session",init:{model:"gemini-4-hydrogen-high"}}));',
            'console.log(JSON.stringify({event:"result",result:{status:"SUCCESS",response:"No findings.",usage:{total_tokens:10}}}));',
        ].join('\n'), { mode: 0o755 });
        const model = 'gemini-4-hydrogen-high';
        const expectedFlags = ['--output-format', 'stream-json', '--dangerously-skip-permissions', '--mode', 'accept-edits', '--model', model];
        const prompt = 'Review this diff\0please.';
        const safe = makePromptArgSafe(prompt);
        for (const [interactive, resumeId, wrap] of [
            [false, null, true], [false, 'prior', true], [false, 'prior', false], [true, null, true], [true, 'prior', true],
        ] as const) {
            const result = await runAgy(prompt, interactive, resumeId, model, 'high', undefined, dir, wrap, {
                agyBinary, hasTerminal: () => interactive,
            });
            assert.equal(result.exitCode, 0);
            const { cwd, argv } = JSON.parse(fs.readFileSync(capture, 'utf8').trim().split('\n').at(-1)!) as { cwd: string; argv: string[] };
            assert.equal(fs.realpathSync(cwd), fs.realpathSync(dir));
            const rendered = resumeId && wrap ? toResumePrompt(safe) : safe;
            assert.deepEqual(argv, interactive
                ? ['--model', model, '--prompt-interactive', rendered]
                : [...expectedFlags, ...(resumeId ? ['--conversation', resumeId] : []), '-p', `${CODEX_HEADLESS}\n\n${rendered}`]);
        }
        const range = { baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40), files: ['example.ts'] };
        const result = await runColdAgyReview(range, model, 'high', dir, undefined, { agyBinary });
        const { cwd, argv } = JSON.parse(fs.readFileSync(capture, 'utf8').trim().split('\n').at(-1)!) as { cwd: string; argv: string[] };
        assert.equal(fs.realpathSync(cwd), fs.realpathSync(dir));
        assert.deepEqual(argv.slice(0, -1), [...expectedFlags, '-p']);
        assert.match(argv.at(-1)!, new RegExp(`${range.baseSha}\\.\\.${range.headSha}`));
        assert.match(argv.at(-1)!, /Do not open, list, or search anything under .*tasks\//);
        assert.match(argv.at(-1)!, /Do not create, modify, or delete any file/);
        assert.doesNotMatch(argv.at(-1)!, /\bHEAD\b|Headless session:/);
        assert.equal(result.findings, 'No findings.');
        assert.equal(result.success, true);
        assert.match(argv.at(-1)!, /- `example\.ts`/);
        assert.doesNotMatch(argv.at(-1)!, /paths omitted|--name-only/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('interactive agy inherits supplied stdin and headless agy reads EOF', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-stdin-'));
    try {
        const capture = path.join(dir, 'stdin');
        const binary = path.join(dir, 'agy');
        fs.writeFileSync(binary, [
            `#!${process.execPath}`,
            'const fs = require("node:fs");',
            `fs.writeFileSync(${JSON.stringify(capture)}, fs.readFileSync(0, "utf8") || "EOF");`,
            'console.log(JSON.stringify({event:"result",result:{status:"SUCCESS"}}));',
        ].join('\n'), { mode: 0o755 });
        for (const interactive of [true, false]) {
            const result = spawnSync(process.execPath, [
                '--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e',
                `import { runAgy } from './src/orchestrator/agents/agy.ts';
                const result = await runAgy('input fixture', ${interactive}, null, 'gemini-4-hydrogen-high', 'high', undefined, ${JSON.stringify(dir)}, true, {
                    agyBinary: ${JSON.stringify(binary)}, hasTerminal: () => ${interactive},
                });
                process.exitCode = result.exitCode;`,
            ], { input: 'hello from the parent\n', encoding: 'utf8' });
            assert.equal(result.status, 0, result.stdout + result.stderr);
            assert.equal(fs.readFileSync(capture, 'utf8'), interactive ? 'hello from the parent\n' : 'EOF');
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('cold agy review requires a successful result, zero exit and nonblank findings', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cold-result-'));
    try {
        const agyBinary = path.join(dir, 'agy');
        const range = { baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40), files: [] };
        for (const [status, response, exit] of [
            [null, '', 0], ['SUCCESS', ' \n', 0], ['ERROR', 'partial findings', 0], ['SUCCESS', 'partial findings', 3],
        ] as const) {
            fs.writeFileSync(agyBinary, [
                `#!${process.execPath}`,
                'console.log(JSON.stringify({event:"init",conversation_id:"test-session"}));',
                ...(status ? [`console.log(${JSON.stringify(JSON.stringify({ event: 'result', result: { status, response } }))});`] : []),
                `process.exitCode = ${exit};`,
            ].join('\n'), { mode: 0o755 });
            const result = await runColdAgyReview(range, 'gemini-4-hydrogen-high', 'high', dir, undefined, { agyBinary });
            assert.equal(result.success, false, JSON.stringify({ status, response, exit }));
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('cold agy bounds the inline path list by UTF-8 bytes and gives a pinned scoped fallback', () => {
    const baseSha = 'a'.repeat(40);
    const headSha = 'b'.repeat(40);
    const files = Array.from({ length: 1500 }, (_, i) => `src/${'界'.repeat(55)}-${i}.ts`);
    const prompt = promptColdReviewAgy({ baseSha, headSha, files: ['tasks/example/spec.md', ...files] });
    assert.ok(Buffer.byteLength(prompt) < 64_000, 'the prompt must leave headroom below the Linux argv per-argument limit');
    assert.doesNotMatch(prompt, /tasks\/example\/spec\.md/);
    const inlinePaths = [...prompt.matchAll(/^- `(src\/[^`]+)`$/gm)].map(match => match[1]);
    assert.ok(inlinePaths.length > 0 && inlinePaths.length < files.length);
    assert.deepEqual(inlinePaths, files.slice(0, inlinePaths.length));
    assert.ok(prompt.includes(`${files.length - inlinePaths.length} changed paths omitted`));
    assert.ok(prompt.includes(`git diff --name-only --no-renames ${baseSha}..${headSha} -- ':(top,exclude)tasks'`));
});
