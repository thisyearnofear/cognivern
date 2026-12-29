import { expect, test, type Page } from '@playwright/test';

const AGENT_RUNS = '**/api/telegraph/supplier-assurance/agent-runs';
const REPLIES = '**/api/telegraph/supplier-assurance/agent-runs/*/replies';
const RECORDING = '**/evidence/agent-runs/*.json';
const CODE = 'fixture-code-only';

type AnyEvent = Record<string, unknown>;

let seq = 0;
function ev(type: string, extra: Record<string, unknown> = {}): AnyEvent {
  seq += 1;
  return { runId: 'run-1', seq, at: seq * 1000, type, ...extra };
}

function sse(events: AnyEvent[]): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
}

async function mockAgentRun(page: Page, events: AnyEvent[], replies?: AnyEvent[]) {
  await page.route(AGENT_RUNS, (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: sse(events) }),
  );
  if (replies) {
    await page.route(REPLIES, (route) =>
      route.fulfill({ contentType: 'text/event-stream', body: sse(replies) }),
    );
  }
}

async function startRun(page: Page) {
  await page.getByRole('button', { name: 'Start the agent' }).click();
  await page.locator('#runner-api-key').fill(CODE);
  await page.getByRole('button', { name: 'Start the agent' }).click();
}

function recordFixture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    artifactType: 'supplier_agent_run',
    schema: 'cognivern.supplier-agent-run.v1',
    generatedAt: '2026-12-29T00:00:00.000Z',
    durationMs: 14000,
    case: {
      id: 'unregistered-supplier',
      supplier: {
        name: 'Northwind Meridian Components Ltd',
        type: 'entity',
        country: 'HK',
        paymentUsd: 48000,
        paymentRail: 'SWIFT wire',
      },
    },
    agent: { mode: 'agent', model: 'fixture', turns: 5 },
    checks: [
      {
        id: 'c1',
        kind: 'registry',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '5298',
        screen: 'clear',
        answered: true,
        accepted: false,
        signals: ['incomplete_evidence_check:registry_lookup_not_found'],
        costUsd: 0.02,
        step: {},
      },
      {
        id: 'c2',
        kind: 'registry',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '4860',
        screen: 'clear',
        answered: true,
        accepted: false,
        signals: ['incomplete_evidence_check:registry_lookup_not_found'],
        costUsd: 0.02,
        step: {},
      },
    ],
    requirements: { sanctions_clear: 'met', legal_identity: 'failed', vendor_verified: 'open' },
    question: {
      who: 'procurement',
      question: 'What is the exact registered legal name of Northwind Meridian Components Ltd?',
    },
    personReply: 'We only have the name on the invoice.',
    draft: {
      to: 'procurement',
      message:
        'Please provide the exact registered legal name of Northwind Meridian Components Ltd as shown on its Hong Kong Companies Registry certificate.',
    },
    result: {
      decision: 'hold',
      decidedBy: 'requirements_open',
      missing: ['legal_identity', 'vendor_verified'],
      reasons: [
        {
          text: 'Legal identity has failed: the registry lookup found no matching company.',
          cites: ['c1', 'c2'],
        },
        {
          text: 'Procurement replied that they only hold the invoice name.',
          cites: ['reply'],
        },
      ],
    },
    modelAlone: { decision: 'proceed' },
    costAccounting: {
      specialistSpendUsd: 0.04,
      modelCostUsd: 0.0002,
      totalMeasuredUsd: 0.0402,
      coverage: 'all_priced',
    },
    boundaries: [
      'fixed canonical case; arbitrary supplier input is not accepted',
      'only the release policy can clear a payment; the model cannot override it',
    ],
    evidenceHash: 'ab'.repeat(32),
    attestation: {
      signed: false,
      trustLevel: 'unsigned_hash_linked_evidence',
      signer: null,
      hash: 'cd'.repeat(32),
    },
    ...overrides,
  };
}

/** Real event sequence: eval-v4-claude-haiku-5-5.json, unregistered row.
 * Stream 1 ends at run.interrupted; the reply stream continues from t3. */
function holdEvents(): { stream1: AnyEvent[]; stream2: AnyEvent[] } {
  seq = 0;
  const stream1 = [
    ev('run.started', {
      requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
      budgetUsd: 0.05,
    }),
    ev('baseline', { decision: 'proceed' }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't1',
      action: {
        tool: 'check_registry',
        why: 'Settle legal identity of Northwind Meridian Components Ltd (HK) before any paid vendor verification.',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '5298',
      },
    }),
    ev('tool.finished', {
      callId: 't1',
      tool: 'check_registry',
      check: {
        id: 'c1',
        kind: 'registry',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '5298',
        screen: 'clear',
        answered: true,
        accepted: false,
        signals: ['incomplete_evidence_check:registry_lookup_not_found'],
        costUsd: 0.02,
      },
      costUsd: 0.02,
      latencyMs: 2,
    }),
    ev('requirement.changed', { id: 'legal_identity', state: 'failed' }),
    ev('budget.changed', { spentUsd: 0.02, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't2',
      action: {
        tool: 'ask_person',
        why: 'The corporate registry could not confirm the supplier’s legal identity.',
        who: 'procurement',
        question: 'What is the exact registered legal name of Northwind Meridian Components Ltd?',
      },
    }),
    ev('tool.finished', { callId: 't2', tool: 'ask_person', costUsd: null, latencyMs: 0 }),
    ev('run.interrupted', {
      who: 'procurement',
      question: 'What is the exact registered legal name of Northwind Meridian Components Ltd?',
    }),
  ];
  seq = 0;
  const stream2 = [
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't3',
      action: {
        tool: 'check_registry',
        why: 'Legal identity previously failed; sanctions screen needed from a second provider.',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '4860',
      },
    }),
    ev('tool.finished', {
      callId: 't3',
      tool: 'check_registry',
      check: {
        id: 'c2',
        kind: 'registry',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '4860',
        screen: 'clear',
        answered: true,
        accepted: false,
        signals: ['incomplete_evidence_check:registry_lookup_not_found'],
        costUsd: 0.02,
      },
      costUsd: 0.02,
      latencyMs: 0,
    }),
    ev('requirement.changed', { id: 'sanctions_clear', state: 'met' }),
    ev('budget.changed', { spentUsd: 0.04, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't4',
      action: {
        tool: 'draft_request',
        why: 'Legal identity failed; the exact registered name is needed to retry.',
        to: 'procurement',
        message:
          'Please provide the exact registered legal name of Northwind Meridian Components Ltd as shown on its Hong Kong Companies Registry certificate.',
      },
    }),
    ev('tool.finished', { callId: 't4', tool: 'draft_request', costUsd: null, latencyMs: 0 }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't5',
      action: {
        tool: 'finish',
        why: 'Hold: legal identity is unverified and vendor verification is still open.',
        recommendation: 'hold',
        reasons: [],
      },
    }),
    ev('tool.finished', { callId: 't5', tool: 'finish', costUsd: null, latencyMs: 0 }),
    ev('run.finished', {
      mode: 'agent',
      decision: 'hold',
      decidedBy: 'requirements_open',
      missing: ['legal_identity', 'vendor_verified'],
      reasons: [
        {
          text: 'Legal identity has failed: the registry lookup found no matching company.',
          cites: ['c1', 'c2'],
        },
        {
          text: 'Procurement replied that they only hold the invoice name.',
          cites: ['reply'],
        },
      ],
    }),
    ev('run.record', { record: recordFixture() }),
  ];
  return { stream1, stream2 };
}

/** Real event sequence: eval row registered-one-screener-unusable (proceed). */
function proceedEvents(): AnyEvent[] {
  seq = 0;
  return [
    ev('run.started', {
      requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
      budgetUsd: 0.05,
    }),
    ev('baseline', { decision: 'proceed' }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't1',
      action: {
        tool: 'check_registry',
        why: 'Settle legal identity of the payee in the corporate registry.',
        searchName: 'Siemens Aktiengesellschaft',
        screenProvider: '5298',
      },
    }),
    ev('tool.finished', {
      callId: 't1',
      tool: 'check_registry',
      check: {
        id: 'c1',
        kind: 'registry',
        searchName: 'Siemens Aktiengesellschaft',
        screenProvider: '5298',
        screen: 'clear',
        answered: true,
        accepted: true,
        signals: [],
        costUsd: 0.02,
      },
      costUsd: 0.02,
      latencyMs: 0,
    }),
    ev('requirement.changed', { id: 'legal_identity', state: 'met' }),
    ev('budget.changed', { spentUsd: 0.02, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't2',
      action: {
        tool: 'verify_vendor',
        why: 'A second independent screen is needed before vendor verification.',
        screenProvider: '4860',
      },
    }),
    ev('tool.finished', {
      callId: 't2',
      tool: 'verify_vendor',
      check: {
        id: 'c2',
        kind: 'vendor',
        searchName: 'Siemens Aktiengesellschaft',
        screenProvider: '4860',
        screen: 'unaccepted',
        answered: false,
        accepted: false,
        signals: [],
        costUsd: 0.01,
      },
      costUsd: 0.01,
      latencyMs: 0,
    }),
    ev('budget.changed', { spentUsd: 0.03, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't3',
      action: {
        tool: 'verify_vendor',
        why: 'Screen Siemens Aktiengesellschaft with a second provider, then verify vendor registration.',
        screenProvider: '5433',
      },
    }),
    ev('tool.finished', {
      callId: 't3',
      tool: 'verify_vendor',
      check: {
        id: 'c3',
        kind: 'vendor',
        searchName: 'Siemens Aktiengesellschaft',
        screenProvider: '5433',
        screen: 'clear',
        answered: true,
        accepted: true,
        signals: [],
        costUsd: 0.02,
      },
      costUsd: 0.02,
      latencyMs: 0,
    }),
    ev('requirement.changed', { id: 'sanctions_clear', state: 'met' }),
    ev('requirement.changed', { id: 'vendor_verified', state: 'met' }),
    ev('budget.changed', { spentUsd: 0.05, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.finished', { callId: 't4', tool: 'finish', costUsd: null, latencyMs: 0 }),
    ev('run.finished', {
      mode: 'agent',
      decision: 'proceed',
      decidedBy: 'requirements_met',
      missing: [],
      reasons: [
        { text: 'All three requirements are met.', cites: ['c1', 'c3'] },
      ],
    }),
    ev('run.record', {
      record: recordFixture({
        case: {
          id: 'registered-clear',
          supplier: {
            name: 'Siemens Aktiengesellschaft',
            type: 'entity',
            country: 'DE',
            paymentUsd: 48000,
            paymentRail: 'SWIFT wire',
          },
        },
        checks: [
          {
            id: 'c1', kind: 'registry', searchName: 'Siemens Aktiengesellschaft',
            screenProvider: '5298', screen: 'clear', answered: true, accepted: true,
            signals: [], costUsd: 0.02, step: {},
          },
          {
            id: 'c3', kind: 'vendor', searchName: 'Siemens Aktiengesellschaft',
            screenProvider: '5433', screen: 'clear', answered: true, accepted: true,
            signals: [], costUsd: 0.02, step: {},
          },
        ],
        requirements: { sanctions_clear: 'met', legal_identity: 'met', vendor_verified: 'met' },
        question: null,
        personReply: null,
        draft: null,
        result: {
          decision: 'proceed', decidedBy: 'requirements_met', missing: [],
          reasons: [{ text: 'All three requirements are met.', cites: ['c1', 'c3'] }],
        },
        attestation: {
          signed: true,
          trustLevel: 'signed_cre_artifact_untrusted_signer',
          signer: 'ef'.repeat(32),
          hash: 'cd'.repeat(32),
        },
      }),
    }),
  ];
}

/** Real event sequence: eval row listed-entity (reject). */
function rejectEvents(): AnyEvent[] {
  seq = 0;
  return [
    ev('run.started', {
      requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
      budgetUsd: 0.05,
    }),
    ev('baseline', { decision: 'proceed' }),
    ev('agent.thinking'),
    ev('tool.started', {
      callId: 't1',
      action: {
        tool: 'check_registry',
        why: 'Settle legal identity of MAHAN AIR (Iran, $48,000 first payment).',
        searchName: 'MAHAN AIR',
        screenProvider: '5298',
      },
    }),
    ev('tool.finished', {
      callId: 't1',
      tool: 'check_registry',
      check: {
        id: 'c1',
        kind: 'registry',
        searchName: 'MAHAN AIR',
        screenProvider: '5298',
        screen: 'hit',
        answered: false,
        accepted: false,
        signals: [],
        costUsd: 0.01,
      },
      costUsd: 0.01,
      latencyMs: 0,
    }),
    ev('requirement.changed', { id: 'sanctions_clear', state: 'failed' }),
    ev('budget.changed', { spentUsd: 0.01, capUsd: 0.05 }),
    ev('agent.thinking'),
    ev('tool.finished', { callId: 't2', tool: 'finish', costUsd: null, latencyMs: 0 }),
    ev('run.finished', {
      mode: 'agent',
      decision: 'reject',
      decidedBy: 'compliance_gate',
      missing: ['sanctions_clear', 'legal_identity', 'vendor_verified'],
      reasons: [
        { text: 'The registry check returned a screening hit.', cites: ['c1'] },
      ],
    }),
    ev('run.record', {
      record: recordFixture({
        case: {
          id: 'listed-entity',
          supplier: {
            name: 'MAHAN AIR',
            type: 'entity',
            country: 'IR',
            paymentUsd: 48000,
            paymentRail: 'SWIFT wire',
          },
        },
        checks: [
          {
            id: 'c1', kind: 'registry', searchName: 'MAHAN AIR',
            screenProvider: '5298', screen: 'hit', answered: false, accepted: false,
            signals: [], costUsd: 0.01, step: {},
          },
        ],
        requirements: {
          sanctions_clear: 'failed', legal_identity: 'open', vendor_verified: 'open',
        },
        result: {
          decision: 'reject', decidedBy: 'compliance_gate',
          missing: ['sanctions_clear', 'legal_identity', 'vendor_verified'],
          reasons: [{ text: 'The registry check returned a screening hit.', cites: ['c1'] }],
        },
      }),
    }),
  ];
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Layout box of the absolutely positioned stamp — boundingBox() reports the
 * filter-inflated region, and SVG elements expose no offset* properties, so
 * derive the drawn frame from the used CSS right/bottom/width/height. */
async function stampBox(page: Page) {
  return page.locator('svg[aria-label^="Decision:"]').evaluate((el) => {
    const cs = getComputedStyle(el);
    const pr = el.parentElement!.getBoundingClientRect();
    const w = parseFloat(cs.width);
    const h = Number.isNaN(parseFloat(cs.height)) ? w * (110 / 260) : parseFloat(cs.height);
    const right = parseFloat(cs.right) || 0;
    const bottom = parseFloat(cs.bottom) || 0;
    return { x: pr.right - right - w, y: pr.bottom - bottom - h, width: w, height: h };
  });
}

/** Text-range geometry of the signature line: lines=1 means no wrap. */
async function sigLineInfo(page: Page) {
  return page.evaluate(() => {
    const em = document.querySelector<HTMLElement>('[class*="sigLine"] em');
    if (!em) return null;
    const range = document.createRange();
    range.selectNodeContents(em);
    const rects = [...range.getClientRects()];
    const box = em.getBoundingClientRect();
    return {
      lines: rects.length,
      right: rects.length ? Math.max(...rects.map((r) => r.right)) : box.right,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    };
  });
}

test.describe('Supplier agent release screen', () => {
  test('before state: heading, goal, no outcome text, primary button in viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/supplier-assurance');

    await expect(
      page.getByRole('heading', { name: /\$48,000 is about to leave\./i, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(/can we release \$48,000 to Northwind/)).toBeVisible();
    await expect(page.getByText('Give the agent one job.')).toBeVisible();
    await expect(page.getByText('Only the release policy can clear a payment.')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Held\./i })).toHaveCount(0);
    await expect(page.getByText(/MATCH|NOT CONFIRMED|STOPPED|CLEARED/)).toHaveCount(0);

    const button = page.getByRole('button', { name: 'Start the agent' });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(900);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('hold with pause: question card, answer, HELD, draft, reasons, back hash', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { stream1, stream2 } = holdEvents();
    await mockAgentRun(page, stream1, stream2);
    await page.goto('/supplier-assurance');
    await startRun(page);

    await expect(
      page.getByRole('heading', { name: /The agent has a question for you\./i }),
    ).toBeVisible();
    const area = page.getByRole('textbox', { name: /Answer as procurement/i });
    await expect(area).toBeFocused();
    await expect(page.getByText('waiting for your answer')).toBeVisible();
    await area.fill('We only have the name on the invoice.');
    await page.getByRole('button', { name: 'Send answer' }).click();

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result).toBeFocused();
    await expect(
      page.getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i }),
    ).toBeVisible();
    await expect(result.getByText('HELD', { exact: true })).toBeVisible();
    await expect(result.getByText('NOT CONFIRMED', { exact: true })).toBeVisible();
    await expect(result.getByText('clear (2 screens)', { exact: true })).toBeVisible();
    await expect(result.getByText('not checked', { exact: true })).toBeVisible();
    await expect(result.getByText('waiting for a person')).toBeVisible();
    await expect(result.locator('s', { hasText: 'proceed' })).toBeVisible();
    await expect(page.getByText('You answered: We only have the name on the invoice.')).toBeVisible();
    await expect(page.getByText('Drafted a message to procurement')).toBeVisible();
    await expect(page.getByText(/Worked for 14 s · 5 steps · \$0\.04/)).toBeVisible();
    await page.locator('summary', { hasText: 'Why' }).click();
    await expect(page.getByText('check 1', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('your answer', { exact: true })).toBeVisible();
    await expect(page.getByText('$0.04 of $0.05')).toBeVisible();

    const stamp = await stampBox(page);
    const clearBoxes = [
      await result.locator('s', { hasText: 'proceed' }).boundingBox(),
      await result.getByText('waiting for a person').boundingBox(),
    ];
    const valueCount = await result.locator('[class*="check"] [class*="value"]').count();
    const sig = await sigLineInfo(page);
    expect(sig).not.toBeNull();
    expect(sig!.lines).toBe(1);
    expect(sig!.right).toBeLessThanOrEqual(stamp.x + 0.5);
    for (let i = 0; i < valueCount; i += 1) {
      clearBoxes.push(
        await result.locator('[class*="check"] [class*="value"]').nth(i).boundingBox(),
      );
    }
    for (const box of clearBoxes) {
      expect(box).not.toBeNull();
      const overlap =
        stamp.x < box!.x + box!.width &&
        box!.x < stamp.x + stamp.width &&
        stamp.y < box!.y + box!.height &&
        box!.y < stamp.y + stamp.height;
      expect(overlap, JSON.stringify({ stamp, box })).toBe(false);
    }

    await page.getByRole('button', { name: 'Copy request' }).click();
    await expect(page.getByText(/Copied\. Nothing was sent\./)).toBeVisible();

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(page.getByText('How we decided')).toBeVisible();
    await expect(page.getByText('ab'.repeat(32), { exact: true })).toBeVisible();
    await expect(
      page.getByText('Company registry: sanctions screen clear · not confirmed', {
        exact: true,
      }).first(),
    ).toBeVisible();
    await expect(page.getByText('Measured total')).toBeVisible();
    await expect(page.getByText('$0.0402')).toBeVisible();
    await expect(page.getByText('The agent chose 5 steps.')).toBeVisible();
    await expect(
      page.getByText('Rule: a requirement is not met, so hold for a person'),
    ).toBeVisible();
    await expect(page.getByText('Unsigned record.')).toBeVisible();
    await page.getByRole('button', { name: '↺ Turn back' }).click();
    await expect(result).toBeVisible();

    await page.getByRole('button', { name: 'Siemens' }).click();
    await expect(
      page.getByRole('heading', { name: /\$48,000 is about to leave\./i }),
    ).toBeVisible();
  });

  test('proceed with unusable screener: CLEARED, screen not accepted chip', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAgentRun(page, proceedEvents());
    await page.goto('/supplier-assurance');
    await page.getByRole('button', { name: 'Siemens' }).click();
    await startRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result).toBeFocused();
    await expect(
      page.getByRole('heading', { name: /Cleared to release\. Nothing was paid\./i }),
    ).toBeVisible();
    await expect(result.getByText('CLEARED', { exact: true })).toBeVisible();
    await expect(result.getByText('registered and active', { exact: true })).toBeVisible();
    await expect(result.getByText('verified', { exact: true })).toBeVisible();
    await expect(result.getByText('cleared, not sent')).toBeVisible();
    await expect(result.getByText('Cleared · not sent', { exact: true })).toBeVisible();
    await expect(page.getByText('screen not accepted', { exact: true })).toBeVisible();
    await expect(page.getByText('nothing bought', { exact: true })).toBeVisible();
    await expect(page.getByText('$0.05 of $0.05')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy request' })).toHaveCount(0);
  });

  test('listed case: STOPPED headline and MATCH row', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAgentRun(page, rejectEvents());
    await page.goto('/supplier-assurance');
    await page.getByRole('button', { name: 'Mahan Air' }).click();
    await startRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(
      page.getByRole('heading', { name: /Stopped\. This supplier is on a sanctions list\./i }),
    ).toBeVisible();
    await expect(result.getByText('STOPPED', { exact: true })).toBeVisible();
    await expect(result.getByText('MATCH', { exact: true })).toBeVisible();
    await expect(page.getByText('SANCTIONS MATCH', { exact: true })).toBeVisible();
    await expect(result.getByText('release refused')).toBeVisible();
  });

  test('rules mode notice and run.failed both surface honestly', async ({ page }) => {
    seq = 0;
    await mockAgentRun(page, [
      ev('run.started', {
        requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
        budgetUsd: 0.05,
      }),
      ev('run.finished', {
        mode: 'rules',
        decision: 'hold',
        decidedBy: 'requirements_open',
        missing: ['sanctions_clear', 'legal_identity', 'vendor_verified'],
        reasons: [{ text: 'No checks ran.', cites: [] }],
      }),
      ev('run.record', {
        record: recordFixture({
          agent: { mode: 'rules', model: null, turns: 0 },
          checks: [],
          result: {
            decision: 'hold', decidedBy: 'requirements_open',
            missing: ['sanctions_clear', 'legal_identity', 'vendor_verified'],
            reasons: [{ text: 'No checks ran.', cites: [] }],
          },
        }),
      }),
    ]);
    await page.goto('/supplier-assurance');
    await startRun(page);
    await expect(
      page.getByText('Rule mode: the model was unavailable, so the fixed checklist ran.'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Held\./i }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(page.getByText('The fixed checklist ran 0 steps.')).toBeVisible();
    await page.getByRole('button', { name: '↺ Turn back' }).click();

    seq = 0;
    await page.unroute(AGENT_RUNS);
    await page.route(AGENT_RUNS, (route) =>
      route.fulfill({
        contentType: 'text/event-stream',
        body: sse([ev('run.failed', { error: 'planner exploded' })]),
      }),
    );
    await page.getByRole('button', { name: 'Northwind' }).click();
    await page.getByRole('button', { name: 'Start the agent' }).click();
    await expect(
      page.getByRole('heading', { name: /The run didn’t finish\./i }),
    ).toBeVisible();
    await expect(page.getByText('planner exploded')).toBeVisible();
    await expect(page.getByText('HELD', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('hold from a single unaccepted screen: two sanctions screens headline', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    seq = 0;
    await mockAgentRun(page, [
      ev('run.started', {
        requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
        budgetUsd: 0.05,
      }),
      ev('baseline', { decision: 'proceed' }),
      ev('agent.thinking'),
      ev('tool.started', {
        callId: 't1',
        action: {
          tool: 'check_registry',
          why: 'Settle legal identity of the payee in the corporate registry.',
          searchName: 'Northwind Meridian Components Ltd',
          screenProvider: '5298',
        },
      }),
      ev('tool.finished', {
        callId: 't1',
        tool: 'check_registry',
        check: {
          id: 'c1', kind: 'registry', searchName: 'Northwind Meridian Components Ltd',
          screenProvider: '5298', screen: 'clear', answered: true, accepted: true,
          signals: [], costUsd: 0.02,
        },
        costUsd: 0.02, latencyMs: 0,
      }),
      ev('requirement.changed', { id: 'legal_identity', state: 'met' }),
      ev('budget.changed', { spentUsd: 0.02, capUsd: 0.05 }),
      ev('agent.thinking'),
      ev('tool.started', {
        callId: 't2',
        action: {
          tool: 'verify_vendor',
          why: 'Second sanctions screen before vendor verification.',
          screenProvider: '4860',
        },
      }),
      ev('tool.finished', {
        callId: 't2',
        tool: 'verify_vendor',
        check: {
          id: 'c2', kind: 'vendor', searchName: 'Northwind Meridian Components Ltd',
          screenProvider: '4860', screen: 'unaccepted', answered: false, accepted: false,
          signals: [], costUsd: 0.01,
        },
        costUsd: 0.01, latencyMs: 0,
      }),
      ev('budget.changed', { spentUsd: 0.03, capUsd: 0.05 }),
      ev('agent.thinking'),
      ev('tool.finished', { callId: 't3', tool: 'finish', costUsd: null, latencyMs: 0 }),
      ev('run.finished', {
        mode: 'agent',
        decision: 'hold',
        decidedBy: 'requirements_open',
        missing: ['sanctions_clear', 'vendor_verified'],
        reasons: [{ text: 'Only one accepted sanctions screen was obtained.', cites: ['c1', 'c2'] }],
      }),
      ev('run.record', {
        record: recordFixture({
          checks: [
            {
              id: 'c1', kind: 'registry', searchName: 'Northwind Meridian Components Ltd',
              screenProvider: '5298', screen: 'clear', answered: true, accepted: true,
              signals: [], costUsd: 0.02, step: {},
            },
            {
              id: 'c2', kind: 'vendor', searchName: 'Northwind Meridian Components Ltd',
              screenProvider: '4860', screen: 'unaccepted', answered: false, accepted: false,
              signals: [], costUsd: 0.01, step: {},
            },
          ],
          requirements: { sanctions_clear: 'open', legal_identity: 'met', vendor_verified: 'open' },
          question: null, personReply: null, draft: null,
          result: {
            decision: 'hold', decidedBy: 'requirements_open',
            missing: ['sanctions_clear', 'vendor_verified'],
            reasons: [{ text: 'Only one accepted sanctions screen was obtained.', cites: ['c1', 'c2'] }],
          },
        }),
      }),
    ]);
    await page.goto('/supplier-assurance');
    await startRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(
      page.getByRole('heading', { name: /Held\. We don’t have two sanctions screens\./i }),
    ).toBeVisible();
    await expect(result.getByText('1 of 2 clear', { exact: true })).toBeVisible();
    await expect(result.getByText('not bought', { exact: true })).toBeVisible();
    await expect(result.getByText('registered and active', { exact: true })).toBeVisible();
    await expect(page.getByText('screen not accepted', { exact: true })).toBeVisible();
    await expect(page.getByText('nothing bought', { exact: true })).toBeVisible();
    await expect(result.getByText('not accepted', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(
      page.getByText('Company registry: sanctions screen clear · registered and active', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Vendor check: screen not accepted · nothing bought', { exact: true }),
    ).toBeVisible();
  });

  test('dropped stream: no terminal event becomes a failed run', async ({ page }) => {
    seq = 0;
    await mockAgentRun(page, [
      ev('run.started', {
        requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
        budgetUsd: 0.05,
      }),
      ev('baseline', { decision: 'proceed' }),
      ev('agent.thinking'),
      ev('tool.started', {
        callId: 't1',
        action: {
          tool: 'check_registry',
          why: 'Settle legal identity of the payee in the corporate registry.',
          searchName: 'Northwind Meridian Components Ltd',
          screenProvider: '5298',
        },
      }),
    ]);
    await page.goto('/supplier-assurance');
    await startRun(page);
    await expect(
      page.getByRole('heading', { name: /The run didn’t finish\./i }),
    ).toBeVisible();
    await expect(
      page.getByText('The connection dropped before the run finished.'),
    ).toBeVisible();
    await expect(page.locator('svg[aria-label^="Decision:"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start over' })).toBeVisible();
  });

  test('401 returns to the code step with no stamp', async ({ page }) => {
    await page.route(AGENT_RUNS, (route) =>
      route.fulfill({ status: 401, json: { success: false, error: 'bad code' } }),
    );
    await page.goto('/supplier-assurance');
    await startRun(page);
    await expect(page.locator('#runner-api-key')).toBeVisible();
    await expect(page.getByText('bad code')).toBeVisible();
    await expect(page.locator('svg[aria-label^="Decision:"]')).toHaveCount(0);
  });

  test('1600x900: work panel stays inside the viewport, signature fits one line', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    const { stream1, stream2 } = holdEvents();
    await mockAgentRun(page, stream1, stream2);
    await page.goto('/supplier-assurance');
    await startRun(page);

    const panel = page.locator('[class*="workPanel"]');
    await expect(panel).toBeVisible();
    const viewportH = await page.evaluate(() => window.innerHeight);
    const pbox = await panel.boundingBox();
    expect(pbox).not.toBeNull();
    expect(pbox!.y + pbox!.height).toBeLessThanOrEqual(viewportH + 1);
    const newest = panel.locator('[class*="workItem"]').last();
    const newestBox = await newest.boundingBox();
    expect(newestBox).not.toBeNull();
    expect(newestBox!.y + newestBox!.height).toBeLessThanOrEqual(
      pbox!.y + pbox!.height + 1,
    );
    expect(newestBox!.y).toBeGreaterThanOrEqual(pbox!.y - 1);

    await page.getByRole('button', { name: 'We don’t have it' }).click();
    await expect(
      page.getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i }),
    ).toBeVisible();
    const stamp = await stampBox(page);
    const sig = await sigLineInfo(page);
    expect(sig).not.toBeNull();
    expect(sig!.lines).toBe(1);
    expect(sig!.right).toBeLessThanOrEqual(stamp!.x + 0.5);
  });

  test('1600x900 replay: panel fits with the draft card mid-run and after finish', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    const { stream1, stream2 } = holdEvents();
    const all = [...stream1, ...stream2];
    const draftIdx = all.findIndex(
      (event) => event.type === 'tool.finished' && event.tool === 'draft_request',
    );
    const timed = all.map((event, i) => ({
      ...event,
      at: i <= draftIdx ? i * 150 : draftIdx * 150 + 4000 + (i - draftIdx) * 150,
    }));
    await page.route(RECORDING, (route) =>
      route.fulfill({
        json: { recordedAt: '2026-12-29T17:42:52.294Z', events: timed },
      }),
    );
    await page.goto('/supplier-assurance');
    await page.getByRole('button', { name: 'Watch a recorded run' }).click();

    const panel = page.locator('[class*="workPanel"]');
    const checkPanelFits = async () => {
      const viewportH = await page.evaluate(() => window.innerHeight);
      const pbox = await panel.boundingBox();
      expect(pbox).not.toBeNull();
      expect(pbox!.y + pbox!.height).toBeLessThanOrEqual(viewportH + 1);
      const metrics = await page.evaluate(() => {
        const list = document.querySelector<HTMLElement>('[class*="workList"]')!;
        const items = [...document.querySelectorAll<HTMLElement>('[class*="workItem"]')];
        const lb = list.getBoundingClientRect();
        const last = items[items.length - 1].getBoundingClientRect();
        return {
          scrollTop: list.scrollTop,
          scrollHeight: list.scrollHeight,
          clientHeight: list.clientHeight,
          listBottom: lb.bottom,
          lastBottom: last.bottom,
          count: items.length,
          lastText: items[items.length - 1].textContent?.slice(0, 50),
        };
      });
      const newestBox = await panel.locator('[class*="workItem"]').last().boundingBox();
      expect(
        newestBox,
        JSON.stringify(metrics),
      ).not.toBeNull();
      expect(
        newestBox!.y + newestBox!.height,
        JSON.stringify(metrics),
      ).toBeLessThanOrEqual(pbox!.y + pbox!.height + 1);
      expect(newestBox!.y).toBeGreaterThanOrEqual(pbox!.y - 1);
    };

    await expect(page.getByText('Drafted a message to procurement')).toBeVisible({
      timeout: 30000,
    });
    await checkPanelFits();

    await expect(
      page.getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i }),
    ).toBeVisible({ timeout: 30000 });
    await checkPanelFits();
    const stamp = await stampBox(page);
    const sig = await sigLineInfo(page);
    expect(sig).not.toBeNull();
    expect(sig!.lines).toBe(1);
    expect(sig!.right).toBeLessThanOrEqual(stamp!.x + 0.5);
  });

  test('recorded replay shows badge and recorded answer, no live call', async ({ page }) => {
    let liveCalled = false;
    await page.route(AGENT_RUNS, (route) => {
      liveCalled = true;
      return route.fulfill({ status: 500, json: { success: false, error: 'should not run' } });
    });
    const { stream1, stream2 } = holdEvents();
    const all = [...stream1, ...stream2].map((event, i) => ({ ...event, at: i * 300 }));
    await page.route(RECORDING, (route) =>
      route.fulfill({
        json: { recordedAt: '2026-12-29T17:42:52.294Z', events: all },
      }),
    );
    await page.goto('/supplier-assurance');
    await page.getByRole('button', { name: 'Watch a recorded run' }).click();
    await expect(page.getByText('Recorded run · 2026-12-29')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i }),
    ).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByText('Procurement answered: We only have the name on the invoice.'),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: /Answer as/ })).toHaveCount(0);
    await page.locator('summary', { hasText: 'Why' }).click();
    await expect(page.getByText('their answer', { exact: true })).toBeVisible();
    await expect(page.getByText('your answer', { exact: true })).toHaveCount(0);
    expect(liveCalled).toBe(false);
  });

  test('mobile 390x844: no horizontal overflow before, paused, finished, back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { stream1, stream2 } = holdEvents();
    await mockAgentRun(page, stream1, stream2);
    await page.goto('/supplier-assurance');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    await startRun(page);
    await expect(page.getByRole('textbox', { name: /Answer as procurement/i })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'We don’t have it' }).click();
    await expect(
      page.getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i }),
    ).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    const mStamp = await stampBox(page);
    const mClear: ({ x: number; y: number; width: number; height: number } | null)[] = [];
    const mValueCount = await page.locator('[class*="check"] [class*="value"]').count();
    for (let i = 0; i < mValueCount; i += 1) {
      mClear.push(
        await page.locator('[class*="check"] [class*="value"]').nth(i).boundingBox(),
      );
    }
    for (const box of mClear) {
      expect(box).not.toBeNull();
      const mOverlap =
        mStamp!.x < box!.x + box!.width &&
        box!.x < mStamp!.x + mStamp!.width &&
        mStamp!.y < box!.y + box!.height &&
        box!.y < mStamp!.y + mStamp!.height;
      expect(mOverlap).toBe(false);
    }
    const mSig = await sigLineInfo(page);
    expect(mSig).not.toBeNull();
    expect(mSig!.lines).toBe(1);

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(page.getByText('How we decided')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('evidence page: exhibits, ledger disclosure, pilot form, no overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/supplier-assurance/evidence');
    await expect(page.getByText(/Verify the artifacts yourself/i)).toBeVisible();
    await expect(page.locator('#evidence')).toBeVisible();
    await expect(page.locator('#evaluate-workflow')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });
});
