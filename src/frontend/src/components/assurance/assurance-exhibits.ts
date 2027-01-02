import type { DecisionStepStatus } from '../primitives/decision-ops';

export interface AssuranceExhibit {
  id: string;
  name: string;
  title: string;
  summary: string;
  status: DecisionStepStatus;
  statusLabel: string;
  decisionState: string;
  cost: string;
  artifact: string;
  sha: string;
  boundary: string;
  nextAction: string;
  stamp?: 'approved' | 'held' | 'denied';
}

export const ASSURANCE_EXHIBITS: AssuranceExhibit[] = [
  {
    id: 'control',
    name: 'Fail-closed control',
    title: 'Approval missing → release stopped',
    summary: 'The high-value Siemens release stayed held when operator approval was absent.',
    status: 'held',
    statusLabel: 'control case',
    decisionState: 'hold / human approval absent',
    cost: '$0.001 testnet x402',
    artifact: '/evidence/diligence/monad-x402-supplier-payment-assurance.json',
    sha: 'e7d72da89e981ab2d741e57307f6d6cb5911a59c31c14ebb0d5873c2ed467cc0',
    boundary: 'Incomplete authorization never becomes release eligibility.',
    nextAction: 'Obtain explicit operator approval, then rerun the gate; the payment stays held while approval is absent.',
    stamp: 'held',
  },
  {
    id: 'complete-chain',
    name: 'Fresh chain',
    title: 'Complete evidence → eligible, not executed',
    summary: 'Two specialist checks created a structurally sufficient Siemens chain for $0.04 testnet.',
    status: 'done',
    statusLabel: 'structurally sufficient',
    decisionState: 'evidence_complete_not_payment_authorized',
    cost: '$0.0400 testnet',
    artifact: '/evidence/diligence/siemens-fresh-evidence-chain-20261203.json',
    sha: '38c84b03d337ba4ed05ba2d53af03b16bdb852ce4812183eb0c26db81eaead6a',
    boundary: 'Evidence completeness is separated from payment authorization.',
    nextAction: 'Treat the chain as evidence-complete only; obtain payment authorization before any release.',
  },
  {
    id: 'approved-path',
    name: 'Approved path',
    title: 'Paid access → decision released',
    summary: 'A distinct payer settled $0.001 testnet USDC on Monad x402 for the richer artifact.',
    status: 'done',
    statusLabel: 'proceed path',
    decisionState: 'proceed / eligible_not_executed',
    cost: '$0.001 testnet x402',
    artifact: '/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json',
    sha: '518a5611c0d17d39a477048c0176be9972190986b8637c6bf037f39c05613bfe',
    boundary: 'The supplier payment itself remained unexecuted.',
    nextAction: 'An authorized operator may release through the payment rail; the artifact itself does not execute payment.',
    stamp: 'approved',
  },
  {
    id: 'model-matrix',
    name: 'Open-model matrix',
    title: 'Model alone → governed outcome',
    summary: 'Four fixed cases compare open-model answers with the evidence-and-policy decision.',
    status: 'done',
    statusLabel: 'model comparison',
    decisionState: 'Groq 4/4 correct · Qwen 3/4 correct',
    cost: '$0.0800 testnet + $0.0131 model meter',
    artifact: '/evidence/diligence/supplier-diligence-open-models.json',
    sha: '82909994c3aeab7580a7473eed84335ccd17a08bf47eca790ae1e89a1eea0f38',
    boundary: 'A small controlled comparison, not a benchmark claim.',
    nextAction: 'Use the matrix as evaluation evidence only; do not use a model-only answer as release authority.',
  },
];
