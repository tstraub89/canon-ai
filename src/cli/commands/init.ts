import {
    copyFileSync,
    existsSync,
    readFileSync,
    mkdirSync,
    readdirSync,
    statSync,
    writeFileSync,
} from 'fs';

import { fileURLToPath } from 'url';
import { dirname, join, relative } from 'path';
import { checkDeps } from '../deps.js';
import { CANON_GITIGNORE_BLOCK, upsertCanonBlock } from '../../lib/canon-block.js';
import { assertNoSymlinkDestinations } from '../../lib/scaffold-paths.js';
import { handlePreScan, type ArgDeclaration } from '../../lib/cli-args.js';

export const INIT_USAGE = 'Usage: canon init\n\nSet up canon in the current repo.';
export const INIT_ARGS: ArgDeclaration = { command: 'init', usage: INIT_USAGE, booleanFlags: [], valueFlags: [] };

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '../..');
const templatesDir = join(packageDir, 'templates');

const AGENT_FILES = new Set(['AGENTS.md', 'CLAUDE.md']);

export function hasExistingAgentFiles(cwd: string): boolean {
    return [...AGENT_FILES].some(f => existsSync(join(cwd, f)));
}

export function existingAgentFilesNoticeLines(): string[] {
    return [
        '\nNote: existing AGENTS.md / CLAUDE.md detected — they are adopter-owned;',
        'canon does not insert, merge, or read managed content into them.',
    ];
}

function walkDir(dir: string, base: string = dir): string[] {
    const results: string[] = [];
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
            results.push(...walkDir(full, base));
        } else {
            results.push(relative(base, full));
        }
    }
    return results;
}


export function scaffoldTemplates(
    cwd: string,
    srcTemplatesDir: string,
): { scaffolded: string[]; skipped: string[] } {
    const templateFiles = walkDir(srcTemplatesDir);
    assertNoSymlinkDestinations(cwd, templateFiles);
    const scaffolded: string[] = [];
    const skipped: string[] = [];

    for (const rel of templateFiles) {
        const dest = join(cwd, rel);
        if (existsSync(dest)) {
            skipped.push(rel);
            continue;
        }
        mkdirSync(dirname(dest), { recursive: true });
        copyFileSync(join(srcTemplatesDir, rel), dest);
        scaffolded.push(rel);
    }

    return { scaffolded, skipped };
}

export function initCmd(args: string[]): void {
    handlePreScan(INIT_ARGS, args, { out: console.log, err: console.error, exit: code => process.exit(code) });
    checkDeps();

    const cwd = process.cwd();
    assertNoSymlinkDestinations(cwd, ['.gitignore', '.canon/version']);
    const { scaffolded, skipped } = scaffoldTemplates(cwd, templatesDir);
    const gitignorePath = join(cwd, '.gitignore');
    const existingGitignore = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf8') : '';
    const gitignoreResult = upsertCanonBlock(existingGitignore, CANON_GITIGNORE_BLOCK);
    if (gitignoreResult === null) {
        console.warn('warning: .gitignore has an unclosed `# canon:start` marker — add a matching `# canon:end` line manually, then re-run `canon init`.');
    } else if (gitignoreResult !== existingGitignore) {
        mkdirSync(dirname(gitignorePath), { recursive: true });
        writeFileSync(gitignorePath, gitignoreResult);
    }

    const pkgPath = join(cwd, 'package.json');
    const isJsProject = existsSync(pkgPath);
    // Package.json mutation remains disabled — adopters install canon globally
    // from the npm registry, so no per-project devDependency is needed. The
    // `"canon": "canon"` script alias was also a no-op once canon is on PATH.
    // Re-enable the write only if a future project-local installation model
    // requires it.
    // See `updatePackageJson()` below — body preserved for that future revival.
    // if (isJsProject) {
    //     updatePackageJson(pkgPath);
    // }

    console.log('\ncanon init\n');
    if (scaffolded.length > 0) {
        console.log('Scaffolded:');
        for (const f of scaffolded) console.log(`  + ${f}`);
    }
    if (skipped.length > 0) {
        console.log('\nExisting files (will be merged during grill):');
        for (const f of skipped) console.log(`  ~ ${f}`);
    }

    if (!isJsProject) {
        console.log('\nNo package.json found — running canon directly:');
        console.log('  canon run <id>          # run the pipeline');
        console.log('  canon run <id> --pr     # push + open draft PR');
    }

    writeCanonVersion(cwd);

    const detectedExistingAgentFiles = hasExistingAgentFiles(cwd);
    console.log('');
    launchGrill(cwd, detectedExistingAgentFiles);
}

function writeCanonVersion(cwd: string): void {
    const versionPath = join(cwd, '.canon', 'version');
    const version = process.env['CANON_VERSION'] ?? 'dev';
    mkdirSync(dirname(versionPath), { recursive: true });
    writeFileSync(versionPath, version + '\n');
}

// Disabled in 1.1.1 — see comment at the call site in `initCmd()`. Body preserved
// so the function is one uncomment away from working once canon-ai ships to npm
// (or once we settle on a private-registry / git-URL story that won't break
// adopter CI).
//
// function updatePackageJson(pkgPath: string): void {
//     const raw = readFileSync(pkgPath, 'utf8');
//     const pkg = JSON.parse(raw) as Record<string, unknown>;
//     const canonVersion = process.env['CANON_VERSION'] ?? 'latest';
//
//     const devDeps = (pkg['devDependencies'] ?? {}) as Record<string, string>;
//     devDeps['canon-ai'] = `^${canonVersion}`;
//     pkg['devDependencies'] = devDeps;
//
//     const scripts = (pkg['scripts'] ?? {}) as Record<string, string>;
//     if (!scripts['canon']) scripts['canon'] = 'canon';
//     pkg['scripts'] = scripts;
//
//     writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
//     console.log('\nUpdated package.json (devDependencies + scripts.canon)');
// }

export function launchGrill(cwd: string, hasExistingAgentFiles: boolean): void {
    const skillPath = join(cwd, '.agents', 'skills', 'canon-init', 'SKILL.md');

    if (!existsSync(skillPath)) {
        console.log('(grill skill not installed — fill docs manually for now)');
        return;
    }

    console.log('Grill skill installed at .agents/skills/canon-init/SKILL.md\n');
    console.log('To fill your scaffold docs, open your coding agent in this directory and run:\n');
    console.log('  /canon-init\n');
    console.log('(or ask it to use the canon-init skill). The skill reads your codebase, confirms');
    console.log('its inferences, and asks targeted questions to fill all docs in one pass.');
    if (hasExistingAgentFiles) {
        for (const line of existingAgentFilesNoticeLines()) console.log(line);
    }
    console.log('');
}
