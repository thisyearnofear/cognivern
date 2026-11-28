/**
 * supplier-source-preflight — read-only freshness evidence for the supplier
 * diligence provider substitution.
 *
 * This does not prove production-grade sanctions clearance. It pins the
 * upstream publication metadata available at check time and verifies that
 * miner 7310099 behaves consistently with the current OFAC SDN and UN lists:
 * exact record counts, a positive control added after the stale Nov 9 OFAC
 * snapshot, and a negative control for the registered-clear supplier case.
 *
 * Usage:
 *   pnpm exec tsx tooling/scripts/agents/supplier-source-preflight.ts \
 *     --out .artifacts/supplier-source-preflight.json
 */

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const OFAC_SDN_URL = 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.XML';
const OFAC_CONSOLIDATED_URL = 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONSOLIDATED.XML';
const OFAC_CONS_ADVANCED_URL = 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_ADVANCED.XML';
const UN_CONSOLIDATED_URL = 'https://scsanctions.un.org/resources/xml/en/consolidated.xml';
const VULNRANK_BASE = 'https://vulnrank.onrender.com';
const ZK_SANCTIONS_HEALTH = 'https://telegraph-s2-sanctions.margyn.workers.dev/health';

const POSITIVE_NOV23_ENTITY = 'ALAM AL SAHRA BUILDING MATERIALS TRADING CO. L.L.C';
const NEGATIVE_CONTROL = 'Siemens Aktiengesellschaft';
const MAX_LIST_LOAD_AGE_MS = 36 * 60 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

type JsonObject = Record<string, unknown>;

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function fetchBytes(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { 'user-agent': 'cognivern-source-preflight/1.0' },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'cognivern-source-preflight/1.0' },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response.json();
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countTag(xml: string, tag: string): number {
  return (xml.match(new RegExp(`<${tag}(?:\\s|>)`, 'g')) ?? []).length;
}

function textTag(xml: string, tag: string): string | null {
  return xml.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1] ?? null;
}

function vulnUrl(endpoint: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params);
  return `${VULNRANK_BASE}${endpoint}?${query.toString()}`;
}

function listEntry(lists: unknown, listName: string): JsonObject | null {
  if (!Array.isArray(lists)) return null;
  const entry = lists.find((item) => isRecord(item) && item.list === listName);
  return isRecord(entry) ? entry : null;
}

function freshLoadedAt(entry: JsonObject | null, checkedAtMs: number): boolean {
  if (typeof entry?.loaded_at !== 'string') return false;
  const loadedMs = Date.parse(entry.loaded_at);
  return (
    Number.isFinite(loadedMs) &&
    loadedMs <= checkedAtMs + MAX_CLOCK_SKEW_MS &&
    checkedAtMs - loadedMs <= MAX_LIST_LOAD_AGE_MS
  );
}

function exactPositiveMatch(payload: unknown, expectedName: string): boolean {
  if (!isRecord(payload) || !Array.isArray(payload.matches)) return false;
  return payload.matches.some(
    (match) =>
      isRecord(match) &&
      match.list === 'OFAC SDN' &&
      match.name === expectedName &&
      match.basis === 'exact name match' &&
      match.score === 1,
  );
}

function checkStatus(payload: unknown, includes: string): JsonObject | null {
  if (!isRecord(payload) || !Array.isArray(payload.checks)) return null;
  const needle = includes.toLowerCase();
  const found = payload.checks.find(
    (check) => isRecord(check) && typeof check.check === 'string' && check.check.toLowerCase().includes(needle),
  );
  return isRecord(found) ? found : null;
}

async function main() {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const outPath = outIndex >= 0 ? args[outIndex + 1] : undefined;
  if (outIndex >= 0 && !outPath) throw new Error('--out requires a path');

  const checkedAt = new Date().toISOString();
  const [sdnBytes, consolidatedBytes, consAdvancedBytes, unBytes] = await Promise.all([
    fetchBytes(OFAC_SDN_URL),
    fetchBytes(OFAC_CONSOLIDATED_URL),
    fetchBytes(OFAC_CONS_ADVANCED_URL),
    fetchBytes(UN_CONSOLIDATED_URL),
  ]);
  const sdnXml = sdnBytes.toString('utf8');
  const consolidatedXml = consolidatedBytes.toString('utf8');
  const unXml = unBytes.toString('utf8');
  const unIndividuals = countTag(unXml, 'INDIVIDUAL');
  const unEntities = countTag(unXml, 'ENTITY');

  const upstream = {
    ofacSdn: {
      url: OFAC_SDN_URL,
      sha256: sha256(sdnBytes),
      publishDate: textTag(sdnXml, 'Publish_Date'),
      recordCount: Number(textTag(sdnXml, 'Record_Count') ?? NaN),
    },
    ofacConsolidated: {
      url: OFAC_CONSOLIDATED_URL,
      sha256: sha256(consolidatedBytes),
      publishDate: textTag(consolidatedXml, 'Publish_Date'),
      recordCount: Number(textTag(consolidatedXml, 'Record_Count') ?? NaN),
    },
    ofacConsolidatedAdvanced: {
      url: OFAC_CONS_ADVANCED_URL,
      sha256: sha256(consAdvancedBytes),
    },
    unConsolidated: {
      url: UN_CONSOLIDATED_URL,
      sha256: sha256(unBytes),
      dateGenerated: unXml.match(/dateGenerated="([^"]+)"/)?.[1] ?? null,
      individuals: unIndividuals,
      entities: unEntities,
      recordCount: unIndividuals + unEntities,
    },
  };

  const positiveUrl = vulnUrl('/sanctions-screening', { name: POSITIVE_NOV23_ENTITY });
  const negativeUrl = vulnUrl('/sanctions-screening', { name: NEGATIVE_CONTROL });
  const vendorUrl = vulnUrl('/vendor-verify', { vendor: NEGATIVE_CONTROL });
  const [positive, negative, vendor, zkHealth] = await Promise.all([
    fetchJson(positiveUrl),
    fetchJson(negativeUrl),
    fetchJson(vendorUrl),
    fetchJson(ZK_SANCTIONS_HEALTH).catch((error) => ({ error: error instanceof Error ? error.message : String(error) })),
  ]);

  const positiveLists = isRecord(positive) ? positive.lists_checked : undefined;
  const negativeLists = isRecord(negative) ? negative.lists_checked : undefined;
  const positiveOfac = listEntry(positiveLists, 'OFAC SDN');
  const positiveUn = listEntry(positiveLists, 'UN Security Council');
  const negativeOfac = listEntry(negativeLists, 'OFAC SDN');
  const negativeUn = listEntry(negativeLists, 'UN Security Council');
  const gleifCheck = checkStatus(vendor, 'gleif');
  const sanctionsCheck = checkStatus(vendor, 'sanctions');

  const zkSources = isRecord(zkHealth) && Array.isArray(zkHealth.sources) ? zkHealth.sources : [];
  const zkNonSdn = zkSources.find((source) => isRecord(source) && source.name === 'OFAC Consolidated (non-SDN)');
  const zkNonSdnAdvanced =
    isRecord(zkNonSdn) && Array.isArray(zkNonSdn.name_sources)
      ? zkNonSdn.name_sources.find(
          (source) => isRecord(source) && source.source_url === OFAC_CONS_ADVANCED_URL,
        )
      : null;
  const currentConsolidatedMmddyyyy = upstream.ofacConsolidated.publishDate
    ?.split('/')
    .map((part) => part.padStart(2, '0'))
    .join('-');
  const currentConsolidatedIso = upstream.ofacConsolidated.publishDate
    ? `${upstream.ofacConsolidated.publishDate.split('/')[2]}-${currentConsolidatedMmddyyyy?.slice(0, 5)}`
    : null;

  const checks = {
    ofacRecordCountMatches:
      positiveOfac?.entries === upstream.ofacSdn.recordCount &&
      negativeOfac?.entries === upstream.ofacSdn.recordCount,
    unRecordCountMatches:
      positiveUn?.entries === upstream.unConsolidated.recordCount &&
      negativeUn?.entries === upstream.unConsolidated.recordCount,
    vulnRankListLoadsFresh:
      [positiveOfac, positiveUn, negativeOfac, negativeUn].every((entry) =>
        freshLoadedAt(entry, Date.parse(checkedAt)),
      ),
    positiveNov23OfacEntityDetected:
      isRecord(positive) && positive.matched === true && exactPositiveMatch(positive, POSITIVE_NOV23_ENTITY),
    negativeControlClear: isRecord(negative) && negative.matched === false && negative.verdict === 'no_match',
    vendorIdentityVerified:
      isRecord(vendor) &&
      vendor.outcome === 'ok' &&
      vendor.verdict === 'verified' &&
      vendor.registered_name === NEGATIVE_CONTROL &&
      gleifCheck?.status === 'found' &&
      typeof gleifCheck.detail === 'string' &&
      gleifCheck.detail.includes('status ACTIVE') &&
      sanctionsCheck?.status === 'no_match',
    zkNonSdnPublicationCurrent:
      isRecord(zkNonSdn) &&
      zkNonSdn.published_at === currentConsolidatedIso &&
      zkNonSdn.records === upstream.ofacConsolidated.recordCount,
    zkNonSdnAdvancedDigestMatches:
      isRecord(zkNonSdnAdvanced) && zkNonSdnAdvanced.sha256 === upstream.ofacConsolidatedAdvanced.sha256,
  };

  const passed = Object.values(checks).every(Boolean);
  const artifact = {
    schema: 'cognivern.supplier-source-preflight.v1',
    checkedAt,
    decision: passed ? 'vulnrank_behavioral_freshness_passed' : 'do_not_use_substitution',
    assuranceBoundary:
      'Hackathon evidence preflight only. Miner 7310099 does not publish a source digest or immutable upstream revision; this artifact verifies current upstream metadata, exact record counts, and positive/negative behavior. It is not production-grade sanctions clearance.',
    freshnessRequirements: {
      maxListLoadAgeMs: MAX_LIST_LOAD_AGE_MS,
      maxClockSkewMs: MAX_CLOCK_SKEW_MS,
    },
    upstream,
    probes: {
      positiveNov23Entity: {
        name: POSITIVE_NOV23_ENTITY,
        note: 'Added to OFAC SDN in the Nov 23 2026 Iran-related designations; absent from miners still using the Nov 9 snapshot.',
        url: positiveUrl,
        responseSummary: isRecord(positive)
          ? {
              matched: positive.matched,
              verdict: positive.verdict,
              highest_score: positive.highest_score,
              match_count: positive.match_count,
              lists_checked: positive.lists_checked,
              first_match: Array.isArray(positive.matches) ? positive.matches[0] : null,
              as_of: positive.as_of,
            }
          : { error: 'non-object response' },
      },
      negativeControl: {
        name: NEGATIVE_CONTROL,
        url: negativeUrl,
        responseSummary: isRecord(negative)
          ? {
              matched: negative.matched,
              verdict: negative.verdict,
              highest_score: negative.highest_score,
              match_count: negative.match_count,
              lists_checked: negative.lists_checked,
              as_of: negative.as_of,
            }
          : { error: 'non-object response' },
      },
      vendorVerify: {
        name: NEGATIVE_CONTROL,
        url: vendorUrl,
        responseSummary: isRecord(vendor)
          ? {
              verdict: vendor.verdict,
              registered_name: vendor.registered_name,
              checks: vendor.checks,
              flags: vendor.flags,
              outcome: vendor.outcome,
              confidence: vendor.confidence,
              as_of: vendor.as_of,
            }
          : { error: 'non-object response' },
      },
    },
    supplementalNonSdn: {
      minerId: '710637',
      healthUrl: ZK_SANCTIONS_HEALTH,
      reliance:
        'Supplemental non-SDN/EU/UK-entity evidence only. Do not rely on this miner for current OFAC SDN freshness while its SDN published_at remains older than the upstream SDN publish date.',
      nonSdnSource: isRecord(zkNonSdn)
        ? {
            published_at: zkNonSdn.published_at,
            fetched_at: zkNonSdn.fetched_at,
            sha256: zkNonSdn.sha256,
            records: zkNonSdn.records,
            advancedSource: isRecord(zkNonSdnAdvanced)
              ? {
                  source_url: zkNonSdnAdvanced.source_url,
                  fetched_at: zkNonSdnAdvanced.fetched_at,
                  published_at: zkNonSdnAdvanced.published_at,
                  sha256: zkNonSdnAdvanced.sha256,
                }
              : null,
          }
        : null,
    },
    checks,
  };

  const json = `${JSON.stringify(artifact, null, 2)}\n`;
  if (outPath) {
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, json);
  }
  process.stdout.write(json);
  if (!passed) process.exitCode = 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
