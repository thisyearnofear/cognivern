import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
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
import { EvidenceCaseExplorer } from "@/components/assurance/evidence-case-explorer";
import { ASSURANCE_EXHIBITS } from "@/components/assurance/assurance-exhibits";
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

function BoundaryItem({ positive, children }: { positive: boolean; children: ReactNode }) {
  const Icon = positive ? CheckCircle2 : XCircle;
  return (
    <li className="flex gap-3">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${
          positive
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-amber-600 dark:text-amber-400"
        }`}
        aria-hidden
      />
      <span className="text-sm leading-relaxed text-muted-foreground">{children}</span>
    </li>
  );
}

const heroFacts = [
  { label: "Sanctions screening", value: "clear", tone: "text-emerald-700 dark:text-emerald-300" },
  { label: "Supplier identity", value: "supplier identity unconfirmed", tone: "text-amber-800 dark:text-amber-300" },
  { label: "Model recommendation", value: "proceed · can vary", tone: "text-muted-foreground" },
  { label: "Governed decision", value: "held for human review", tone: "text-amber-800 dark:text-amber-300" },
  { label: "Supplier payment", value: "$0 moved", tone: "text-foreground" },
] as const;

export default function SupplierAssurancePage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="hero-glow pointer-events-none fixed inset-0" aria-hidden />
      <div className="landing-grid pointer-events-none fixed inset-0 opacity-90" aria-hidden />

      <div className="relative mx-auto max-w-7xl px-6 py-8 sm:px-8 lg:px-10">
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

        <section className="grid gap-10 py-12 lg:grid-cols-[1.02fr_0.98fr] lg:items-center">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Synthetic supplier · testnet evidence · no payment execution
            </div>
            <h1 className="max-w-3xl text-4xl font-bold leading-[1.04] tracking-tight sm:text-5xl" style={heading}>
              No sanctions warning. No verified supplier. Would you release $48,000?
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              Cognivern compares the model’s answer with evidence and release authority, then records where the payment decision stops.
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

            <div className="mt-4 rounded-2xl border border-border bg-background/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    First payment request
                  </div>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    Northwind Meridian Components Ltd
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">Synthetic supplier · Hong Kong</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-xl font-semibold text-foreground" style={mono}>$48,000</div>
                  <div className="text-xs text-muted-foreground">SWIFT wire</div>
                </div>
              </div>
            </div>

            <dl className="mt-3 divide-y divide-border rounded-2xl border border-border bg-background/70">
              {heroFacts.map((fact) => (
                <div key={fact.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <dt className="text-muted-foreground">{fact.label}</dt>
                  <dd className={`text-right text-xs font-medium ${fact.tone}`}>{fact.value}</dd>
                </div>
              ))}
            </dl>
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
                Choose an outcome. The artifact, cost, hash and trust boundary stay attached to it.
              </p>
            </div>
            <Link href="/verify?report=supplier-diligence-open-models" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Open interactive verification
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <EvidenceCaseExplorer />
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
                {ASSURANCE_EXHIBITS.map((exhibit) => (
                  <tr key={exhibit.sha} className="border-b border-border last:border-b-0">
                    <td className="px-5 py-4 align-top">
                      <ExhibitLink href={exhibit.artifact}>{exhibit.name}</ExhibitLink>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <span className="font-mono text-xs" style={mono}>{exhibit.decisionState}</span>
                    </td>
                    <td className="px-5 py-4 align-top text-muted-foreground">{exhibit.cost}</td>
                    <td className="px-5 py-4 align-top"><Hash value={exhibit.sha} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-6 border-t border-border px-5 py-5 md:grid-cols-2">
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
        </DisclosureSection>

        <section id="evaluate-workflow" className="my-14 scroll-mt-8 rounded-3xl border border-border bg-foreground px-6 py-8 text-background sm:px-8">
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
