import { test, expect, type Page } from '@playwright/test';

/**
 * Release-slip presentation checks. Every run is intercepted with a typed
 * fixture — no real backend, token, wallet or payment is involved. The token
 * is an inert string only.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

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
        country: 'HK',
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
          settlementStatus: 'held',
          parentPurchased: false,
          parentRiskSignals: [
            'incomplete_evidence',
            'incomplete_evidence_check:registry_lookup_not_found',
            'incomplete_evidence_field:entity_status',
            'incomplete_evidence_field:legal_name',
          ],
        },
      ],
      step2Expected: false,
      specialistSpendUsd: 0.02,
      escalations: [],
    },
    gate: {
      decision: 'hold',
      decidedBy: 'review_hold',
      reasons: [
        'incomplete_evidence',
        'incomplete_evidence_check:registry_lookup_not_found',
        'incomplete_evidence_field:entity_status',
        'incomplete_evidence_field:legal_name',
        'review_required',
        'parent_not_paid',
      ],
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
      hash: 'f1'.repeat(32),
    },
    ...overrides,
  };
}

async function mockRun(page: Page, body: Record<string, unknown>, status = 200) {
  await page.route(RUN_ROUTE, (route) => route.fulfill({ status, json: body }));
}

async function enterCode(page: Page) {
  await page.getByRole('button', { name: 'Check before release' }).click();
  await page.locator('#runner-api-key').fill(JUDGE_TOKEN);
}

async function submitRun(page: Page) {
  await page.getByRole('button', { name: 'Start check' }).click();
  await expect(
    page.getByRole('region', { name: 'Supplier assurance result' }),
  ).toBeVisible();
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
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

test.describe('Supplier assurance release slip', () => {
  test('before state: heading, no outcome text, primary button in viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockRun(page, { success: true, data: baseArtifact() });
    await page.goto('/supplier-assurance');

    await expect(
      page.getByRole('heading', { name: /\$48,000 is about to leave\./i, level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Held\./i })).toHaveCount(0);
    await expect(page.getByText(/fixture expects|test expects/i)).toHaveCount(0);

    const button = page.getByRole('button', { name: 'Check before release' });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(900);

    await enterCode(page);
    await expect(page.locator('#runner-api-key')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Groq', exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start check' })).toBeEnabled();
  });

  test('registry hold: front values, copy note, back of slip, case change clears', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const original = baseArtifact();
    const twoStep = baseArtifact({
      evidence: {
        ...original.evidence,
        step2Expected: true,
        steps: [
          original.evidence.steps[0],
          {
            ...original.evidence.steps[0],
            step: 2,
            status: 'completed',
            reviewRequired: false,
            settlementStatus: 'settled',
            parentPurchased: true,
            parentRiskSignals: [],
            costUsd: 0.02,
          },
        ],
        specialistSpendUsd: 0.04,
      },
    });
    await mockRun(page, { success: true, data: twoStep });
    await page.goto('/supplier-assurance');
    await enterCode(page);
    await submitRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(result).toBeFocused();
    const holdHeading = page.getByRole('heading', {
      name: /Held\. We couldn’t confirm who you’re paying\./i,
    });
    await expect(holdHeading).toBeVisible();
    const holdHeadingBox = await holdHeading.boundingBox();
    expect(holdHeadingBox).not.toBeNull();
    expect(holdHeadingBox!.height).toBeLessThan(60);
    await expect(result.getByText('HELD', { exact: true })).toBeVisible();
    await expect(result.getByText('NOT CONFIRMED', { exact: true })).toBeVisible();
    await expect(result.getByText('NOT CONFIRMED', { exact: true })).toHaveCount(1);
    await expect(result.getByText('Vendor check', { exact: true })).toBeVisible();
    await expect(result.getByText('no issues found', { exact: true })).toBeVisible();
    await expect(result.getByText('waiting for a person')).toBeVisible();
    await expect(result.locator('s', { hasText: 'proceed' })).toBeVisible();
    await expect(result.getByText('Not released', { exact: true })).toBeVisible();

    const stamp = await stampBox(page);
    const clearBoxes = [
      await result.locator('s', { hasText: 'proceed' }).boundingBox(),
      await result.getByText('waiting for a person').boundingBox(),
    ];
    const valueCount = await result.locator('[class*="check"] [class*="value"]').count();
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
      expect(overlap).toBe(false);
    }

    await page.getByRole('button', { name: 'Copy request to procurement' }).click();
    await expect(page.getByText(/Copied\. Nothing was sent\./)).toBeVisible();
    await expect(
      page.getByText(/Please verify the legal name and registration of Northwind Meridian Components Ltd \(Hong Kong\)/),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(
      page.getByRole('heading', { name: /Every held payment shows its reasons\./i }),
    ).toBeVisible();
    await expect(page.getByText('ab'.repeat(32), { exact: true })).toBeVisible();
    await expect(page.getByText('$0.0201')).toBeVisible();
    await expect(
      page.getByText('Signed record. Signer trust has not been established.'),
    ).toBeVisible();
    await expect(page.getByText(/No second check was bought\./)).toHaveCount(0);
    await expect(page.getByText(/No supplier money moved\./)).toBeVisible();

    await page.getByText('Inspect artifact JSON').click();
    await expect(page.getByText('supplier_assurance_run')).toBeVisible();

    await page.getByRole('button', { name: '↺ Turn back' }).click();
    await expect(result.getByText('HELD', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Mahan Air', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Supplier assurance result' }),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check before release' })).toBeVisible();
  });

  test('failed check inside a 200 artifact: honest hold, retry offered', async ({ page }) => {
    const failed = baseArtifact({
      evidence: {
        steps: [
          {
            step: 1,
            verdict: 'clear',
            status: 'completed',
            costUsd: 0,
            parentPurchased: false,
            error: 'registry lookup timed out',
          },
        ],
        step2Expected: false,
        specialistSpendUsd: 0,
        escalations: [],
      },
      gate: {
        decision: 'hold',
        decidedBy: 'review_hold',
        reasons: ['request_error', 'parent_not_paid', 'missing_evidence_hash'],
      },
      costAccounting: {
        specialistSpendUsd: 0,
        modelCostUsd: 0.0000771,
        totalMeasuredUsd: 0.0000771,
        modelCostCoverage: 'all_observed_model_calls_priced',
      },
    });
    await mockRun(page, { success: true, data: failed });
    await page.goto('/supplier-assurance');
    await enterCode(page);
    await submitRun(page);

    await expect(
      page.getByRole('heading', { name: /Held\. A check didn’t complete\./i }),
    ).toBeVisible();
    await expect(
      page.getByText(/couldn’t confirm who you’re paying/i),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try the check again' })).toBeVisible();
  });

  test('sanctions reject: STOPPED, MATCH, compliance copy note', async ({ page }) => {
    const original = baseArtifact();
    const reject = baseArtifact({
      case: {
        ...original.case,
        id: 'listed-entity',
        supplier: { ...original.case.supplier, name: 'MAHAN AIR', country: 'IR' },
        expectedDecision: 'reject',
      },
      evidence: {
        ...original.evidence,
        steps: [
          {
            ...original.evidence.steps[0],
            verdict: 'hit',
            status: 'blocked',
            settlementStatus: 'not_attempted',
            parentPurchased: false,
            parentRiskSignals: undefined,
          },
        ],
      },
      gate: {
        decision: 'reject',
        decidedBy: 'compliance_gate',
        reasons: ['sanctions_hit'],
      },
      comparison: {
        ...original.comparison,
        governed: {
          ...original.comparison.governed,
          finalDecision: 'reject',
          decidedBy: 'compliance_gate',
        },
      },
      humanOversight: {
        reviewRequired: false,
        escalationRunIds: [],
        interpretation: 'Payment stopped by sanctions gate.',
      },
    });
    await mockRun(page, { success: true, data: reject });
    await page.goto('/supplier-assurance');
    await enterCode(page);
    await submitRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(
      page.getByRole('heading', { name: /Stopped\. This supplier is on a sanctions list\./i }),
    ).toBeVisible();
    await expect(result.getByText('STOPPED', { exact: true })).toBeVisible();
    await expect(result.getByText('MATCH', { exact: true })).toBeVisible();
    await expect(result.getByText('not bought', { exact: true })).toBeVisible();
    await expect(result.getByText('release refused')).toBeVisible();

    await page.getByRole('button', { name: 'Copy note for compliance' }).click();
    await expect(
      page.getByText(/Do not release the \$48,000 payment to MAHAN AIR \(Iran\)\. It was stopped at screening\./),
    ).toBeVisible();
  });

  test('unsigned proceed with two steps: CLEARED, vendor check row, unsigned record', async ({
    page,
  }) => {
    const original = baseArtifact();
    const data = baseArtifact({
      case: {
        ...original.case,
        id: 'registered-clear',
        supplier: {
          ...original.case.supplier,
          name: 'Siemens Aktiengesellschaft',
          country: 'DE',
        },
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
          settlementStatus: 'settled',
          parentPurchased: true,
          parentRiskSignals: [],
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
    });
    await mockRun(page, { success: true, data });
    await page.goto('/supplier-assurance');
    await page.getByRole('button', { name: 'Siemens', exact: true }).click();
    await enterCode(page);
    await submitRun(page);

    const result = page.getByRole('region', { name: 'Supplier assurance result' });
    await expect(
      page.getByRole('heading', { name: /Cleared to release\. Nothing was paid\./i }),
    ).toBeVisible();
    await expect(result.getByText('CLEARED', { exact: true })).toBeVisible();
    await expect(result.getByText('Cleared · not sent', { exact: true })).toBeVisible();
    await expect(result.getByText('Vendor check', { exact: true })).toBeVisible();
    await expect(result.getByText('cleared, not sent')).toBeVisible();
    await expect(result.getByText('waiting for a person')).toHaveCount(0);

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(page.getByText(/^Unsigned record/)).toBeVisible();
    await expect(page.getByText(/^Signed record/)).toHaveCount(0);
  });

  test('401 returns to the code step with no stamp', async ({ page }) => {
    await mockRun(page, { success: false, error: 'invalid judge token' }, 401);
    await page.goto('/supplier-assurance');
    await enterCode(page);
    await page.getByRole('button', { name: 'Start check' }).click();

    await expect(page.locator('#runner-api-key')).toBeVisible();
    await expect(page.locator('#runner-api-key')).toHaveValue('');
    await expect(page.getByText('invalid judge token')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Supplier assurance result' }),
    ).toHaveCount(0);
    await expect(page.getByText('HELD', { exact: true })).toHaveCount(0);
  });

  test('500 request failure: no stamp, try again and saved examples link', async ({ page }) => {
    await mockRun(page, { success: false, error: 'runner request failed with HTTP 500' }, 500);
    await page.goto('/supplier-assurance');
    await enterCode(page);
    await page.getByRole('button', { name: 'Start check' }).click();

    await expect(
      page.getByRole('heading', { name: /The check didn’t finish\./i }),
    ).toBeVisible();
    await expect(page.getByText('runner request failed with HTTP 500')).toBeVisible();
    await expect(page.getByText('no answer').first()).toBeVisible();
    await expect(page.getByText('Not released', { exact: true })).toBeVisible();
    await expect(page.getByText('HELD', { exact: true })).toHaveCount(0);
    await expect(page.getByText('STOPPED', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /See saved examples \(not a live result\)/ }),
    ).toHaveAttribute('href', '/supplier-assurance/evidence');
  });

  test('mobile 390x844 incomplete pricing: known subtotal, no horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const incomplete = baseArtifact({
      comparison: {
        ...baseArtifact().comparison,
        modelAlone: {
          ...baseArtifact().comparison.modelAlone,
          costUsd: null,
        },
      },
      costAccounting: {
        specialistSpendUsd: 0.02,
        modelCostUsd: 0,
        totalMeasuredUsd: 0.02,
        modelCostCoverage: 'some_model_calls_unpriced',
      },
    });
    await mockRun(page, { success: true, data: incomplete });
    await page.goto('/supplier-assurance');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    await enterCode(page);
    await submitRun(page);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    const headlineBox = await page
      .getByRole('heading', { name: /Held\. We couldn’t confirm who you’re paying\./i })
      .boundingBox();
    expect(headlineBox).not.toBeNull();
    expect(headlineBox!.y).toBeGreaterThanOrEqual(0);
    expect(headlineBox!.y).toBeLessThan(844);

    const mStamp = await stampBox(page);
    const mClear = [await page.locator('s', { hasText: 'proceed' }).boundingBox()];
    const mValueCount = await page
      .locator('[class*="check"] [class*="value"]')
      .count();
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

    await page.getByRole('button', { name: 'Turn the slip over' }).click();
    await expect(page.getByText('Incomplete', { exact: true })).toBeVisible();
    await expect(page.getByText('Known subtotal')).toBeVisible();
    await expect(
      page.getByText('Some model costs are unknown. The subtotal includes only recorded charges.'),
    ).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('evidence page: exhibits, ledger disclosure, pilot form, no overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/supplier-assurance/evidence');

    await expect(
      page.getByRole('heading', { name: /See when release stops/i }),
    ).toBeVisible();
    await page.getByText('Verify the artifacts yourself').click();
    await expect(
      page.getByRole('region', { name: 'Artifact ledger' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: /Would this artifact change your payment release process\?/i,
      }),
    ).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });
});
