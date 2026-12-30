import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runCodex } from '../src/orchestrator/agents/codex.ts';
import { runClaude } from '../src/orchestrator/agents/claude.ts';
import { runAgy, runColdAgyReview } from '../src/orchestrator/agents/agy.ts';
import { CODEX_HEADLESS } from '../src/orchestrator/prompts/helpers.ts';

// Pins literal session flags and model/effort/budget defaults under a scrubbed env.
// Expected argv uses current config getters and shared prompt helpers; actual
// call-site parity is covered in run-task-safety and run-task-code-review tests.
const parityRows = [
    ['spec fresh', 'author', 'spec', null, true],
    ['spec revision', 'author', 'spec', 'session', true],
    ['spec review fresh', 'spec_reviewer', 'spec_review', null, true],
    ['spec review resume', 'spec_reviewer', 'spec_review', 'session', true],
    ['plan', 'author', 'plan', null, true],
    ['implement fresh', 'implementer', 'implement', null, true],
    ['implement resume', 'implementer', 'implement', 'session', true],
    ['implement reroute', 'implementer', 'implement', 'session', false],
    ['foreman round 1', 'reviewer', 'code_review', null, true],
    ['foreman round 2', 'reviewer', 'code_review', 'session', true],
    ['qa', 'qa', 'qa', null, true],
    ['implement artifact fixup', 'implementer', 'implement', 'session', false],
    ['Codex retry', 'implementer', 'implement', 'session', true],
    ['Claude retry', 'reviewer', 'code_review', 'session', true],
    ['QA fixup', 'qa', 'qa', 'session', true],
] as const;

void test('runCodex resume argv applies the workspace-write sandbox config', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-resume-argv-'));
    const logPath = path.join(dir, 'argv.json');
    const previousPath = process.env.PATH;
    const previousLog = process.env.CODEX_RESUME_ARGV_LOG;
    fs.writeFileSync(path.join(dir, 'codex'), [
        '#!/bin/sh',
        'node -e \'require("fs").writeFileSync(process.env.CODEX_RESUME_ARGV_LOG, JSON.stringify(process.argv.slice(1)))\' "$@"',
        'printf "%s\\n" \'{"type":"thread.started","thread_id":"resumed-session"}\'',
        'printf "%s\\n" \'{"type":"item.completed","item":{"type":"agent_message","text":"resumed"}}\'',
        'printf "%s\\n" \'{"type":"turn.completed"}\'',
    ].join('\n'), { mode: 0o755 });
    process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;
    process.env.CODEX_RESUME_ARGV_LOG = logPath;
    try {
        const prompt = 'Finish the requested task.';
        const result = await runCodex(prompt, false, 'resume-id', 'test-model', 'high', undefined, dir, false);
        assert.equal(result.text, 'resumed', JSON.stringify(result));
        assert.deepEqual(JSON.parse(fs.readFileSync(logPath, 'utf8')), [
            'exec', 'resume', 'resume-id', '--json', '-c', 'model_reasoning_effort=high',
            '-c', 'sandbox_mode="workspace-write"', `${CODEX_HEADLESS}\n\n${prompt}`, '-m', 'test-model',
        ]);
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        if (previousLog === undefined) delete process.env.CODEX_RESUME_ARGV_LOG;
        else process.env.CODEX_RESUME_ARGV_LOG = previousLog;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('backend session contract: literal flags and policy defaults', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-parity-'));
    try {
        for (const binary of ['claude', 'codex']) {
            fs.writeFileSync(path.join(dir, binary), `#!${process.execPath}
const fs = require('fs');
fs.appendFileSync(process.env.PARITY_LOG, JSON.stringify({ binary: '${binary}', argv: process.argv.slice(2), cwd: process.cwd() })+'\\n');
console.log(JSON.stringify({type:'result',result:'plain text',session_id:'new-session'}));
console.log(JSON.stringify({type:'thread.started',thread_id:'new-session'}));
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'plain text'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
        }
        const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH ?? ''}`, PARITY_LOG: path.join(dir, 'log') };
        for (const key of Object.keys(env)) if (/^(CANON_PROVIDER|CLAUDE_MODEL|CLAUDE_BUDGET|CODEX_MODEL|MAX_REVIEW_LOOPS)/.test(key)) delete env[key as keyof typeof env];
        const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MIXED_ROLE_CONFIG } from './src/lib/pipeline-policy.ts';
import { agentBackendFor } from './src/orchestrator/agents/backend.ts';
import { getClaudeConfig, getCodexConfig } from './src/orchestrator/policy.ts';
import { CLAUDE_HEADLESS, CODEX_HEADLESS, toResumePrompt } from './src/orchestrator/prompts/helpers.ts';
import { REPO_ROOT } from './src/orchestrator/env.ts';
const tasks = [{ status: { task_size: 'L', delicate: false } }];
for (const [name, role, phase, resumeId, wrapForResume] of ${JSON.stringify(parityRows)}) {
    const claude = ['author','reviewer','qa'].includes(role);
    const cfg = claude ? getClaudeConfig(phase, tasks) : getCodexConfig(phase, tasks);
    const prompt = 'Complete ' + name + '\\nfrom disk.';
    const cwd = ${JSON.stringify(dir)};
    const result = await agentBackendFor(role, MIXED_ROLE_CONFIG).run({ role, phase, tasks, prompt, interactive: false, resumeId, cwd, wrapForResume });
    assert.equal(result.text, 'plain text', name);
    assert.equal(result.backend, claude ? 'claude' : 'codex', name);
    const actual = JSON.parse(fs.readFileSync(process.env.PARITY_LOG, 'utf8').trim().split('\\n').at(-1));
    const rendered = resumeId && (claude || wrapForResume) ? toResumePrompt(prompt) : prompt;
    const effective = (claude ? CLAUDE_HEADLESS : CODEX_HEADLESS) + '\\n\\n' + rendered;
    const expected = claude
      ? ['-p', effective, '--model', cfg.model, '--effort', cfg.effort, '--add-dir', REPO_ROOT, '--max-budget-usd', cfg.budget, '--dangerously-skip-permissions', '--output-format', 'stream-json', '--verbose', '--add-dir', cwd, ...(resumeId ? ['--resume',resumeId] : [])]
      : resumeId ? ['exec','resume',resumeId,'--json','-c','model_reasoning_effort='+cfg.effort,'-c','sandbox_mode="workspace-write"',effective,'-m',cfg.model]
      : ['exec','--json','-c','model_reasoning_effort='+cfg.effort,'--sandbox','workspace-write',effective,'-m',cfg.model,'-C',cwd];
    assert.deepEqual(actual, { binary: claude ? 'claude' : 'codex', argv: expected, cwd: fs.realpathSync(cwd) }, name);
    assert.equal(cfg.model, claude ? phase === 'qa' ? 'claude-haiku-5-5' : 'opus' : 'gpt-6-luna', name);
    if (claude) assert.equal(cfg.budget, phase === 'code_review' ? '20.00' : '10.00', name);
    assert.equal(cfg.effort, claude ? 'medium' : phase === 'implement' ? 'xhigh' : 'high', name);
}
`], { cwd: process.cwd(), env, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('session fallback matrix, bundle writes, pair clears and agent records', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-state-'));
    try {
        const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getStoredSessionId, storeSessionId, clearSessionPair, recordPhaseAgent, readStatus } from './src/orchestrator/state.ts';
const root = process.env.CANON_TASKS_DIR_OVERRIDE;
const pairs = { author: 'claude_spec', spec_reviewer: 'codex_spec_review', implementer: 'codex', reviewer: 'claude_review' };
function seed(id, sessions) {
    fs.mkdirSync(path.join(root,id), {recursive:true});
    fs.writeFileSync(path.join(root,id,'status.json'),JSON.stringify({title:id, worktree:false, phases:{spec:{status:'done',agent:''}},sessions}));
}
for (const [role, legacy] of Object.entries(pairs)) {
    for (const mode of ['legacy', 'role', 'both']) {
        const sessions = { ...(mode !== 'role' ? {[legacy]:'old'} : {}), ...(mode !== 'legacy' ? {[role]:'new'} : {}) };
        for (const id of ['a','b']) seed(id,sessions);
        assert.equal(getStoredSessionId(['a','b'],role), mode === 'legacy' ? 'old' : 'new');
        storeSessionId(['a','b'],role,'next','claude');
        for (const id of ['a','b']) {
            const after = readStatus(id).sessions;
            assert.equal(after[role], 'next');
            assert.equal(after[legacy], sessions[legacy]);
        }
    }
    const sessions = Object.fromEntries(Object.entries(pairs).flatMap(([r,l])=>[[r,r],[l,l]]));
    const status = { sessions: {...sessions} };
    clearSessionPair(status,role);
    delete sessions[role]; delete sessions[legacy];
    assert.deepEqual(status.sessions,sessions);
}
recordPhaseAgent(['a','b'],'spec','claude');
for (const id of ['a','b']) assert.equal(readStatus(id).phases.spec.agent,'claude');
recordPhaseAgent(['a'],'qa','claude');
assert.equal(readStatus('a').phases.qa,undefined);
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CANON_TASKS_DIR_OVERRIDE: dir } });
        assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

void test('init probes both required agent binaries', async () => {
    const { checkDeps } = await import('../src/cli/deps.js');
    const probes: string[] = [];
    checkDeps(cmd => { probes.push(cmd); return true; }, 'mixed');
    assert.deepEqual(probes, ['git', 'claude', 'codex', 'gh']);
});

void test('author config preserves distinct spec and plan model pins', () => {
    const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import { MIXED_ROLE_CONFIG } from './src/lib/pipeline-policy.ts';
import { agentBackendFor } from './src/orchestrator/agents/backend.ts';
const tasks = [{status:{task_size:'L'}}];
const author = agentBackendFor('author', MIXED_ROLE_CONFIG);
assert.equal(author.resolveConfig('spec',tasks).model,'spec-pin');
assert.equal(author.resolveConfig('plan',tasks).model,'plan-pin');
await assert.rejects(author.coldReview({role:'author',phase:'spec',tasks,baseBranch:'main',cwd:process.cwd()}),/only supported for code_review/);
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CLAUDE_MODEL_SPEC: 'spec-pin', CLAUDE_MODEL_PLAN: 'plan-pin' } });
    assert.equal(result.status, 0, result.stdout + result.stderr);
});

for (const missing of ['claude', 'codex', 'agy']) {
    void test(`init refuses when required ${missing} binary is unavailable`, () => {
        const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
import { checkDeps } from './src/cli/deps.ts';
checkDeps(cmd => cmd !== '${missing}');
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CANON_PROVIDER: missing === 'agy' ? 'gemini' : undefined, CLAUDE_MODEL_SPEC_REVIEW: undefined, CLAUDE_MODEL_IMPLEMENT: undefined } });
        assert.equal(result.status, 1);
        assert.match(result.stderr, new RegExp(`✗ ${missing}`));
    });
}

void test('backend tags guard each session at use and clear complete slot pairs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'provider-session-tags-'));
    try {
        const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { usableSessionId, storeSessionId, clearSessionPair, readStatus, clearMismatchedSessions } from './src/orchestrator/state.ts';
import { roleConfigFor, MIXED_ROLE_CONFIG } from './src/lib/pipeline-policy.ts';
const root = process.env.CANON_TASKS_DIR_OVERRIDE;
const pairs = { author:'claude_spec',spec_reviewer:'codex_spec_review',implementer:'codex',reviewer:'claude_review' };
for (const [slot,legacy] of Object.entries(pairs)) {
    for (const provider of ['mixed','claude','gemini']) for (const form of ['role','legacy','both']) for (const tag of [undefined,'claude','codex','agy','invalid']) {
        const assignment = roleConfigFor(provider);
        const status = {id:'task',worktree:false,phases:{},sessions:{unrelated:'keep',...(form !== 'legacy' ? {[slot]:'session'} : {}),...(form !== 'role' ? {[legacy]:'session'} : {})},session_backends:tag ? {[slot]:tag} : {}};
        fs.mkdirSync(path.join(root,'task'),{recursive:true});
        fs.writeFileSync(path.join(root,'task','status.json'),JSON.stringify(status));
        const expected = (tag ?? MIXED_ROLE_CONFIG[slot]) === assignment[slot];
        const warnings = []; const old = console.error; console.error = (...args)=>warnings.push(args.join(' '));
        let actual;
        try { actual = usableSessionId(['task'],slot,assignment); } finally { console.error = old; }
        assert.equal(actual, expected ? 'session' : null, JSON.stringify({slot,provider,form,tag}));
        if (!expected) {
            const after = readStatus('task');
            assert.equal(after.sessions[slot],undefined); assert.equal(after.sessions[legacy],undefined); assert.equal(after.session_backends[slot],undefined);
            assert.match(warnings.join(' '),new RegExp(slot+'.*stored backend '+(tag ?? MIXED_ROLE_CONFIG[slot])+'.*current backend '+assignment[slot]));
        } else assert.equal(warnings.length,0);
        storeSessionId(['task'],slot,'new',assignment[slot]);
        const after = readStatus('task');
        assert.equal(after.session_backends[slot],assignment[slot]);
        clearSessionPair(after,slot); assert.equal(after.session_backends[slot],undefined);
    }
}
const switchable = {sessions:{author:'author',implementer:'impl',codex:'legacy',spec_reviewer:'spec'},session_backends:{author:'claude',implementer:'codex',spec_reviewer:'codex'}};
assert.deepEqual(clearMismatchedSessions(switchable,roleConfigFor('claude')),['spec_reviewer','implementer']);
assert.deepEqual(switchable.sessions,{author:'author'});
assert.deepEqual(clearMismatchedSessions(switchable,roleConfigFor('mixed')),[]);
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CANON_TASKS_DIR_OVERRIDE: dir } });
        assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

void test('init checks the provider setting lazily and Claude needs no Codex', async () => {
    const { checkDeps } = await import('../src/cli/deps.js');
    const previous = process.env.CANON_PROVIDER;
    try {
        process.env.CANON_PROVIDER = 'claude';
        const probes: string[] = [];
        checkDeps(cmd => { probes.push(cmd); return cmd !== 'codex'; });
        assert.deepEqual(probes, ['git', 'claude', 'gh']);
    } finally { if (previous === undefined) delete process.env.CANON_PROVIDER; else process.env.CANON_PROVIDER = previous; }
});

for (const interactive of [false, true]) {
    void test(`Claude backend honors purpose-built resume prompts (interactive=${interactive})`, () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-resume-policy-'));
        try {
            const log = path.join(dir, 'argv.jsonl');
            fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2))+'\\n');
console.log(JSON.stringify({type:'result',session_id:'resumed-session',result:'done'}));
`, { mode: 0o755 });
            const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { agentBackendFor } from './src/orchestrator/agents/backend.ts';
import { roleConfigFor } from './src/lib/pipeline-policy.ts';
import { CLAUDE_IMPLEMENTER_STARTUP } from './src/orchestrator/prompts/helpers.ts';
const prompt = 'Purpose-built resume\\n\\n'+CLAUDE_IMPLEMENTER_STARTUP+'\\n\\nDo the requested fix.';
await agentBackendFor('implementer',roleConfigFor('claude')).run({role:'implementer',phase:'implement',tasks:[{status:{provider:'claude',task_size:'S'}}],prompt,interactive:${interactive},resumeId:'stored-session',cwd:${JSON.stringify(dir)},wrapForResume:false});
const args = JSON.parse(fs.readFileSync(${JSON.stringify(log)},'utf8').trim());
const sent = args.includes('-p') ? args[args.indexOf('-p')+1] : args.at(-1);
assert.doesNotMatch(sent,/\\[Resumed session|Skip startup boilerplate/);
assert.ok(sent.includes(CLAUDE_IMPLEMENTER_STARTUP));
assert.equal(args[args.indexOf('--resume')+1],'stored-session');
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH ?? ''}` } });
            assert.equal(result.status, 0, result.stdout + result.stderr);
        } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    });
}

for (const scenario of ['foreign-event', 'fallback-no-id', 'fallback-new-id', 'result-id'] as const) {
    void test(`Claude failure session capture is attempt-local (${scenario})`, () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-session-capture-'));
        try {
            const counter = path.join(dir, 'attempts');
            fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
const fs=require('fs');const file=${JSON.stringify(counter)};const n=fs.existsSync(file)?Number(fs.readFileSync(file,'utf8'))+1:1;fs.writeFileSync(file,String(n));
const scenario=${JSON.stringify(scenario)};
if(scenario.startsWith('fallback-')&&n===1){
 console.log(JSON.stringify({type:'system',subtype:'init',session_id:'old-attempt'}));
 console.error('No conversation found with session ID');process.exit(1);
}
if(scenario==='foreign-event'){
 console.log(JSON.stringify({type:'system',subtype:'init',session_id:'active-session'}));
 console.log(JSON.stringify({type:'assistant',session_id:'foreign-session',message:{content:[]}}));
}
if(scenario==='fallback-new-id')console.log(JSON.stringify({type:'system',subtype:'init',session_id:'fresh-session'}));
if(scenario==='result-id'){
 console.log(JSON.stringify({type:'result',session_id:'result-session',result:'partial'}));
 console.log(JSON.stringify({type:'system',subtype:'task_notification',session_id:'foreign-session'}));
}
process.exit(1);
`, { mode: 0o755 });
            const expected = scenario === 'foreign-event' ? 'active-session' : scenario === 'fallback-new-id' ? 'fresh-session' : scenario === 'result-id' ? 'result-session' : null;
            const result = spawnSync(process.execPath, ['--import', './tests/md-loader-register.mjs', '--import', 'tsx', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import {runClaude} from './src/orchestrator/agents/claude.ts';
import {AgentSessionError} from './src/orchestrator/agents/errors.ts';
await assert.rejects(()=>runClaude('Complete the phase',false,${scenario.startsWith('fallback-') ? "'missing-session'" : 'null'},'sonnet','medium','5.00',undefined,${JSON.stringify(dir)}),error=>{
 assert.ok(error instanceof AgentSessionError);assert.equal(error.sessionId,${JSON.stringify(expected)});return true;
});
`], { cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH ?? ''}` } });
            assert.equal(result.status, 0, result.stdout + result.stderr);
        } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    });
}

void test('Gemini dispatches each role to the expected backend and display name', async () => {
    const { agentBackendFor } = await import('../src/orchestrator/agents/backend.js');
    const { roleConfigFor } = await import('../src/lib/pipeline-policy.js');
    const assignment = roleConfigFor('gemini');
    for (const role of ['author', 'reviewer', 'qa'] as const) {
        assert.equal(agentBackendFor(role, assignment).id, 'claude');
        assert.equal(agentBackendFor(role, assignment).displayName, 'Claude');
    }
    for (const role of ['spec_reviewer', 'implementer'] as const) {
        assert.equal(agentBackendFor(role, assignment).id, 'agy');
        assert.equal(agentBackendFor(role, assignment).displayName, 'Gemini');
    }
    const { checkDeps } = await import('../src/cli/deps.js');
    const probes: string[] = [];
    checkDeps(cmd => { probes.push(cmd); return cmd !== 'codex'; }, 'gemini');
    assert.deepEqual(probes, ['git', 'claude', 'agy', 'gh']);
});

const healthContext = { taskId: 'test-health', phase: 'implement' };
type HealthBinary = 'codex' | 'claude' | 'agy';

async function withHealthStream(
    binary: HealthBinary,
    body: string,
    check: (cwd: string, rows: () => string[][]) => Promise<void>,
): Promise<void> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-health-'));
    const metricsFile = path.join(dir, 'metrics.md');
    const originalPath = process.env.PATH;
    const originalOverride = process.env.CANON_METRICS_FILE_OVERRIDE;
    try {
        fs.writeFileSync(path.join(dir, binary), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
        process.env.PATH = dir + path.delimiter + (originalPath ?? '');
        process.env.CANON_METRICS_FILE_OVERRIDE = metricsFile;
        const rows = () => fs.readFileSync(metricsFile, 'utf8').split('\n')
            .filter(line => line.startsWith('| 20'))
            .map(line => line.split(/(?<!\\)\|/).slice(1, -1).map(cell => cell.trim()));
        await check(dir, rows);
    } finally {
        if (originalPath === undefined) delete process.env.PATH;
        else process.env.PATH = originalPath;
        if (originalOverride === undefined) delete process.env.CANON_METRICS_FILE_OVERRIDE;
        else process.env.CANON_METRICS_FILE_OVERRIDE = originalOverride;
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function streamEvents(...events: object[]): string {
    return events.map(event => `console.log(${JSON.stringify(JSON.stringify(event))});`).join('\n');
}

function codexCommand(command: string, id: string, started = false): object {
    return {
        type: started ? 'item.started' : 'item.completed',
        item: { type: 'command_execution', id, command, aggregated_output: '', exit_code: started ? null : 0,
            status: started ? 'in_progress' : 'completed' },
    };
}

void test('Codex Health counts each shell command once, distinguishes no output and sums completed turns', async () => {
    const events = streamEvents(
        codexCommand("/bin/zsh -lc 'echo hi'", 'item_0', true),
        codexCommand("/bin/zsh -lc 'echo hi'", 'item_0'),
        codexCommand('/bin/zsh -lc true', 'item_1'),
        codexCommand("/bin/zsh -lc ''", 'item_2'),
        codexCommand('/bin/bash -lc ""', 'item_3'),
        codexCommand('', 'item_4'),
        codexCommand("/bin/bash -l -c ''", 'item_5'),
        codexCommand("bash --login -c ''", 'item_6'),
        codexCommand("bash --login -c -c ''", 'item_7'),
        codexCommand("/bin/bash -o pipefail -lc ''", 'item_8'),
        codexCommand("/bin/zsh -lc '' --", 'item_9'),
        codexCommand("bash -c '' argv0", 'item_10'),
        codexCommand("bash --rcfile 'a file' -c ''", 'item_11'),
        codexCommand("bash -c '' && echo hello", 'item_12'),
        codexCommand(`bash -c 'echo "anything"' argv0`, 'item_13'),
        { type: 'item.completed', item: { type: 'file_change', id: 'item_14' } },
        { type: 'turn.completed', usage: { input_tokens: 36708, output_tokens: 74, reasoning_output_tokens: 5 } },
        { type: 'turn.completed', usage: { input_tokens: 200, output_tokens: 25, reasoning_output_tokens: 7 } },
    );
    await withHealthStream('codex', events, async (dir, rows) => {
        const result = await runCodex('fixture', false, null, 'test-model', 'high', healthContext, dir);
        assert.deepEqual(result.health, { commands: 14, empty: 9, reasoning: 12 });
        assert.equal(rows()[0][10], 'commands=14; empty=9; reasoning=12');
    });
});

function bashBlock(id: string, command: string): object {
    return { type: 'tool_use', id, name: 'Bash', input: { command, description: 'Fixture shell command' } };
}

function claudeAssistant(id: string, content: object[], parentToolId: string | null = null): object {
    return { type: 'assistant', message: { id, content }, parent_tool_use_id: parentToolId };
}

function claudeResult(thinkingTokens: number, parentToolId: string | null = null): object {
    return {
        type: 'result', result: 'done', session_id: 'fresh-session', parent_tool_use_id: parentToolId,
        usage: { input_tokens: 6, output_tokens: 302, output_tokens_details: { thinking_tokens: thinkingTokens } },
    };
}

void test('Claude Health counts both Bash calls in one message, deduplicates tool IDs and ignores sub-agents', async () => {
    const events = streamEvents(
        claudeAssistant('msg_A', [bashBlock('toolu_1', 'echo hi'), bashBlock('toolu_2', ' "" ')]),
        claudeAssistant('msg_A', [bashBlock('toolu_1', 'echo hi')]),
        claudeAssistant('child', [bashBlock('toolu_child_bash', 'pwd')], 'toolu_child'),
        claudeResult(154),
        claudeResult(999, 'toolu_child'),
    );
    await withHealthStream('claude', events, async (dir, rows) => {
        const result = await runClaude('fixture', false, null, 'test-model', 'high', '1', healthContext, dir);
        assert.deepEqual(result.health, { commands: 2, empty: 1, reasoning: 154 });
        assert.equal(rows()[0][10], 'commands=2; empty=1; reasoning=154');
    });
});

void test('Claude Health reports only the fresh session after a missing-resume fallback', async () => {
    const first = streamEvents(claudeAssistant('stale', [bashBlock('only-stale', '')]), claudeResult(999));
    const second = streamEvents(claudeAssistant('fresh', [bashBlock('only-fresh', 'echo hi')]), claudeResult(12));
    const events = `
        if (process.argv.includes('--resume')) {
            ${first}
            console.error('No conversation found with session ID missing');
            process.exit(1);
        }
        ${second}
    `;
    await withHealthStream('claude', events, async (dir, rows) => {
        const result = await runClaude('fixture', false, 'missing', 'test-model', 'high', '1', healthContext, dir);
        assert.equal(result.sessionId, 'fresh-session');
        assert.equal(rows().length, 1);
        assert.deepEqual(result.health, { commands: 1, empty: 0, reasoning: 12 });
        assert.equal(rows()[0][10], 'commands=1; empty=0; reasoning=12');
    });
});

function agyCommand(index: number, command: string, state: 'ACTIVE' | 'DONE'): object {
    return {
        event: 'step_update',
        step_update: {
            conversation_id: 'c', step_index: index, state, step_type: 'tool', tool_name: 'run_command',
            tool_info: { name: 'run_command', parameters: { CommandLine: command } },
        },
    };
}

function agyReasoning(index: number, thinkingTokens: number): object {
    return {
        event: 'step_update',
        step_update: {
            conversation_id: 'c', step_index: index, state: 'DONE', step_type: 'agent_response',
            usage: { input_tokens: 468, output_tokens: 111, thinking_tokens: thinkingTokens },
        },
    };
}

void test('agy Health deduplicates ACTIVE and DONE, counts unfinished commands and prefers the session total', async () => {
    const events = streamEvents(
        agyCommand(2, 'echo hi', 'ACTIVE'),
        agyCommand(2, 'echo hi', 'DONE'),
        agyCommand(3, '   ', 'ACTIVE'),
        agyReasoning(4, 5),
        agyReasoning(5, 7),
        { event: 'result', result: { conversation_id: 'c', status: 'SUCCESS', response: 'Done.',
            usage: { input_tokens: 21165, output_tokens: 264, thinking_tokens: 12, total_tokens: 21429 } } },
    );
    await withHealthStream('agy', events, async (dir, rows) => {
        const result = await runAgy('fixture', false, null, 'test-model', 'high', healthContext, dir);
        assert.deepEqual(result.health, { commands: 2, empty: 1, reasoning: 12 });
        assert.equal(rows()[0][10], 'commands=2; empty=1; reasoning=12');
        const cold = await runColdAgyReview({ baseSha: 'a', headSha: 'b', files: ['file'] }, 'test-model', 'high', dir,
            { ...healthContext, phase: 'code_review' });
        assert.ok(cold.success);
        assert.equal(rows()[1][10], '-');
    });
});

void test('failed Codex session records commands so far and unknown reasoning', async () => {
    await withHealthStream('codex', streamEvents(codexCommand('echo hi', 'cmd', true)) + '\nprocess.exit(1);', async (dir, rows) => {
        const result = await runCodex('fixture', false, null, 'test-model', 'high', healthContext, dir);
        assert.equal(result.exitCode, 1);
        assert.deepEqual(rows()[0].slice(8), ['failed', 'high', 'commands=1; empty=0; reasoning=-']);
    });
});

void test('failed Claude session with no main result records unknown reasoning', async () => {
    const events = streamEvents(claudeAssistant('m', [bashBlock('c', 'echo hi')]), claudeResult(999, 'child'));
    await withHealthStream('claude', events + '\nprocess.exit(1);', async (dir, rows) => {
        await assert.rejects(runClaude('fixture', false, null, 'test-model', 'high', '1', healthContext, dir), /claude session exited 1/);
        assert.deepEqual(rows()[0].slice(8), ['failed', 'high', 'commands=1; empty=0; reasoning=-']);
    });
});

for (const reasoning of [null, 4]) {
    void test(`failed agy session records ${reasoning === null ? 'unknown' : 'partial'} reasoning`, async () => {
        const events = streamEvents(agyCommand(2, '', 'ACTIVE'), ...(reasoning === null ? [] : [agyReasoning(3, reasoning)]));
        await withHealthStream('agy', events + '\nprocess.exit(1);', async (dir, rows) => {
            const result = await runAgy('fixture', false, null, 'test-model', 'high', healthContext, dir);
            assert.equal(result.exitCode, 1);
            assert.deepEqual(rows()[0].slice(8), ['failed', 'high', `commands=1; empty=1; reasoning=${reasoning ?? '-'}`]);
        });
    });
}

void test('interactive session records a dash in the Health cell', async () => {
    await withHealthStream('codex', '', async (dir, rows) => {
        const result = await runCodex('fixture', true, null, 'test-model', 'high', healthContext, dir);
        assert.equal(result.health, undefined);
        assert.equal(rows()[0].length, 11);
        assert.equal(rows()[0][10], '-');
    });
});

void test('red-first: an end-of-options marker after -c is skipped when finding the script', async () => {
    const events = streamEvents(
        codexCommand("bash -c -- ''", 'item_0'),
        codexCommand('/bin/zsh -lc -- ""', 'item_1'),
        codexCommand("bash -c -- 'npm test'", 'item_2'),
    );
    await withHealthStream('codex', events, async (dir, rows) => {
        const result = await runCodex('fixture', false, null, 'test-model', 'high', healthContext, dir);
        assert.deepEqual(result.health, { commands: 3, empty: 2, reasoning: null });
        assert.equal(rows()[0][10], 'commands=3; empty=2; reasoning=-');
    });
});

void test('only a resume-required Claude request stops after the missing session', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-resume-required-'));
    const priorPath = process.env.PATH;
    try {
        const log = path.join(dir, 'argv.jsonl');
        fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
const args = process.argv.slice(2);
require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(args)+'\\n');
if (args.includes('--resume')) {
    console.error('No conversation found with session ID');
    process.exit(1);
}
console.log(JSON.stringify({type:'result',session_id:'fresh-session',result:'finished'}));
`, { mode: 0o755 });
        process.env.PATH = `${dir}${path.delimiter}${priorPath ?? ''}`;
        const { claudeBackend } = await import('../src/orchestrator/agents/claude.ts');
        const request = { tasks: [], prompt: 'Finish bookkeeping', interactive: false, resumeId: 'stale', cwd: dir };
        const retry = await claudeBackend.run({ ...request, role: 'reviewer', phase: 'code_review', freshOnResumeMiss: false });
        const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
        assert.equal(calls().length, 1, 'resume-required bookkeeping must not start a fresh Claude session');
        assert.ok(calls()[0].includes('--resume'));
        assert.equal(retry.resumeMissed, true);
        assert.equal(retry.sessionId, null);

        const other = await claudeBackend.run({ ...request, role: 'author', phase: 'plan' });
        assert.deepEqual(calls().map(args => args.includes('--resume')), [true, true, false]);
        assert.equal(other.sessionId, 'fresh-session');
    } finally {
        if (priorPath === undefined) delete process.env.PATH;
        else process.env.PATH = priorPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('Claude cold review requires a code_review prompt and reports each lens metric', async () => {
    const { claudeBackend } = await import('../src/orchestrator/agents/claude.js');
    const request = {
        role: 'cold_reviewer', phase: 'code_review', tasks: [], baseBranch: 'main',
        metricsContext: { taskId: 'test-lens', phase: 'code_review' },
    } as const;
    await assert.rejects(claudeBackend.coldReview({ ...request, cwd: process.cwd() }), /needs a rendered prompt/);
    await assert.rejects(claudeBackend.coldReview({ ...request, cwd: process.cwd(), prompt: ' \t ' }), /needs a rendered prompt/);
    const findings = 'COLD_FINDINGS: (none)\nCOLD_OVERALL_SIGNAL: approve';
    const events = streamEvents(claudeAssistant('lens', [bashBlock('read', 'git diff')]), {
        ...claudeResult(14), result: findings,
    });
    await withHealthStream('claude', `
        require('node:fs').writeFileSync('argv.json', JSON.stringify(process.argv.slice(2)));
        ${events}
    `, async (cwd, rows) => {
        const config = claudeBackend.resolveConfig('code_review', request.tasks);
        for (const metricAgent of [undefined, 'claude:code-review-anchored'] as const) {
            const result = await claudeBackend.coldReview({ ...request, cwd, prompt: 'Review this diff.', metricAgent });
            assert.equal(result.success, true);
            assert.equal(result.findings, findings);
            const argv = JSON.parse(fs.readFileSync(path.join(cwd, 'argv.json'), 'utf8')) as string[];
            assert.equal(argv[0], '-p');
            assert.match(argv[1], /^Read-only review lens:[\s\S]*Review this diff\.$/);
            assert.doesNotMatch(argv[1], /Unattended session/);
            assert.ok(!argv.includes('--resume'));
            assert.equal(argv[argv.indexOf('--model') + 1], config.model);
            assert.equal(argv[argv.indexOf('--effort') + 1], config.effort);
            assert.equal(argv[argv.indexOf('--max-budget-usd') + 1], config.budget);
            const row = rows().at(-1);
            assert.equal(row?.[3], metricAgent ?? 'claude:code-review-cold');
            assert.equal(row?.[9], config.effort);
            assert.equal(row?.[10], 'commands=1; empty=0; reasoning=14');
        }
        assert.equal(rows().length, 2);
    });
});

for (const binary of ['codex', 'agy'] as const) {
    void test(`${binary} lens mode uses read-only framing on fresh and resumed argv`, async () => {
        const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
        const events = binary === 'codex'
            ? streamEvents({ type: 'item.completed', item: { type: 'agent_message', text: 'review' } }, { type: 'turn.completed' })
            : streamEvents({ event: 'result', result: { status: 'SUCCESS', response: 'review' } });
        await withHealthStream(binary, `
            require('node:fs').writeFileSync('argv.json', JSON.stringify(process.argv.slice(2)));
            ${events}
        `, async cwd => {
            for (const resumeId of [null, 'prior-lens']) {
                const result = await agentBackendById(binary).run({
                    role: 'implementer', phase: 'implement', tasks: [], prompt: 'Review this diff.',
                    interactive: false, resumeId, cwd, headlessMode: 'lens',
                });
                assert.equal(result.text, 'review');
                const argv = JSON.parse(fs.readFileSync(path.join(cwd, 'argv.json'), 'utf8')) as string[];
                const actual = argv.find(arg => arg.startsWith('Read-only review lens:'));
                assert.ok(actual);
                assert.doesNotMatch(actual, /Headless session:|Always end by writing the phase artifact/);
                assert.match(actual, /Do not create, modify, or delete files.*Do not spawn sub-agents.*Do not run `canon task phase`/);
                assert.equal(actual.includes('[Resumed session'), resumeId !== null);
                if (resumeId) assert.ok(argv.includes(resumeId));
            }
        });
    });
}

void test('Codex and agy resolve all six active phase configs', async () => {
    const { agentBackendById } = await import('../src/orchestrator/agents/backend.js');
    const { getCodexConfig, getAgyConfig } = await import('../src/orchestrator/policy.js');
    for (const [id, config] of [['codex', getCodexConfig], ['agy', getAgyConfig]] as const) {
        const backend = agentBackendById(id);
        for (const phase of ['spec', 'spec_review', 'plan', 'implement', 'code_review', 'qa'] as const) {
            assert.deepEqual(backend.resolveConfig(phase, []), config(phase, []));
        }
        assert.throws(() => backend.resolveConfig('human_review', []), /no config for phase human_review/);
    }
});

void test('headless Claude and Codex lens argv restrict edits on fresh and resumed calls', async () => {
    const { runNodeInline, withTempDir } = await import('./run-task-safety-helpers.js');
    withTempDir('backend-lens-argv-', root => {
        const argvFile = path.join(root, 'lens-argv.jsonl');
        for (const id of ['claude', 'codex']) {
            fs.writeFileSync(path.join(root, id), [
                `#!${process.execPath}`,
                `require('fs').appendFileSync(${JSON.stringify(argvFile)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
                'console.log(JSON.stringify({type:"result", result:"OK", session_id:"claude-id"}));',
                'console.log(JSON.stringify({type:"item.completed", item:{type:"agent_message",text:"OK"}}));',
                'console.log(JSON.stringify({type:"turn.completed"}));',
            ].join('\n'), { mode: 0o755 });
        }
        const result = runNodeInline(`
            import { agentBackendById } from './src/orchestrator/agents/backend.ts';
            for (const id of ['claude', 'codex']) {
                const agent = agentBackendById(id);
                for (const resumeId of [null, 'resume-id']) {
                    await agent.run({role:'reviewer', phase:'code_review', tasks:[], prompt:'Review', interactive:false, resumeId, headlessMode:'lens'});
                    await agent.run({role:'reviewer', phase:'code_review', tasks:[], prompt:'Review', interactive:false, resumeId});
                }
            }
            await agentBackendById('codex').coldReview({role:'cold_reviewer',phase:'code_review',tasks:[],baseBranch:'main',cwd:process.cwd()});
        `, { ...process.env, PATH: root + path.delimiter + process.env.PATH });
        assert.equal(result.status, 0, result.stdout + result.stderr);
        const calls = fs.readFileSync(argvFile, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
        assert.equal(calls.length, 9);
        for (const [lens, regular] of [[calls[0], calls[1]], [calls[2], calls[3]]]) {
            const flag = lens.indexOf('--disallowedTools');
            assert.ok(flag >= 0);
            assert.equal(lens[flag + 1], 'Edit,Write,NotebookEdit');
            assert.ok(!regular.includes('--disallowedTools'));
        }
        assert.deepEqual(calls[2].slice(-2), ['--resume', 'resume-id']);
        assert.equal(calls[4][calls[4].indexOf('--sandbox') + 1], 'read-only');
        assert.equal(calls[5][calls[5].indexOf('--sandbox') + 1], 'workspace-write');
        assert.deepEqual(calls[6].slice(0, 3), ['exec', 'resume', 'resume-id']);
        assert.ok(calls[6].includes('sandbox_mode="read-only"'));
        assert.ok(calls[7].includes('sandbox_mode="workspace-write"'));
        assert.deepEqual(calls[8].slice(0, 2), ['exec', 'review']);
        assert.ok(calls[8].includes('sandbox_mode="read-only"'));
        assert.ok(!calls[8].some(arg => arg.includes('workspace-write')));
    });
});

void test('agy returns a bounded stderr diagnostic or result-specific fallback on failures', async () => {
    const { runAgy, runColdAgyReview } = await import('../src/orchestrator/agents/agy.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-diagnostic-'));
    try {
        const binary = path.join(dir, 'agy');
        for (const [body, expected] of [
            ['console.error(" ".repeat(4) + "x".repeat(600) + "  sign in first "); process.exitCode = 7;', /^(?=.{500}$)…x+ sign in first$/],
            ['process.exitCode = 7;', /^agy exited with status 7$/],
            ['', /^agy exited 0 without a SUCCESS result \(no result event\)$/],
            ['console.log(JSON.stringify({event:"result",result:{status:"SUCCESS",response:"reviewed"}}));', undefined],
        ] as const) {
            fs.writeFileSync(binary, `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
            const result = await runAgy('prompt', false, null, 'gemini-helium-medium', 'medium', undefined, dir, true, { agyBinary: binary });
            const cold = await runColdAgyReview({ baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40), files: [] },
                'gemini-helium-medium', 'medium', dir, undefined, { agyBinary: binary });
            if (expected) {
                assert.match(result.failureMessage ?? '', expected);
                assert.match(cold.failureMessage ?? '', expected);
                assert.notEqual(result.exitCode, 0);
                assert.equal(cold.success, false);
            } else {
                assert.equal(result.failureMessage, undefined);
                assert.equal(cold.failureMessage, undefined);
                assert.equal(result.exitCode, 0);
                assert.equal(cold.success, true);
            }
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
