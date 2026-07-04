#!/bin/bash
# Stop hook — mirrors the CI pipeline (typecheck, test, lint, format:check) locally
# so a turn doesn't end leaving the working tree in a state that would fail CI.
set -uo pipefail

input=$(cat)

stop_hook_active=$(printf '%s' "$input" | node -e "
let d='';
process.stdin.on('data', c => d += c);
process.stdin.on('end', () => {
  try { console.log(JSON.parse(d).stop_hook_active === true ? 'true' : 'false'); }
  catch { console.log('false'); }
});
")

if [[ "$stop_hook_active" == "true" ]]; then
  exit 0
fi

project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$project_dir" || exit 0

changed=$(git status --porcelain -- '*.ts' 2>/dev/null)
if [[ -z "$changed" ]]; then
  exit 0
fi

for stage in typecheck test lint format:check; do
  if ! output=$(npm run "$stage" --silent 2>&1); then
    echo "$output" >&2
    echo "Pre-flight check failed at \"npm run $stage\" — fix before ending the turn." >&2
    exit 2
  fi
done

exit 0
