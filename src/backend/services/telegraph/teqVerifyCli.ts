#!/usr/bin/env node
/**
 * teq-verify — offline reproduction of miner 6898's deterministic verdicts.
 *
 *   node dist/src/backend/services/telegraph/teqVerifyCli.js \
 *     --task "What is 17 plus 25?" --result "17 plus 25 is 41."
 *
 *   echo '{"task":"...","result":"..."}' | node .../teqVerifyCli.js --stdin
 *
 * Prints the exact verdict object the live miner serves for the same inputs.
 * The verifier is deterministic: identical inputs produce identical verdicts
 * here, in the network miner, and in any other copy of this build.
 */
import { evaluateTaskExecutionQuality } from './taskExecutionQuality.js';

function readArgs(argv: string[]): { task?: string; result?: string; stdin: boolean; help: boolean } {
  const out: { task?: string; result?: string; stdin: boolean; help: boolean } = { stdin: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--task') out.task = argv[++i];
    else if (arg === '--result') out.result = argv[++i];
    else if (arg === '--stdin') out.stdin = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
  }
  return out;
}

async function main(): Promise<void> {
  const args = readArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: teq-verify --task <task> --result <result> | --stdin');
    return;
  }
  let task = args.task;
  let result = args.result;
  if (args.stdin) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { task?: string; result?: string };
    task = task ?? parsed.task;
    result = result ?? parsed.result;
  }
  if (!task || !result) {
    console.error('error: both --task and --result are required (or provide them via --stdin json)');
    process.exit(2);
  }
  const verdict = evaluateTaskExecutionQuality(task, result);
  console.log(JSON.stringify(verdict, null, 2));
}

main().catch((error) => {
  console.error('teq-verify failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
