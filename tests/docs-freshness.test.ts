import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseRolesSection, parseCodexSection, loadCodexSection, parseCodeReviewSection, loadCodeReviewSection, DEFAULT_PROTECTED_DOCS, loadDocsFreshnessConfig, matchesDocsGlob, parseDocsFreshnessConfig, resolveDocsFreshness, type DocsFreshnessConfig } from '../src/orchestrator/docs-freshness.js';

void test('defaults and replacement protected sets', () => {
    const defaults = resolveDocsFreshness(null, []);
    for (const key of ['protected', 'admitted', 'configured', 'promptEditable'] as const) {
        assert.deepEqual(defaults[key], DEFAULT_PROTECTED_DOCS);
        assert.ok(!defaults[key].includes('docs/pipeline-orchestrator.md'));
    }
    assert.deepEqual(defaults.promptFlagged, []);
    assert.deepEqual(resolveDocsFreshness({ protected: [] }, []).configured, []);
    assert.deepEqual(resolveDocsFreshness({ protected: ['custom.md'] }, []).protected, ['custom.md']);
});

void test('code review findings config defaults, validates values, and stays known to docs freshness', () => {
    for (const input of ['{}', '{"code_review":{}}', '{"code_review":{"typo":true}}']) {
        const loaded = parseCodeReviewSection(input);
        assert.equal(loaded.ok, true);
        if (loaded.ok) assert.equal(loaded.section.testFindings, undefined);
    }
    for (const mode of ['block', 'carry']) {
        const loaded = parseCodeReviewSection(JSON.stringify({ code_review: { test_findings: mode } }));
        assert.equal(loaded.ok, true);
        if (loaded.ok) assert.equal(loaded.section.testFindings, mode);
    }
    for (const section of [null, [], 'x']) {
        const loaded = parseCodeReviewSection(JSON.stringify({ code_review: section }));
        assert.equal(loaded.ok, false);
        if (!loaded.ok) assert.match(loaded.message, /code_review.*block.*carry.*received/);
    }
    for (const mode of [null, true, '', 'Carry', 7]) {
        const loaded = parseCodeReviewSection(JSON.stringify({ code_review: { test_findings: mode } }));
        assert.equal(loaded.ok, false);
        if (!loaded.ok) {
            assert.match(loaded.message, /code_review\.test_findings/);
            assert.ok(loaded.message.includes(JSON.stringify(mode)));
            assert.match(loaded.message, /"block" or "carry"/);
        }
    }
    const unknown = parseCodeReviewSection('{"code_review":{"typo":true}}');
    assert.equal(unknown.ok && unknown.unknownKeys[0], 'code_review.typo');
    const docs = parseDocsFreshnessConfig('{"code_review":{"test_findings":"invalid"}}');
    assert.equal(docs.ok, true);
    if (docs.ok) assert.deepEqual(docs.unknownKeys, []);
    assert.equal(parseCodeReviewSection('{').ok, false);
});

void test('code review config loader distinguishes missing file and unreadable path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-code-review-config-'));
    try {
        const absent = loadCodeReviewSection(dir);
        assert.equal(absent.ok && absent.source, 'defaults');
        fs.mkdirSync(path.join(dir, '.canon'));
        fs.mkdirSync(path.join(dir, '.canon/config.json'));
        const unreadable = loadCodeReviewSection(dir);
        assert.equal(unreadable.ok, false);
        if (!unreadable.ok) assert.match(unreadable.message, /could not be read/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const mappedConfig: DocsFreshnessConfig = {
    protected: ['protected.md', 'flag-protected.md'],
    paths: { 'api/**': ['mapped.md', 'flag-mapped.md'], '**/*.ts': ['mapped.md'] },
    flagOnly: ['flag-protected.md', 'flag-mapped.md', 'flag-neither.md'],
};
for (const [name, diff, editable, flagged] of [
    ['match', ['api/index.ts'], ['protected.md', 'mapped.md'], ['flag-protected.md', 'flag-mapped.md']],
    ['no match', ['README.md'], ['protected.md'], ['flag-protected.md']],
    ['dot directory', ['api/.internal/x.ts'], ['protected.md', 'mapped.md'], ['flag-protected.md', 'flag-mapped.md']],
    ['boundary', ['apix/x.js'], ['protected.md'], ['flag-protected.md']],
    ['excluded tasks and telemetry', ['tasks/x/spec.md', 'docs/lessons-learned.md'], ['protected.md'], ['flag-protected.md']],
    ['failed diff', null, ['protected.md'], ['flag-protected.md']],
] as const) {
    void test(`resolver: ${name}`, () => {
        const result = resolveDocsFreshness(mappedConfig, diff);
        assert.deepEqual(result.admitted, ['protected.md', 'mapped.md']);
        assert.deepEqual(result.configured, ['protected.md', 'flag-protected.md', 'mapped.md', 'flag-mapped.md', 'flag-neither.md']);
        assert.deepEqual(result.promptEditable, editable);
        assert.deepEqual(result.promptFlagged, flagged);
        assert.deepEqual(result.unevaluatedMappedDocs, diff === null ? ['mapped.md', 'flag-mapped.md'] : []);
    });
}
void test('everything glob matches dot-only diff and excludes pipeline paths before matching', () => {
    const config = { protected: [], paths: { '**': ['all.md'] } };
    for (const file of ['.github/workflows/ci.yml', '.claude/skills/x/SKILL.md', '.env.example']) {
        assert.deepEqual(resolveDocsFreshness(config, [file]).promptEditable, ['all.md']);
    }
    for (const file of ['tasks/t/spec.md', 'docs/lessons-learned.md', 'docs/task-quality-log.md', 'docs/pipeline-invocations.md']) {
        assert.deepEqual(resolveDocsFreshness(config, [file]).promptEditable, []);
    }
});
for (const [glob, file, matches] of [
    ['src/**/*.{ts,tsx}', 'src/index.ts', true],
    ['src/**/*.{ts,tsx}', 'src/.internal/a.tsx', true],
    ['src/**/*.{ts,tsx}', 'src/a.js', false],
    ['docs/*.md', 'docs/sub/x.md', false],
    ['docs/?.md', 'docs/x.md', true],
    ['docs/?.md', 'docs/xx.md', false],
    ['a[1].md', 'a[1].md', true],
] as const) void test(`glob ${glob} against ${file}`, () => assert.equal(matchesDocsGlob(glob, file), matches));

for (const [value, problem] of [
    ['{', /not valid JSON/], ['null', /top level/], ['[]', /top level/],
    ['{"docs_freshness":[]}', /docs_freshness.*must be an object/],
    ['{"docs_freshness":{"protected":"docs/x.md"}}', /protected.*array/],
    ['{"docs_freshness":{"flag_only":[""]}}', /flag_only.*array/],
    ['{"docs_freshness":{"protected":[42]}}', /protected.*array/],
    ['{"docs_freshness":{"paths":[]}}', /paths.*object/],
    ['{"docs_freshness":{"paths":{"api/**":"docs/x.md"}}}', /paths\["api\/\*\*"\].*array/],
    ...['/docs/x.md', 'C:\\docs\\x.md', 'docs/../x.md', 'docs/*.md', 'docs/x?.md', 'docs/[x].md', 'docs/{x,y}.md'].map(doc => [JSON.stringify({ docs_freshness: { protected: [doc] } }), new RegExp(doc.includes('..') || doc.includes(':') || doc.startsWith('/') ? 'repo-relative' : 'glob characters')] as const),
    ...['', '/api/**', './api/**', 'api/../**'].map(glob => [JSON.stringify({ docs_freshness: { paths: { [glob]: [] } } }), /paths key/] as const),
    ...['protected', 'flag_only', 'paths'].map(key => [JSON.stringify({ docs_freshness: { [key]: key === 'paths' ? { '**': ['docs/lessons-learned.md'] } : ['docs/lessons-learned.md'] } }), /docs\/lessons-learned.md.*telemetry/] as const),
    [JSON.stringify({ docs_freshness: { protected: ['tasks/x/spec.md'] } }), /tasks\/x\/spec.md.*task artifact/],
    [JSON.stringify({ docs_freshness: { flag_only: ['./docs/lessons-learned.md'] } }), /telemetry/],
    ...[':doc.md', ':(exclude)doc.md'].map(doc => [JSON.stringify({ docs_freshness: { flag_only: [doc] } }), /must not start with ":"/] as const),
    ...['docs/', '.', './', 'docs\\', 'docs/.', 'docs\\.'].map(doc => [JSON.stringify({ docs_freshness: { paths: { '**': [doc] } } }), /not a directory/] as const),
] as const) {
    void test(`invalid config ${value}`, () => {
        const loaded = parseDocsFreshnessConfig(value);
        assert.equal(loaded.ok, false);
        if (loaded.ok) return;
        assert.match(loaded.message, /\.canon\/config\.json/);
        assert.match(loaded.message, problem);
    });
}
void test('empty config and unknown-only config resolve defaults and return warnings', () => {
    for (const raw of ['{}', '{"docs_freshness":{}}', '{"docsFreshness":{}}']) {
        const loaded = parseDocsFreshnessConfig(raw);
        assert.ok(loaded.ok);
        assert.deepEqual(resolveDocsFreshness(loaded.config, []).protected, DEFAULT_PROTECTED_DOCS);
    }
    const unknown = parseDocsFreshnessConfig('{"docsFreshness":{},"docs_freshness":{"protected_docs":[]}}');
    assert.ok(unknown.ok);
    assert.deepEqual(unknown.unknownKeys, ['docsFreshness', 'docs_freshness.protected_docs']);
});
void test('ship merge method parses independently from docs freshness and defaults to squash', () => {
    for (const method of ['squash', 'rebase', 'merge'] as const) {
        for (const includeDocsFreshness of [false, true]) {
            const raw = JSON.stringify({
                ship: { merge_method: method },
                ...(includeDocsFreshness ? { docs_freshness: {} } : {}),
            });
            const loaded = parseDocsFreshnessConfig(raw);
            assert.ok(loaded.ok, raw);
            assert.equal(loaded.shipMergeMethod, method);
            assert.deepEqual(loaded.unknownKeys, []);
        }
    }
    for (const raw of ['{}', '{"ship":{}}']) {
        const loaded = parseDocsFreshnessConfig(raw);
        assert.ok(loaded.ok);
        assert.equal(loaded.shipMergeMethod, 'squash');
    }
    const noFileRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-freshness-ship-default-'));
    try {
        const loaded = loadDocsFreshnessConfig(noFileRoot);
        assert.ok(loaded.ok);
        assert.equal(loaded.shipMergeMethod, 'squash');
    } finally { fs.rmSync(noFileRoot, { recursive: true, force: true }); }
});
void test('ship merge method rejects invalid values without docs freshness', () => {
    for (const ship of [{ merge_method: 'octopus' }, { merge_method: 'Squash' }, { merge_method: 1 }, { merge_method: null }, 'x', [], null]) {
        const loaded = parseDocsFreshnessConfig(JSON.stringify({ ship }));
        assert.equal(loaded.ok, false, JSON.stringify(ship));
        if (!loaded.ok) {
            assert.match(loaded.message, /ship\.merge_method/);
            assert.match(loaded.message, /"squash", "rebase" or "merge"/);
        }
    }
});
void test('ship unknown keys use the existing unknown-key warning path', () => {
    const valid = parseDocsFreshnessConfig('{"ship":{"merge_method":"rebase"}}');
    assert.ok(valid.ok);
    assert.deepEqual(valid.unknownKeys, []);
    const unknown = parseDocsFreshnessConfig('{"ship":{"typo":1}}');
    assert.ok(unknown.ok);
    assert.deepEqual(unknown.unknownKeys, ['ship.typo']);
});
void test('loader distinguishes absent file, unreadable config, and a later invalid edit', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-freshness-'));
    try {
        assert.deepEqual(loadDocsFreshnessConfig(root), { ok: true, source: 'defaults', config: null, shipMergeMethod: 'squash', unknownKeys: [] });
        fs.mkdirSync(path.join(root, '.canon/config.json'), { recursive: true });
        assert.equal(loadDocsFreshnessConfig(root).ok, false);
        fs.rmdirSync(path.join(root, '.canon/config.json'));
        fs.writeFileSync(path.join(root, '.canon/config.json'), '{}');
        assert.equal(loadDocsFreshnessConfig(root).ok, true);
        fs.writeFileSync(path.join(root, '.canon/config.json'), '{');
        assert.equal(loadDocsFreshnessConfig(root).ok, false);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

void test('equivalent doc path spellings are normalized before set subtraction', () => {
    const loaded = parseDocsFreshnessConfig(JSON.stringify({ docs_freshness: {
        protected: ['./docs/reference.md', 'docs//reference.md'], flag_only: ['docs/reference.md'],
    } }));
    assert.ok(loaded.ok);
    const sets = resolveDocsFreshness(loaded.config, []);
    assert.deepEqual(sets.configured, ['docs/reference.md']);
    assert.deepEqual(sets.admitted, []);
    assert.deepEqual(sets.promptFlagged, ['docs/reference.md']);
});

void test('repeated stars in one segment stay bounded on a nonmatching name', () => {
    const glob = 'docs/' + '*'.repeat(10) + 'x.md';
    const started = Date.now();
    assert.equal(matchesDocsGlob(glob, 'docs/' + 'a'.repeat(26) + '.md'), false);
    assert.ok(Date.now() - started < 1000);
    assert.equal(matchesDocsGlob(glob, 'docs/abcx.md'), true);
    assert.equal(matchesDocsGlob('a**b', 'axyzb'), true);
    assert.equal(matchesDocsGlob('assets/{😀,x}.png', 'assets/😀.png'), true);
    assert.equal(matchesDocsGlob('assets/?.png', 'assets/😀.png'), true);
    assert.equal(matchesDocsGlob('assets/😀*.png', 'assets/😀-1.png'), true);
    const runs = '*a'.repeat(30) + 'b';
    const runsStarted = Date.now();
    assert.equal(matchesDocsGlob(runs, 'a'.repeat(200)), false);
    assert.ok(Date.now() - runsStarted < 1000);
    assert.equal(matchesDocsGlob(runs, 'a'.repeat(40) + 'b'), true);
    const braces = '{a,b}'.repeat(40);
    const bracesStarted = Date.now();
    assert.equal(matchesDocsGlob(braces, 'ab'.repeat(19) + 'c'), false);
    assert.equal(matchesDocsGlob(braces, 'ab'.repeat(20)), true);
    assert.ok(Date.now() - bracesStarted < 1000);
});

void test('consecutive globstars stay bounded on a deep nonmatching path', () => {
    const moduleUrl = new URL('../src/orchestrator/docs-freshness.ts', import.meta.url).href;
    const result = spawnSync(process.execPath, [
        '--import', path.join(process.cwd(), 'node_modules/tsx/dist/loader.mjs'),
        '--input-type=module', '-e',
        `import { matchesDocsGlob } from ${JSON.stringify(moduleUrl)};
        const glob = '**/'.repeat(30) + 'target.md';
        const prefix = 'deep/'.repeat(30);
        console.log(JSON.stringify([
            matchesDocsGlob(glob, prefix + 'other.md'),
            matchesDocsGlob(glob, prefix + 'target.md'),
        ]));`,
    ], { encoding: 'utf8', timeout: 5000 });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '[false,true]');
});

void test('Codex section accepts optional and partial maps independently of shared config', () => {
    for (const codex of [{}, { models: {} }, { implement_effort: {} }, { models: { mini: 'cfg-mini' }, implement_effort: { L: 'max' } }]) {
        const raw = JSON.stringify({ codex, claude: { models: 'ignored' }, ship: 'irrelevant to Codex' });
        const loaded = parseCodexSection(raw);
        assert.ok(loaded.ok);
        assert.deepEqual(loaded.unknownKeys, []);
    }
    const partial = parseCodexSection('{"codex":{"models":{"full":"cfg-full"},"implement_effort":{"XS":"none","M":"high"}}}');
    assert.ok(partial.ok);
    assert.deepEqual(partial.section, { models: { full: 'cfg-full' }, implementEffort: { XS: 'none', M: 'high' } });
    const shared = parseDocsFreshnessConfig('{"codex":{"models":false,"implement_effort":{"XXL":"ultra"}},"claude":{}}');
    assert.ok(shared.ok);
    assert.deepEqual(shared.unknownKeys, ['claude']);
});

for (const [codex, key, value, allowed] of [
    [null, 'codex', 'null', 'object'],
    [[], 'codex', '[]', 'object'],
    ['bad', 'codex', '"bad"', 'object'],
    [{ models: [] }, 'codex.models', '[]', 'object'],
    [{ implement_effort: false }, 'codex.implement_effort', 'false', 'object'],
    [{ models: { mini: '' } }, 'codex.models.mini', '""', 'non-empty string'],
    [{ models: { mini: '  ' } }, 'codex.models.mini', '"  "', 'non-empty string'],
    [{ models: { full: 7 } }, 'codex.models.full', '7', 'non-empty string'],
    [{ implement_effort: { M: 'ultra' } }, 'codex.implement_effort.M', '"ultra"', 'none|minimal|low|medium|high|xhigh|max'],
    [{ implement_effort: { M: null } }, 'codex.implement_effort.M', 'null', 'none|minimal|low|medium|high|xhigh|max'],
    [{ implement_effort: { M: '' } }, 'codex.implement_effort.M', '""', 'none|minimal|low|medium|high|xhigh|max'],
    [{ implement_effort: { XXL: 'high' } }, 'codex.implement_effort.XXL', '"high"', 'XS|S|M|L|XL'],
    [{ implement_effort: { s: 'low' } }, 'codex.implement_effort.s', '"low"', 'XS|S|M|L|XL'],
] as const) {
    void test(`Codex section rejects ${JSON.stringify(codex)} with key, value and allowed shape`, () => {
        const loaded = parseCodexSection(JSON.stringify({ codex }));
        assert.equal(loaded.ok, false);
        if (loaded.ok) return;
        for (const text of [key, value, allowed]) assert.ok(loaded.message.includes(text), loaded.message);
        assert.doesNotMatch(loaded.message, /delete/);
        assert.match(loaded.message, /main checkout/);
    });
}
void test('Codex section collects only its own unknown keys and supports every effort', () => {
    const unknown = parseCodexSection('{"other":{},"codex":{"reasoning":true,"models":{"large":"x"}}}');
    assert.ok(unknown.ok);
    assert.deepEqual(unknown.unknownKeys, ['codex.reasoning', 'codex.models.large']);
    for (const effort of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
        assert.ok(parseCodexSection(JSON.stringify({ codex: { implement_effort: { M: effort } } })).ok);
    }
    for (const raw of ['{', 'null', '[]']) {
        const loaded = parseCodexSection(raw);
        assert.equal(loaded.ok, false);
        if (!loaded.ok) assert.match(loaded.message, /main checkout/);
    }
});
void test('Codex section loader distinguishes absent, present and unreadable files', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-section-'));
    try {
        assert.deepEqual(loadCodexSection(root), { ok: true, source: 'defaults', section: { models: {}, implementEffort: {} }, unknownKeys: [] });
        fs.mkdirSync(path.join(root, '.canon'));
        fs.writeFileSync(path.join(root, '.canon/config.json'), '{}');
        assert.deepEqual(loadCodexSection(root), { ok: true, source: 'file', section: { models: {}, implementEffort: {} }, unknownKeys: [] });
        fs.writeFileSync(path.join(root, '.canon/config.json'), '{');
        assert.equal(loadCodexSection(root).ok, false);
        fs.unlinkSync(path.join(root, '.canon/config.json'));
        fs.mkdirSync(path.join(root, '.canon/config.json'));
        assert.equal(loadCodexSection(root).ok, false);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

void test('role config validates backend keys and preserves ordered or empty cold lens lists', () => {
    const roles = { author: 'agy', spec_reviewer: 'codex', implementer: 'claude', reviewer: 'agy', qa: 'codex', cold_reviewers: ['agy', 'claude', 'codex'] };
    const raw = JSON.stringify({ roles: { ...roles, typo: true } });
    assert.deepEqual(parseRolesSection(raw), { ok: true, section: roles, unknownKeys: ['roles.typo'] });
    assert.deepEqual(parseRolesSection('{"roles":{"cold_reviewers":[]}}'), { ok: true, section: { cold_reviewers: [] }, unknownKeys: [] });
    assert.deepEqual(parseRolesSection('{}'), { ok: true, section: null, unknownKeys: [] });
    assert.deepEqual(parseDocsFreshnessConfig(raw), { ok: true, source: 'file', config: null, shipMergeMethod: 'squash', unknownKeys: [] });
    for (const [invalid, expected] of [
        [null, /"roles" must be a JSON object.*null/],
        [{ author: true }, /roles\.author.*claude, codex, agy.*true/],
        [{ cold_reviewers: 'codex' }, /roles\.cold_reviewers.*array.*claude, codex, agy.*"codex"/],
        [{ cold_reviewers: [42] }, /roles\.cold_reviewers\[0\].*claude, codex, agy.*42/],
        [{ cold_reviewers: ['agy', 'agy'] }, /roles\.cold_reviewers.*duplicate.*\["agy","agy"\].*claude, codex, agy/],
    ] as const) {
        const parsed = parseRolesSection(JSON.stringify({ roles: invalid }));
        assert.equal(parsed.ok, false);
        if (!parsed.ok) assert.match(parsed.message, expected);
    }
});

void test('spec reviewer lists validate and preserve order', () => {
    assert.deepEqual(parseRolesSection('{"roles":{"spec_reviewers":[]}}'), { ok: true, section: { spec_reviewers: [] }, unknownKeys: [] });
    assert.deepEqual(parseRolesSection('{"roles":{"spec_reviewers":["agy","codex"]}}'), { ok: true, section: { spec_reviewers: ['agy', 'codex'] }, unknownKeys: [] });
    for (const input of ['"codex"', '[42]', '["agy","agy"]']) {
        const result = parseRolesSection(`{"roles":{"spec_reviewers":${input}}}`);
        assert.equal(result.ok, false);
        if (!result.ok) assert.match(result.message, /roles\.spec_reviewers.*claude, codex, agy/);
    }
});
