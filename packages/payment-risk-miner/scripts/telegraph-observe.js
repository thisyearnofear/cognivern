#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';

const NODE = (process.env.TELEGRAPH_NODE ?? 'https://devnode.telegraphprotocol.com').replace(/\/$/, '');
const REGISTRATIONS = [
  { id: 8026, slug: 'cognivern-address-poisoning', intent: 'ADDRESS_POISONING_DETECTION_GENERAL' },
  { id: 8031, slug: 'cognivern-signing-risk', intent: 'TRANSACTION_SIGNING_RISK_GENERAL' },
];
const PAYMENT_INTENTS = [
  'BLOCKCHAIN_ADDRESS_RISK_GENERAL',
  'TOKEN_SECURITY_VERIFICATION_GENERAL',
  'STABLECOIN_PEG_VERIFICATION_GENERAL',
  'SOURCE_OF_FUNDS_TRACING_GENERAL',
  'TRANSACTION_SIMULATION_GENERAL',
  'TRANSACTION_SIGNING_RISK_GENERAL',
  'PAYMENT_DESTINATION_VERIFY_GENERAL',
  'ADDRESS_POISONING_DETECTION_GENERAL',
];

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const epochsToScan = Number(argValue('--epochs', '8'));
const outPath = argValue('--out');

async function fetchJson(path) {
  const response = await fetch(`${NODE}${path}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.json();
}

async function optionalJson(path) {
  try {
    return await fetchJson(path);
  } catch (error) {
    return { error: error.message };
  }
}

function deliverySummary(deliveries) {
  const byIntent = Object.fromEntries(PAYMENT_INTENTS.map((intent) => [intent, {
    deliveries: 0,
    paid_consumer_deliveries: 0,
    uusdc: 0,
    payers: [],
    miner_ids: [],
  }]));
  for (const delivery of deliveries) {
    const bucket = byIntent[delivery.intent];
    if (!bucket) continue;
    bucket.deliveries += 1;
    if (delivery.class === 'paid_consumer') bucket.paid_consumer_deliveries += 1;
    bucket.uusdc += Number(delivery.usdc ?? 0);
    if (delivery.payer && !bucket.payers.includes(delivery.payer)) bucket.payers.push(delivery.payer);
    if (delivery.miner_id && !bucket.miner_ids.includes(delivery.miner_id)) bucket.miner_ids.push(delivery.miner_id);
  }
  return byIntent;
}

function oneLine(value) {
  if (!value) return '—';
  return String(value).replace(/\s+/g, ' ').slice(0, 160);
}

async function main() {
  const observedAt = new Date().toISOString();
  const [leaderboard, intentsCatalog] = await Promise.all([
    fetchJson('/leaderboard/miners'),
    fetchJson('/engine/v1/intents'),
  ]);

  const registrations = {};
  for (const registration of REGISTRATIONS) {
    const [miner, validation, status] = await Promise.all([
      optionalJson(`/api/miners/${registration.id}`),
      optionalJson(`/api/miners/${registration.id}/validation`),
      optionalJson(`/miner-status?miner=${encodeURIComponent(registration.slug)}`),
    ]);
    registrations[registration.id] = {
      slug: registration.slug,
      intent: registration.intent,
      miner: miner.miner ?? miner,
      validation,
      miner_status: status,
    };
  }

  const catalogByIntent = Object.fromEntries(
    (intentsCatalog.intents ?? []).map((intent) => [intent.intent_id, intent]),
  );
  const intentDetails = {};
  await Promise.all(PAYMENT_INTENTS.map(async (intent) => {
    intentDetails[intent] = await optionalJson(`/engine/v1/intents/${intent}`);
  }));

  const leaderboardRows = Object.fromEntries(PAYMENT_INTENTS.map((intent) => [
    intent,
    leaderboard.intents?.[intent] ?? [],
  ]));

  const latestLeaderboardEpoch = Number(leaderboard.epoch ?? 0);
  const blocks = [];
  const blockErrors = [];
  for (let epoch = latestLeaderboardEpoch - 1; epoch >= 0 && blocks.length < epochsToScan; epoch -= 1) {
    try {
      const block = await fetchJson(`/v1/blocks/${epoch}`);
      blocks.push(block);
    } catch (error) {
      blockErrors.push({ epoch, error: error.message });
    }
  }
  const deliveries = blocks.flatMap((block) => (block.body?.deliveries ?? []).map((delivery) => ({
    ...delivery,
    epoch_id: block.epoch_id ?? block.body?.epoch_id,
    window_from: block.body?.window_from,
    window_to: block.body?.window_to,
  })));
  const demandByIntent = deliverySummary(deliveries);
  const paymentDeliveryRows = deliveries.filter((delivery) => PAYMENT_INTENTS.includes(delivery.intent));

  const result = {
    observed_at: observedAt,
    node: NODE,
    registrations,
    leaderboard: {
      epoch: leaderboard.epoch,
      payment_intent_rows: leaderboardRows,
    },
    intents: Object.fromEntries(PAYMENT_INTENTS.map((intent) => [intent, {
      catalog: catalogByIntent[intent] ?? null,
      detail: intentDetails[intent],
    }])),
    demand: {
      epochs_requested: epochsToScan,
      epochs_read: blocks.map((block) => block.epoch_id ?? block.body?.epoch_id),
      epoch_windows: blocks.map((block) => ({
        epoch: block.epoch_id ?? block.body?.epoch_id,
        window_from: block.body?.window_from,
        window_to: block.body?.window_to,
        deliveries: block.body?.deliveries?.length ?? 0,
      })),
      block_errors: blockErrors,
      by_intent: demandByIntent,
      payment_delivery_rows: paymentDeliveryRows,
    },
  };

  if (outPath) {
    await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`);
  }

  console.log(`Telegraph payment-risk observation at ${observedAt}`);
  console.log(`node: ${NODE}; leaderboard epoch: ${leaderboard.epoch}; epochs read: ${blocks.length}`);
  for (const registration of REGISTRATIONS) {
    const entry = registrations[registration.id];
    const miner = entry.miner ?? {};
    const validation = entry.validation ?? {};
    const statuses = entry.miner_status?.statuses ?? [];
    const rows = leaderboardRows[registration.intent] ?? [];
    const demand = demandByIntent[registration.intent] ?? {};
    console.log(`\n${registration.id} ${registration.slug}`);
    console.log(`  activation: ${miner.activation_status ?? 'unknown'}; yaml hash: ${miner.yaml_hash ?? 'unknown'}`);
    console.log(`  validation: mode=${validation.mode ?? 'unknown'} reason=${oneLine(validation.mode_reason)}`);
    console.log(`  miner-status rows: ${statuses.length}; latest: ${statuses[0] ? `${statuses[0].status} at ${statuses[0].updated_at}` : 'none'}`);
    console.log(`  leaderboard rows: ${rows.length}; demand rows in scanned epochs: ${demand.deliveries ?? 0} (${demand.paid_consumer_deliveries ?? 0} paid consumer, ${demand.uusdc ?? 0} micro-USDC)`);
  }
  console.log('\nPayment-intent catalog/leaderboard snapshot:');
  for (const intent of PAYMENT_INTENTS) {
    const detail = intentDetails[intent] ?? {};
    const demand = demandByIntent[intent] ?? {};
    console.log(`  ${intent}: miners=${detail.miner_count ?? catalogByIntent[intent]?.miner_count ?? 0}, ready=${detail.onchain?.ready ?? 'unknown'}, leaderboard=${leaderboardRows[intent]?.length ?? 0}, deliveries=${demand.deliveries ?? 0}`);
  }
  if (outPath) console.log(`\nwrote ${outPath}`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
