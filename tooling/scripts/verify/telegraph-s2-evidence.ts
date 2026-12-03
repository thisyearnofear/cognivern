import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "../../..");
const DEFAULT_MANIFEST = path.join(
  REPO_ROOT,
  "src/frontend/public/evidence/telegraph-s2-final-manifest.json",
);
const EXPECTED_SCHEMA = "cognivern.telegraph-s2-final-evidence-manifest.v1";
const HASH_RE = /^[a-f0-9]{64}$/;
const EXPECTED_MANIFEST_SHA256 =
  "157472f08f20d69b97908d73811c21659fcf3f9aaa80ec7cdf531afeb95dd72a";

type ArtifactIndexRow = {
  path?: unknown;
  sha256?: unknown;
  role?: unknown;
};

type CoverageRow = {
  sponsorOrEcosystem?: unknown;
  coverage?: unknown;
};

type Manifest = {
  schema?: unknown;
  generatedAt?: unknown;
  commercialUseCaseCoverage?: unknown;
  artifactIndex?: unknown;
  trustBoundaries?: unknown;
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          typeof row === "object" && row !== null,
      )
    : [];
}

function publicPathToFile(publicPath: string): string | null {
  if (!publicPath.startsWith("/evidence/") || publicPath.includes("..")) {
    return null;
  }
  return path.join(REPO_ROOT, "src/frontend/public", publicPath);
}

async function main(): Promise<void> {
  const manifestPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : DEFAULT_MANIFEST;
  const failures: string[] = [];
  const warnings: string[] = [];
  const verifiedArtifacts: Array<{
    path: string;
    sha256: string;
    role?: string;
  }> = [];

  let manifest: Manifest;
  let manifestSha256 = "";
  try {
    const manifestBytes = await readFile(manifestPath);
    manifestSha256 = sha256(manifestBytes);
    manifest = JSON.parse(manifestBytes.toString("utf8")) as Manifest;
  } catch (error) {
    throw new Error(
      `Unable to read manifest ${manifestPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (manifestSha256 !== EXPECTED_MANIFEST_SHA256) {
    failures.push(
      `manifest hash mismatch: expected ${EXPECTED_MANIFEST_SHA256}, got ${manifestSha256}`,
    );
  }

  if (manifest.schema !== EXPECTED_SCHEMA) {
    failures.push(`unexpected schema: ${String(manifest.schema)}`);
  }
  if (
    typeof manifest.generatedAt !== "string" ||
    Number.isNaN(Date.parse(manifest.generatedAt))
  ) {
    failures.push("generatedAt is missing or not an ISO timestamp");
  }

  const coverageRows = asRows(manifest.commercialUseCaseCoverage) as CoverageRow[];
  if (coverageRows.length === 0) {
    failures.push("commercialUseCaseCoverage is empty");
  }
  const coverage = new Map<string, string>();
  for (const row of coverageRows) {
    if (
      typeof row.sponsorOrEcosystem === "string" &&
      typeof row.coverage === "string"
    ) {
      coverage.set(row.sponsorOrEcosystem, row.coverage);
    }
  }
  for (const sponsor of ["Solana", "Alibaba Cloud / Qwen", "Monad x402"]) {
    if (!coverage.get(sponsor)?.startsWith("covered_")) {
      failures.push(`expected covered evidence row for ${sponsor}`);
    }
  }
  for (const sponsor of ["Tencent / Hunyuan", "Virtuals ACP"]) {
    if (!coverage.get(sponsor)?.includes("not_claimed")) {
      failures.push(`expected explicit not-claimed boundary for ${sponsor}`);
    }
  }

  const trustBoundaries = Array.isArray(manifest.trustBoundaries)
    ? manifest.trustBoundaries.filter(
        (boundary): boundary is string => typeof boundary === "string",
      )
    : [];
  const trustText = trustBoundaries.join("\n").toLowerCase();
  if (!trustText.includes("testnet") && !trustText.includes("devnet")) {
    failures.push("trust boundaries do not disclose testnet/devnet scope");
  }
  if (!trustText.includes("does not authorize or execute")) {
    failures.push("trust boundaries do not disclose supplier-payment execution scope");
  }

  const artifactRows = asRows(manifest.artifactIndex) as ArtifactIndexRow[];
  if (artifactRows.length < 8) {
    failures.push(`artifactIndex too small: ${artifactRows.length}`);
  }
  const seenPaths = new Set<string>();
  for (const [index, row] of artifactRows.entries()) {
    const label = `artifactIndex[${index}]`;
    if (typeof row.path !== "string" || typeof row.sha256 !== "string") {
      failures.push(`${label} is missing path or sha256`);
      continue;
    }
    if (!HASH_RE.test(row.sha256)) {
      failures.push(`${label} has malformed sha256`);
      continue;
    }
    if (seenPaths.has(row.path)) {
      failures.push(`${label} duplicates ${row.path}`);
      continue;
    }
    seenPaths.add(row.path);
    const filePath = publicPathToFile(row.path);
    if (!filePath) {
      failures.push(`${label} has unsafe or non-evidence path ${row.path}`);
      continue;
    }
    try {
      const actual = sha256(await readFile(filePath));
      if (actual !== row.sha256) {
        failures.push(`${row.path} hash mismatch: expected ${row.sha256}, got ${actual}`);
        continue;
      }
      verifiedArtifacts.push({
        path: row.path,
        sha256: row.sha256,
        ...(typeof row.role === "string" ? { role: row.role } : {}),
      });
    } catch (error) {
      failures.push(
        `${row.path} unreadable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (verifiedArtifacts.length !== artifactRows.length) {
    warnings.push(
      `only ${verifiedArtifacts.length}/${artifactRows.length} artifact rows verified`,
    );
  }

  const result = {
    verified: failures.length === 0,
    checkedAt: new Date().toISOString(),
    manifestPath: path.relative(REPO_ROOT, manifestPath),
    manifestSha256,
    schema: manifest.schema,
    artifactCount: artifactRows.length,
    verifiedArtifactCount: verifiedArtifacts.length,
    coverage: Object.fromEntries(coverage),
    verifiedArtifacts,
    warnings,
    failures,
  };
  console.log(JSON.stringify(result, null, 2));
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
