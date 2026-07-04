#!/usr/bin/env node
// PostToolUse hook (Edit|Write) — enforces the module boundaries documented in CLAUDE.md:
//   - only index.ts may call process.exit
//   - only run.ts / interactive.ts may write to stdout/stderr
//   - relative imports (static or dynamic) must keep the .js extension (NodeNext)
//
// Regex-based heuristic over raw source text, not a real parser: it can be fooled by a
// comment or string that happens to contain a matching snippet. Strip comments first to
// keep that false-positive rate low, since a false positive here blocks a legitimate edit.
const fs = require('fs');
const path = require('path');

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  let data;
  try {
    data = JSON.parse(input);
  } catch (err) {
    console.error(`architecture-guard: could not parse hook input JSON (${err.message}), skipping check.`);
    process.exit(0);
  }

  const filePath = data.tool_input && data.tool_input.file_path;
  if (!filePath || !filePath.endsWith('.ts') || !/(^|[/\\])src[/\\]/.test(filePath)) {
    process.exit(0);
  }

  let content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`architecture-guard: could not read ${filePath} (${err.message}), skipping check.`);
    process.exit(0);
  }

  const base = path.basename(filePath);
  const stripped = content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');
  const violations = [];

  if (base !== 'index.ts' && /\bprocess\.exit\s*\(/.test(stripped)) {
    violations.push(
      `process.exit() found in ${base} — only index.ts should call process.exit (see CLAUDE.md).`,
    );
  }

  if (base !== 'run.ts' && base !== 'interactive.ts') {
    if (/console\.(log|error|warn|info)\s*\(|process\.(stdout|stderr)\.write\s*\(/.test(stripped)) {
      violations.push(
        `stdout/stderr write found in ${base} — only run.ts and interactive.ts should write to stdout/stderr (see CLAUDE.md).`,
      );
    }
  }

  const importRe = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]*)['"]/g;
  let match;
  while ((match = importRe.exec(stripped))) {
    if (!match[1].endsWith('.js')) {
      violations.push(
        `relative import "${match[1]}" in ${base} is missing the .js extension (required by "module": "NodeNext").`,
      );
    }
  }

  if (violations.length > 0) {
    console.error(violations.join('\n'));
    process.exit(2);
  }

  process.exit(0);
});
