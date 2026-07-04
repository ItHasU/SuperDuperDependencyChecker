/**
 * Tests for the Claude Code hook scripts under .claude/hooks/.
 *
 * Covers: architecture-guard.cjs (module-boundary enforcement) and the
 * control-flow skip conditions of pre-flight-check.sh.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { describe, it, expect, afterEach } from 'vitest';

const REPO_ROOT = join(__dirname, '..');
const ARCH_GUARD = join(REPO_ROOT, '.claude/hooks/architecture-guard.cjs');
const PRE_FLIGHT = join(REPO_ROOT, '.claude/hooks/pre-flight-check.sh');

let workDir: string;

afterEach(() => {
  if (workDir) {
    rmSync(workDir, { recursive: true, force: true });
  }
});

function runArchGuard(filePath: string): {
  status: number | null;
  stderr: string;
} {
  const result = spawnSync('node', [ARCH_GUARD], {
    input: JSON.stringify({ tool_input: { file_path: filePath } }),
    encoding: 'utf8',
  });
  return { status: result.status, stderr: result.stderr };
}

describe('architecture-guard.cjs', () => {
  it('allows a clean src/*.ts file', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    mkdirSync(join(workDir, 'src'));
    const file = join(workDir, 'src', 'checker.ts');
    writeFileSync(file, 'export function noop() {\n  return 1;\n}\n');

    expect(runArchGuard(file).status).toBe(0);
  });

  it('blocks process.exit outside index.ts', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    mkdirSync(join(workDir, 'src'));
    const file = join(workDir, 'src', 'checker.ts');
    writeFileSync(file, 'export function bad() {\n  process.exit(1);\n}\n');

    const { status, stderr } = runArchGuard(file);
    expect(status).toBe(2);
    expect(stderr).toContain('process.exit()');
  });

  it('does not flag process.exit mentioned only in a comment', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    mkdirSync(join(workDir, 'src'));
    const file = join(workDir, 'src', 'checker.ts');
    writeFileSync(
      file,
      '// note: do not call process.exit() here\nexport function noop() {\n  return 1;\n}\n',
    );

    expect(runArchGuard(file).status).toBe(0);
  });

  it('blocks a relative import missing the .js extension', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    mkdirSync(join(workDir, 'src'));
    const file = join(workDir, 'src', 'index.ts');
    writeFileSync(file, "import { run } from './run';\n");

    const { status, stderr } = runArchGuard(file);
    expect(status).toBe(2);
    expect(stderr).toContain('.js extension');
  });

  it('blocks a dynamic import() missing the .js extension', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    mkdirSync(join(workDir, 'src'));
    const file = join(workDir, 'src', 'index.ts');
    writeFileSync(
      file,
      "export async function load() {\n  await import('./interactive');\n}\n",
    );

    const { status, stderr } = runArchGuard(file);
    expect(status).toBe(2);
    expect(stderr).toContain('.js extension');
  });

  it('ignores files outside src/', () => {
    workDir = mkdtempSync(join(tmpdir(), 'arch-guard-'));
    const file = join(workDir, 'checker.ts');
    writeFileSync(file, 'process.exit(1);\n');

    expect(runArchGuard(file).status).toBe(0);
  });
});

describe('pre-flight-check.sh', () => {
  function runPreFlight(env: Record<string, string>, input: object) {
    return spawnSync('bash', [PRE_FLIGHT], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
  }

  it('exits 0 immediately when stop_hook_active is true, regardless of git state', () => {
    workDir = mkdtempSync(join(tmpdir(), 'pre-flight-'));
    spawnSync('git', ['init', '-q'], { cwd: workDir });

    const result = runPreFlight(
      { CLAUDE_PROJECT_DIR: workDir },
      { stop_hook_active: true },
    );
    expect(result.status).toBe(0);
  });

  it('exits 0 when there are no uncommitted *.ts changes', () => {
    workDir = mkdtempSync(join(tmpdir(), 'pre-flight-'));
    spawnSync('git', ['init', '-q'], { cwd: workDir });

    const result = runPreFlight(
      { CLAUDE_PROJECT_DIR: workDir },
      { stop_hook_active: false },
    );
    expect(result.status).toBe(0);
  });

  it('does not crash when CLAUDE_PROJECT_DIR is unset', () => {
    workDir = mkdtempSync(join(tmpdir(), 'pre-flight-'));
    spawnSync('git', ['init', '-q'], { cwd: workDir });

    const result = spawnSync('bash', [PRE_FLIGHT], {
      input: JSON.stringify({ stop_hook_active: false }),
      encoding: 'utf8',
      cwd: workDir,
      env: { ...process.env, CLAUDE_PROJECT_DIR: '' },
    });
    expect(result.status).toBe(0);
  });
});
