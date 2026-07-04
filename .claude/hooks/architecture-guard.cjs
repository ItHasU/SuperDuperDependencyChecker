#!/usr/bin/env node
// PostToolUse hook (Edit|Write) — enforces the module boundaries documented in CLAUDE.md:
//   - only index.ts may call process.exit
//   - only run.ts / interactive.ts may write to stdout/stderr
//   - relative imports must keep the .js extension (NodeNext)
const fs = require('fs');

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  const filePath = data.tool_input && data.tool_input.file_path;
  if (!filePath || !filePath.endsWith('.ts') || !filePath.includes('/src/')) {
    process.exit(0);
  }

  let content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch {
    process.exit(0);
  }

  const base = filePath.split('/').pop();
  const violations = [];

  if (base !== 'index.ts' && /\bprocess\.exit\s*\(/.test(content)) {
    violations.push(
      `process.exit() found in ${base} — only index.ts should call process.exit (see CLAUDE.md).`,
    );
  }

  if (base !== 'run.ts' && base !== 'interactive.ts') {
    if (/console\.(log|error|warn|info)\s*\(|process\.(stdout|stderr)\.write\s*\(/.test(content)) {
      violations.push(
        `stdout/stderr write found in ${base} — only run.ts and interactive.ts should write to stdout/stderr (see CLAUDE.md).`,
      );
    }
  }

  const importRe = /from\s+['"](\.[^'"]*)['"]/g;
  let match;
  while ((match = importRe.exec(content))) {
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
