import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  FileSearch,
  LockKeyhole,
  Network,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { WorkflowEvaluationCta } from "@/components/assurance/workflow-evaluation-cta";
import { AssuranceGateExplorer } from "@/components/assurance/assurance-gate-explorer";
import { SupplierAssuranceRunner } from "@/components/assurance/supplier-assurance-runner";
import { DisclosureSection } from "@/components/ui/disclosure-section";

export const metadata: Metadata = {
  title: "Supplier Payment Assurance — Cognivern",
  description:
    "Evidence-backed proceed, hold, and reject decisions before an agent pays a supplier. Fresh testnet evidence, cost accounting, lineage, and explicit trust boundaries.",
  openGraph: {
    title: "Supplier Payment Assurance — Cognivern",
    description:
      "Before an agent pays a supplier, Cognivern buys bounded evidence, applies policy, and returns an auditable decision artifact.",
  },
};

const mono = { fontFamily: "var(--font-jetbrains-mono), monospace" };
const heading = { fontFamily: "var(--font-space-grotesk), sans-serif" };

function ExhibitLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-primary underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary"
    >
      {children}
      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
    </a>
  );
}

function Hash({ value }: { value: string }) {
  return (
    <span className="font-mono text-[11px] text-muted-foreground" style={mono} title={value}>
      {value.slice(0, 10)}…{value.slice(-8)}
    </span>
  );
}

function EvidenceDisclosure({
  index,
  title,
  summary,
  status,
  tone,
  defaultOpen = false,
  children,
}: {
  index: string;
  title: string;
  summary: string;
  status: string;
  tone: "emerald" | "blue" | "amber" | "slate";
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const tones = {
    emerald: "border-emerald-500/30 bg-emerald-500/[0.045] text-emerald-700 dark:text-emerald-300",
    blue: "border-sky-500/30 bg-sky-500/[0.045] text-sky-700 dark:text-sky-300",
    amber: "border-amber-500/35 bg-amber-500/[0.055] text-amber-800 dark:text-amber-300",
    slate: "border-border bg-muted/30 text-muted-foreground",
  };
  return (
    <details
      className="group rounded-2xl border border-border bg-card shadow-sm transition-colors open:border-primary/25"
      open={defaultOpen}
    >
      <summary className="cursor-pointer list-none p-5 text-left [&::-webkit-details-marker]:hidden">
        <span className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tones[tone]}`}>
              {status}
            </span>
            <span className="mt-3 block pr-4 text-lg font-semibold tracking-tight text-foreground" style={heading}>
              {title}
            </span>
            <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">
              {summary}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-2">
            <span aria-hidden="true" className="select-none font-mono text-4xl font-bold text-foreground/[0.055]" style={mono}>
              {index}
            </span>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-border px-5 py-4 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </details>
  );
}

function BoundaryItem({ positive, children }: { positive: boolean; children: ReactNode }) {
  const Icon = positive ? CheckCircle2 : XCircle;
  return (
    <li className="flex gap-3">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${positive ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`} aria-hidden />
      <span className="text-sm leading-relaxed text-muted-foreground">{children}</span>
    </li>
  );
}

const exhibits = [
  {
    name: "Fresh chain",
    artifact: "/evidence/diligence/siemens-fresh-evidence-chain-20261203.json",
    sha: "38c84b03d337ba4ed05ba2d53af03b16bdb852ce4812183eb0c26db81eaead6a",
    decision: "evidence_complete_not_payment_authorized",
    cost: "$0.0400 testnet",
  },
  {
    name: "Approved path",
    artifact: "/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json",
    sha: "518a5611c0d17d39a477048c0176be9972190986b8637c6bf037f39c05613bfe",
    decision: "proceed / eligible_not_executed",
    cost: "$0.001 testnet x402",
  },
  {
    name: "Fail-closed control",
    artifact: "/evidence/diligence/monad-x402-supplier-payment-assurance.json",
    sha: "e7d72da89e981ab2d741e57307f6d6cb5911a59c31c14ebb0d5873c2ed467cc0",
    decision: "hold / human approval absent",
    cost: "$0.001 testnet x402",
  },
  {
    name: "Open-model matrix",
    artifact: "/evidence/diligence/supplier-diligence-open-models.json",
    sha: "82909994c3aeab7580a7473eed84335ccd17a08bf47eca790ae1e89a1eea0f38",
    decision: "Groq 4/4 correct; listed entity rejected, ambiguous cases held",
    cost: "$0.0800 testnet + $0.0131 model meter",
  },
];

const heroDecisionSteps = [
  {
    label: "Payment request",
    value: "Northwind Meridian · $48,000 SWIFT",
    tone: "border-border bg-background/70 text-foreground",
    dot: "border-primary/40 bg-primary/15 text-primary",
  },
  {
    label: "Evidence check",
    value: "supplier identity unconfirmed",
    tone: "border-amber-500/35 bg-amber-500/[0.06] text-amber-800 dark:text-amber-200",
    dot: "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  {
    label: "Governed decision",
    value: "held for human review",
    tone: "border-amber-500/35 bg-amber-500/[0.06] text-amber-800 dark:text-amber-200",
    dot: "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  {
    label: "Supplier payment",
    value: "$0 moved",
    tone: "border-border bg-background/70 text-foreground",
    dot: "border-border bg-muted text-muted-foreground",
  },
] as const;

export default function SupplierAssurancePage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.35] dark:opacity-[0.18]"
        style={{
          backgroundImage:
            "linear-gradient(to right, color-mix(in oklch, currentColor 5%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklch, currentColor 5%, transparent) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-6 py-8 sm:px-8 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-lg font-semibold tracking-tight" style={heading}>
              Cognivern
            </span>
          </Link>
          <nav className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" aria-label="Evidence navigation">
            <a href="#judge-runner" className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 font-medium text-primary transition-colors hover:bg-primary/15">
              Run demo
            </a>
            <a href="#evidence" className="hidden px-2 py-1.5 transition-colors hover:text-foreground sm:inline">
              Evidence
            </a>
            <Link href="/verify?report=supplier-diligence-open-models" className="hidden px-2 py-1.5 transition-colors hover:text-foreground md:inline">
              Verify
            </Link>
            <Link href="/telegraph" className="hidden px-2 py-1.5 transition-colors hover:text-foreground md:inline">
              Telegraph
            </Link>
            <a href="#evaluate-workflow" className="hidden px-2 py-1.5 transition-colors hover:text-foreground sm:inline">
              Pilot
            </a>
            <ThemeToggle />
          </nav>
        </header>

        <section className="grid gap-10 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Synthetic supplier · testnet evidence · no payment execution
            </div>
            <h1 className="max-w-3xl text-4xl font-bold leading-[1.04] tracking-tight sm:text-5xl" style={heading}>
              No sanctions warning. No verified supplier. Would you release $48,000?
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              Cognivern compares the model’s answer with the evidence and the finance team’s release rules, then records the decision in an artifact a reviewer can verify.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#judge-runner"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform hover:-translate-y-0.5"
              >
                Run the controlled case
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </a>
              <a
                href="#evidence"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted/60"
              >
                Inspect the evidence
                <FileSearch className="h-4 w-4" aria-hidden />
              </a>
            </div>
          </div>

          <aside className="rounded-3xl border border-border bg-card/85 p-5 shadow-xl shadow-black/[0.03] backdrop-blur" aria-label="Controlled supplier decision example">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">
                Controlled supplier case
              </p>
              <span className="rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                illustrative outcome
              </span>
            </div>
            <ol className="mt-5 space-y-3">
              {heroDecisionSteps.map((step, index) => (
                <li
                  key={step.label}
                  className="motion-enter relative"
                  style={{ animationDelay: `${120 + index * 90}ms` }}
                >
                  {index < heroDecisionSteps.length - 1 && (
                    <span aria-hidden className="absolute bottom-[-13px] left-[13px] top-8 w-px bg-border" />
                  )}
                  <div className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${step.tone}`}>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold ${step.dot}`} style={mono}>
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.16em] opacity-75">
                        {step.label}
                      </span>
                      <span className="mt-0.5 block truncate text-sm font-semibold">
                        {step.value}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              The model recommendation can vary. Evidence completeness and finance authority decide release eligibility.
            </p>
          </aside>
        </section>

        <SupplierAssuranceRunner />

        <AssuranceGateExplorer />

        <section id="evidence" className="scroll-mt-8 py-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">Evidence exhibits</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight" style={heading}>
                See when release stops — and when it can proceed.
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Open one outcome to inspect the artifact behind it. Hashes, transaction references and raw JSON stay one layer down.
              </p>
            </div>
            <Link href="/verify?report=supplier-diligence-open-models" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Open interactive verification
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <div className="grid items-start gap-4 md:grid-cols-2">
            <EvidenceDisclosure
              index="C"
              title="Approval missing → release stopped"
              summary="The high-value Siemens release stayed held when operator approval was absent."
              status="control case"
              tone="amber"
              defaultOpen
            >
              <p>
                Incomplete authorization never becomes release eligibility. This is the fail-closed control behind the interactive gate above.
              </p>
              <p>
                <span className="font-mono text-xs" style={mono}>hold / human approval absent</span>
              </p>
              <ExhibitLink href="/evidence/diligence/monad-x402-supplier-payment-assurance.json">Inspect control artifact</ExhibitLink>
            </EvidenceDisclosure>

            <EvidenceDisclosure
              index="A"
              title="Complete evidence → eligible, not executed"
              summary="Two specialist checks created a structurally sufficient Siemens chain for $0.04 testnet."
              status="structurally sufficient"
              tone="emerald"
            >
              <p>
                Evidence completeness is separated from payment authorization: the chain can be sufficient without moving supplier funds.
              </p>
              <p>
                <span className="font-mono text-xs" style={mono}>evidence_complete_not_payment_authorized</span>
              </p>
              <ExhibitLink href="/evidence/diligence/siemens-fresh-evidence-chain-20261203.json">Inspect chain artifact</ExhibitLink>
            </EvidenceDisclosure>

            <EvidenceDisclosure
              index="B"
              title="Paid access → decision released"
              summary="A distinct payer settled $0.001 testnet USDC on Monad x402 for the richer artifact."
              status="proceed path"
              tone="blue"
            >
              <p>
                The assurance endpoint returned an eligible proceed. The supplier payment itself remained unexecuted.
              </p>
              <p>
                <span className="font-mono text-xs" style={mono}>proceed / eligible_not_executed</span> · tx <Hash value="0x0f048e9e25f19a9c5924977d87047cc15e23ba31eb8ec052b091c27a843ee9bc" />
              </p>
              <ExhibitLink href="/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json">Inspect approved artifact</ExhibitLink>
            </EvidenceDisclosure>

            <EvidenceDisclosure
              index="D"
              title="Model alone → governed outcome"
              summary="Four fixed cases compare open-model answers with the evidence-and-policy decision."
              status="model comparison"
              tone="slate"
            >
              <p>
                Groq reached the expected decision in all four fixed cases; governance still rejected the listed entity and held ambiguous cases. This is a small controlled comparison, not a benchmark claim.
              </p>
              <p>
                <span className="font-mono text-xs" style={mono}>Groq 4/4 correct · Qwen 3/4 correct</span> · evidence-hash and model-cost coverage recorded.
              </p>
              <ExhibitLink href="/evidence/diligence/supplier-diligence-open-models.json">Inspect matrix</ExhibitLink>
            </EvidenceDisclosure>
          </div>
        </section>

        <DisclosureSection
          title="Verify the artifacts yourself"
          description="Public JSON, SHA-256 hashes, cost, lineage and signer state for independent inspection."
          className="border-border"
        >
          <div className="border-b border-border px-5 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <LockKeyhole className="h-4 w-4 text-primary" aria-hidden />
              Hash-linked evidence · signer trust stated separately
            </div>
          </div>
          <div
            className="overflow-x-auto p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            tabIndex={0}
            role="region"
            aria-label="Artifact ledger"
          >
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Artifact</th>
                  <th className="px-5 py-3 font-medium">Decision state</th>
                  <th className="px-5 py-3 font-medium">Cost</th>
                  <th className="px-5 py-3 font-medium">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {exhibits.map((exhibit) => (
                  <tr key={exhibit.sha} className="border-b border-border last:border-b-0">
                    <td className="px-5 py-4 align-top">
                      <ExhibitLink href={exhibit.artifact}>{exhibit.name}</ExhibitLink>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <span className="font-mono text-xs" style={mono}>{exhibit.decision}</span>
                    </td>
                    <td className="px-5 py-4 align-top text-muted-foreground">{exhibit.cost}</td>
                    <td className="px-5 py-4 align-top"><Hash value={exhibit.sha} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DisclosureSection>

        <section className="py-14">
          <div className="rounded-3xl border border-border bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">Verification boundaries</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight" style={heading}>
                  Evidence you can check — limits you should know.
                </h2>
              </div>
              <span className="rounded-full border border-amber-500/35 bg-amber-500/[0.06] px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                Testnet evidence · no commercial payment
              </span>
            </div>
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <ul className="space-y-3">
                <BoundaryItem positive><strong className="font-medium text-foreground">Purchased evidence</strong> is linked, validated and costed.</BoundaryItem>
                <BoundaryItem positive><strong className="font-medium text-foreground">Fail-closed release</strong> stops when operator approval is absent.</BoundaryItem>
                <BoundaryItem positive><strong className="font-medium text-foreground">Public artifacts</strong> expose lineage, hashes, cost and negative controls.</BoundaryItem>
              </ul>
              <ul className="space-y-3">
                <BoundaryItem positive={false}><strong className="font-medium text-foreground">Eligibility is not execution</strong> — no supplier payment moved.</BoundaryItem>
                <BoundaryItem positive={false}><strong className="font-medium text-foreground">Hashes are not signer trust</strong> or independent legal truth.</BoundaryItem>
                <BoundaryItem positive={false}><strong className="font-medium text-foreground">Testnet evidence is not production proof</strong> of compliance coverage or customer revenue.</BoundaryItem>
              </ul>
            </div>
          </div>
        </section>

        <section id="evaluate-workflow" className="mb-14 scroll-mt-8 rounded-3xl border border-border bg-foreground px-6 py-8 text-background sm:px-8">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.24em] text-background/90">
                <Network className="h-4 w-4" aria-hidden />
                Design-partner validation
              </div>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl" style={heading}>
                Would this artifact change your payment release process?
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-background/90">
                Bring one onboarding or first-payment workflow; compare today’s review trail against the artifact above.
              </p>
            </div>
            <Link
              href="/verify?report=supplier-diligence-open-models"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-background px-5 py-2.5 text-sm font-medium text-foreground transition-transform hover:-translate-y-0.5"
            >
              Inspect verification
              <FileSearch className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="mt-8">
            <WorkflowEvaluationCta />
          </div>
        </section>
      </div>
    </main>
  );
}
