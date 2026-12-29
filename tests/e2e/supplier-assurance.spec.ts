import { test, expect, type Page } from '@playwright/test';

/**
 * Judge-runner presentation checks. Every run is intercepted with a typed
 * fixture — no real backend, token, wallet or payment is involved. The token
 * is an inert string only.
 */

const JUDGE_TOKEN = 'fixture-code-only';
const RUN_ROUTE = '**/api/telegraph/supplier-assurance/run';

function baseArtifact(overrides: Record<string, unknown> = {}) {
  return {
    artifactType: 'supplier_assurance_run',
    generatedAt: '2026-12-29T00:00:00.000Z',
    durationMs: 8634,
    evidenceHash: 'ab'.repeat(32),
    case: {
      id: 'unregistered-supplier',
      description: 'First payment to an unregistered synthetic supplier.',
      supplier: {
        name: 'Northwind Meridian Components Ltd',
        type: 'entity',
        country: 'XX',
        paymentUsd: 48000,
        paymentRail: 'SWIFT wire',
      },
      expectedDecision: 'hold',
      groundTruth: {
        source: 'fixture',
        assertion: 'synthetic supplier, no registry entry',
        checkedAt: '2026-12-01T00:00:00.000Z',
      },
    },
    execution: {
      specialistSpendCapUsd: 0.04,
      maxPerCompliantCallUsd: 0.02,
      canonicalCaseOnly: true,
      supplierPaymentExecuted: false,
    },
    evidence: {
      steps: [
        {
          step: 1,
          screenMinerId: 'fixture-screen-a',
          verdict: 'clear',
          status: 'held',
          blocked: false,
          reviewRequired: false,
          screeningRunId: 'run-screen-fixture-1',
          gateRunId: 'run-gate-fixture-1',
          parentRunId: 'run-parent-fixture-1',
          evidenceHash: 'ab'.repeat(32),
          parentResponseHash: 'cd'.repeat(32),
          costUsd: 0.02,
          latencyMs: 4210,
          parentPurchased: false,
          parentRiskSignals: [],
        },
      ],
      step2Expected: false,
      specialistSpendUsd: 0.02,
      escalations: [],
    },
    gate: {
      decision: 'hold',
      decidedBy: 'review_hold',
      reasons: ['incomplete_evidence_check:registry_lookup_not_found'],
    },
    comparison: {
      model: {
        label: 'groq',
        provider: 'groq',
        model: 'fixture-open-model',
        pricingConfigured: true,
      },
      modelAlone: {
        decision: 'proceed',
        correct: false,
        rationale: 'Model alone would release the payment.',
        costUsd: 0.0000771,
        latencyMs: 1900,
      },
      governed: {
        modelDecision: null,
        finalDecision: 'hold',
        decidedBy: 'review_hold',
        correct: true,
        rationale: null,
        costUsd: null,
      },
      decisionChanged: true,
      incorrectBaselineCorrected: true,
    },
    costAccounting: {
      specialistSpendUsd: 0.02,
      modelCostUsd: 0.0000771,
      totalMeasuredUsd: 0.0200771,
      modelCostCoverage: 'all_observed_model_calls_priced',
    },
    humanOversight: {
      reviewRequired: true,
      escalationRunIds: [],
      interpretation: 'Payment remains held for human review.',
    },
    boundaries: [
      'Proceed means release eligibility in this context, not payment authorisation.',
      'Specialist assertions are paid evidence inputs, not independent legal truth.',
    ],
    attestation: {
      signed: true,
      trustLevel: 'signed_cre_artifact_untrusted_signer',
      signer: 'ef'.repeat(32),
      hash: 'ab'.repeat(32),
    },
    ...overrides,
  };
}

async function mockRun(page: Page, body: Record<string, unknown>, status = 200) {
  await page.route(RUN_ROUTE, (route) => route.fulfill({ status, json: body }));
}

async function gotoRunner(page: Page) {
  await page.goto('/supplier-assurance');
  await page.locator('#judge-runner').scrollIntoViewIfNeeded();
  await page.locator('#runner-api-key').fill(JUDGE_TOKEN);
}


async function chooseCase(page: Page, label: string) {
  await page.locator('#judge-runner').getByText(label, { exact: true }).click();
}

async function chooseModel(page: Page, label: 'Groq' | 'Qwen') {
  await page.locator('#judge-runner').getByRole('button', { name: label, exact: true }).click();
}

async function submitRun(page: Page) {
  await page.getByRole('button', { name: /Run supplier assurance/i }).click();
  await expect(
    page.getByRole('region', { name: 'Supplier assurance result' }),
  ).toBeVisible();
}

test.describe('Supplier assurance runner', () => {
  test('desktop hold result renders decision, caveats and clears on case change', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockRun(page, { success: true, data: baseArtifact() });
    await gotoRunner(page);

    await expect(
      page.getByText('Synthetic supplier · $48,000 test case', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Northwind Meridian Components Ltd').first()).toBeVisible();

    await submitRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result).toBeFocused();

    await expect(result.getByText('Governed decision: hold')).toBeVisible();
    await expect(result.getByText('HELD', { exact: true })).toBeVisible();
    await expect(result.getByText('Human review required')).toBeVisible();
    await expect(result.getByText('No supplier payment executed')).toBeVisible();
    await expect(result.getByText('Model decision corrected')).toBeVisible();
    await expect(page.getByText('Evidence budget', { exact: true })).toBeVisible();
    await expect(result.getByText('Decision basis')).toBeVisible();
    await expect(result.getByText('Evidence basis')).toBeVisible();

    await expect(result.getByText('$48,000.00', { exact: true })).toBeVisible();
    await expect(result.getByText('SWIFT wire', { exact: true })).toBeVisible();

    await expect(result.getByText('Model alone', { exact: true })).toBeVisible();
    await expect(result.getByText('Cognivern governed')).toBeVisible();
    await expect(result.getByText('proceed', { exact: true })).toBeVisible();

    await expect(
      result.getByText('Supplier identity could not be confirmed.', { exact: false }),
    ).toBeVisible();
    await expect(result.getByText('registry lookup not found')).toBeVisible();

    await expect(result.getByText('review not required')).toHaveCount(0);
    await expect(result.getByText('Step flagged for review')).toBeVisible();

    await expect(
      result.getByText('Signed record. Signer trust has not been established.'),
    ).toBeVisible();

    await expect(result.getByText('Measured total')).toBeVisible();
    await expect(result.getByText('$0.0201', { exact: false })).toBeVisible();

    await expect(
      result.getByText('The workflow stopped after the first check. No second check was requested.'),
    ).toBeVisible();

    await result.getByText('Inspect artifact JSON').click();
    await expect(
      result.getByRole('button', { name: 'supplier assurance artifact' }),
    ).toBeVisible();

    await chooseCase(page, 'Listed entity');
    await expect(result).toHaveCount(0);
  });

  test('mobile baseline hold renders honestly with incomplete model pricing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = baseArtifact({
      comparison: {
        model: { label: 'qwen', provider: 'qwen', model: 'fixture-qwen', pricingConfigured: false },
        modelAlone: {
          decision: 'hold',
          correct: true,
          rationale: 'Model alone also holds.',
          costUsd: null,
          latencyMs: 2400,
        },
        governed: {
          modelDecision: 'hold',
          finalDecision: 'hold',
          decidedBy: 'review_hold',
          correct: true,
          rationale: 'Held by policy.',
          costUsd: null,
          latencyMs: 2400,
        },
        decisionChanged: false,
        incorrectBaselineCorrected: false,
      },
      costAccounting: {
        specialistSpendUsd: 0.02,
        modelCostUsd: 0,
        totalMeasuredUsd: 0.02,
        modelCostCoverage: 'incomplete',
      },
    });
    await mockRun(page, { success: true, data: fixture });
    await gotoRunner(page);
    await chooseModel(page, 'Qwen');
    await submitRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result.getByText('Model decision corrected')).toHaveCount(0);
    await expect(result.getByText('Model meter').locator('..')).toContainText('Incomplete');
    await expect(result.getByText('Known subtotal')).toBeVisible();
    await expect(
      result.getByText('Some model costs are unknown. The subtotal includes only recorded charges.'),
    ).toBeVisible();
    await expect(result.getByText('Measured total')).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await chooseModel(page, 'Groq');
    await expect(result).toHaveCount(0);
  });

  test('unsigned proceed shows eligible badge and unsigned record, no review claims', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const original = baseArtifact();
    const data = {
      ...original,
      case: {
        ...original.case,
        id: 'registered-clear',
        supplier: { ...original.case.supplier, name: 'Siemens Aktiengesellschaft' },
        expectedDecision: 'proceed',
      },
      gate: null,
      evidence: {
        ...original.evidence,
        step2Expected: true,
        steps: [1, 2].map((step) => ({
          ...original.evidence.steps[0],
          step,
          status: 'completed',
          parentPurchased: true,
        })),
      },
      comparison: {
        ...original.comparison,
        governed: {
          ...original.comparison.governed,
          finalDecision: 'proceed',
          modelDecision: 'proceed',
          decidedBy: 'model_with_evidence',
        },
        decisionChanged: false,
        incorrectBaselineCorrected: false,
      },
      humanOversight: {
        reviewRequired: false,
        escalationRunIds: [],
        interpretation: 'Eligible only.',
      },
      attestation: {
        signed: false,
        trustLevel: 'unsigned_hash_linked_evidence',
        signer: null,
        hash: 'ab'.repeat(32),
      },
    };
    await mockRun(page, { success: true, data });
    await gotoRunner(page);
    await chooseCase(page, 'Registered clear supplier');
    await submitRun(page);
    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result.getByText('Eligible, not executed')).toBeVisible();
    await expect(result.getByText(/^Unsigned record/)).toBeVisible();
    await expect(result.getByText(/^Signed record/)).toHaveCount(0);
    await expect(result.getByText('Human review required')).toHaveCount(0);
    await expect(result.getByText(/Supplier identity could not be confirmed/)).toHaveCount(0);
  });

  test('landing leads with the decision and discloses technical detail progressively', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/supplier-assurance');

    await expect(
      page.getByRole('heading', {
        name: 'No sanctions warning. No verified supplier. Would you release $48,000?',
      }),
    ).toBeVisible();
    await expect(page.getByText('Controlled supplier case')).toBeVisible();
    await expect(page.getByText('supplier identity unconfirmed').first()).toBeVisible();
    await expect(page.getByText('$0 moved')).toBeVisible();

    const positions = await page.evaluate(() => ({
      runner: document.querySelector('#judge-runner')?.getBoundingClientRect().top ?? 0,
      evidence: document.querySelector('#evidence')?.getBoundingClientRect().top ?? 0,
    }));
    expect(positions.runner).toBeGreaterThan(0);
    expect(positions.runner).toBeLessThan(positions.evidence);

    await expect(
      page.getByRole('heading', { name: 'Approval missing → release stopped' }),
    ).toBeVisible();
    await page.locator('#evidence').getByText('Inspect artifact JSON').click();
    await expect(page.getByRole('tree', { name: 'Fail-closed control' })).toBeVisible();

    await expect(page.locator('table')).toBeHidden();
    await page.getByText('Verify the artifacts yourself').click();
    await expect(page.locator('table')).toBeVisible();
    await expect(page.getByText('Open-model matrix')).toBeVisible();

    await expect(page.locator('#evaluate-surface')).toBeHidden();
    await page.getByText('Add context (optional)').click();
    await expect(page.locator('#evaluate-surface')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('failed run shows saved-examples fallback, not a result', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockRun(page, { success: false, error: 'unauthorized' }, 401);
    await gotoRunner(page);
    await page.getByRole('button', { name: /Run supplier assurance/i }).click();

    await expect(page.getByText('unauthorized')).toBeVisible();
    await expect(page.getByText('View saved examples (not a live result)')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Supplier assurance result' }),
    ).toHaveCount(0);
  });
});
