#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT_DIR"

ARTIFACT_DIR="${ARTIFACT_DIR:-$ROOT_DIR/.artifacts}"
VERSION_TAG="${VERSION_TAG:-$(git rev-parse --short HEAD)}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
NAME="cognivern-supplier-worker-${TS}-${VERSION_TAG}"
OUT_TGZ="$ARTIFACT_DIR/${NAME}.tgz"

export COPYFILE_DISABLE=1

mkdir -p "$ARTIFACT_DIR"

echo "== building supplier worker"
pnpm -s install --frozen-lockfile
pnpm -s build:backend
pnpm -s build:agents

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/app"
cp -R dist "$TMP/app/dist"
cp ops/deploy/package.worker.json "$TMP/app/package.json"
if [ ! -f ops/deploy/pnpm-lock.worker.yaml ]; then
  echo "missing ops/deploy/pnpm-lock.worker.yaml — run tooling/scripts/deploy/regen-worker-lockfile.sh" >&2
  exit 1
fi
cp ops/deploy/pnpm-lock.worker.yaml "$TMP/app/pnpm-lock.yaml"
cp ops/deploy/.npmrc.worker "$TMP/app/.npmrc"
cp ops/deploy/pnpm-workspace.worker.yaml "$TMP/app/pnpm-workspace.yaml"

(
  cd "$TMP/app"
  if tar --help 2>/dev/null | grep -q -- "--no-xattrs"; then
    tar --no-xattrs -czf "$OUT_TGZ" .
  elif tar --help 2>/dev/null | grep -q -- "--disable-copyfile"; then
    tar --disable-copyfile -czf "$OUT_TGZ" .
  else
    tar -czf "$OUT_TGZ" .
  fi
)

echo "== worker artifact created: $OUT_TGZ"
