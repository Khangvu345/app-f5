#!/usr/bin/env bash
set -euo pipefail

checkout="$(cd "${1:?Usage: run-acceptance.sh /path/to/app-f5}" && pwd -P)"
script_dir="$(cd "$(dirname "$0")" && pwd -P)"
output_dir="${GD1_OUTPUT_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/gd1-evidence.XXXXXX")}"
echo "Kết quả kiểm thử: $output_dir"
snapshot="$(mktemp -d "${TMPDIR:-/tmp}/gd1-isolated.XXXXXX")"
trap 'rm -rf "$snapshot"' EXIT

mkdir -p "$snapshot/mobile" "$output_dir"
output_dir="$(cd "$output_dir" && pwd -P)"
test -x "$checkout/mobile/node_modules/.bin/jest"
{
  git -C "$checkout" rev-parse HEAD
  git -C "$checkout" status --short
  node --version
  date -u +'%Y-%m-%dT%H:%M:%SZ'
} > "$output_dir/round-2-checkout.txt"
tar -C "$checkout/mobile" --exclude=node_modules --exclude=.expo --exclude=.git -cf - . |
  tar -C "$snapshot/mobile" -xf -
ln -s "$checkout/mobile/node_modules" "$snapshot/mobile/node_modules"
cp "$script_dir/qa-ui.test.tsx" "$snapshot/mobile/src/components/qa-ui.test.tsx"
cp "$script_dir/qa-storage.test.ts" "$snapshot/mobile/src/services/storage/qa-storage.test.ts"
cd "$snapshot/mobile"
export CI=1
export GD1_API_BASE="${GD1_API_BASE-http://127.0.0.1:27651/api/v1}"
./node_modules/.bin/jest --runInBand --verbose --runTestsByPath \
  src/components/qa-ui.test.tsx src/services/storage/qa-storage.test.ts \
  --json --outputFile="$output_dir/round-2-jest.json" 2>&1 |
  tee "$output_dir/round-2-jest.log"
