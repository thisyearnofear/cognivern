#!/usr/bin/env bash
set -euo pipefail

# Regenerates the committed pnpm lockfile for the isolated supplier worker
# artifact (ops/deploy/package.worker.json) as ops/deploy/pnpm-lock.worker.yaml.
# The worker closure intentionally excludes backend-only packages such as the
# delisted experimental Reineira SDK.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT_DIR"

LOCK_TMP="$(mktemp -d)"
trap 'rm -rf "$LOCK_TMP"' EXIT

cp ops/deploy/package.worker.json "$LOCK_TMP/package.json"
cp ops/deploy/.npmrc.worker "$LOCK_TMP/.npmrc"
cp ops/deploy/pnpm-workspace.worker.yaml "$LOCK_TMP/pnpm-workspace.yaml"

echo "== resolving prod dependency tree for the supplier worker artifact"
(
  cd "$LOCK_TMP"
  pnpm install --prod --lockfile-only --ignore-scripts
)

cp "$LOCK_TMP/pnpm-lock.yaml" ops/deploy/pnpm-lock.worker.yaml
echo "== wrote ops/deploy/pnpm-lock.worker.yaml"
