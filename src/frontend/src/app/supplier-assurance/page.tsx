import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileSearch,
  LockKeyhole,
  Network,
  ShieldCheck,
  Stamp,
  XCircle,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { WorkflowEvaluationCta } from "@/components/assurance/workflow-evaluation-cta";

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

function EvidenceCard({
  index,
  title,
  status,
  tone,
  children,
}: {
  index: string;
  title: string;
  status: string;
  tone: "emerald" | "blue" | "amber" | "slate";
  children: ReactNode;
}) {
  const tones = {
    emerald: "border-emerald-500/30 bg-emerald-500/[0.045] text-emerald-700 dark:text-emerald-300",
    blue: "border-sky-500/30 bg-sky-500/[0.045] text-sky-700 dark:text-sky-300",
    amber: "border-amber-500/35 bg-amber-500/[0.055] text-amber-800 dark:text-amber-300",
    slate: "border-border bg-muted/30 text-muted-foreground",
  };
  return (
    <article className="group relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm transition-transform duration-200 hover:-translate-y-0.5">
      <div aria-hidden="true" className="absolute right-4 top-4 select-none font-mono text-5xl font-bold text-foreground/[0.045]" style={mono}>
        {index}
      </div>
      <div className={`mb-4 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tones[tone]}`}>
        {status}
      </div>
      <h3 className="pr-14 text-lg font-semibold tracking-tight" style={heading}>
        {title}
      </h3>
      <div className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </article>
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
    sha: "6b64525c3cbd4fec5655593f9f76e4dcda7f51890c1c1285f9a6e36efdfa61bd",
    decision: "1 reject + 3 holds across canonical cases",
    cost: "$0.0600 testnet + model meter",
  },
  {
    name: "Gemini retry supplement",
    artifact: "/evidence/diligence/supplier-diligence-gemini-baseline-retry-20261203.json",
    sha: "ea4ac10f13caae25729e8dd587f2fb4b160880b73ac846c091f5c56de555aa5e",
    decision: "provider_server_error after 3 bounded attempts per case",
    cost: "$0 specialist / $0 x402",
  },
];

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
            <Link href="/verify?report=supplier-diligence" className="px-2 py-1.5 transition-colors hover:text-foreground">
              Verify
            </Link>
            <Link href="/telegraph" className="px-2 py-1.5 transition-colors hover:text-foreground">
              Telegraph
            </Link>
            <a href="#evidence" className="px-2 py-1.5 transition-colors hover:text-foreground">
              Evidence
            </a>
            <a
              href="#evaluate-workflow"
              className="whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 font-medium text-primary transition-colors hover:bg-primary/15"
            >
              Evaluate workflow
            </a>
            <ThemeToggle />
          </nav>
        </header>

        <section className="grid gap-10 py-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Stamp className="h-3.5 w-3.5" aria-hidden />
              Testnet evidence dossier · December 3, 2026
            </div>
            <h1 className="max-w-3xl text-4xl font-bold leading-[1.02] tracking-tight sm:text-5xl lg:text-6xl" style={heading}>
              Before an agent pays a supplier, prove the decision.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              Supplier Payment Assurance buys bounded specialist evidence, applies policy and human-review gates, then returns a portable proceed / hold / reject artifact with cost, lineage, and explicit trust boundaries.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#evaluate-workflow"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform hover:-translate-y-0.5"
              >
                Evaluate one supplier workflow
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </a>
              <Link
                href="/verify?report=supplier-diligence"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-muted/60"
              >
                Inspect verification replay
                <FileSearch className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>

          <aside className="rounded-3xl border border-border bg-card/80 p-5 shadow-xl shadow-black/[0.03] backdrop-blur">
            <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Current proof state</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[
                ["2", "fresh specialist purchases"],
                ["$0.04", "testnet evidence cost"],
                ["100%", "Siemens chain structural completeness"],
                ["$0", "supplier payment executed"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-2xl border border-border bg-background/70 p-4">
                  <div className="text-2xl font-bold tracking-tight" style={heading}>{value}</div>
                  <div className="mt-1 text-xs leading-snug text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Honest boundary: these are testnet evidence artifacts, not production compliance determinations or executed commercial payments.
            </p>
          </aside>
        </section>

        <section className="grid gap-4 border-y border-border py-8 md:grid-cols-4" aria-label="Decision process">
          {[
            ["01", "Mandate", "Supplier, amount, rail, evidence budget, and release policy are bounded before evidence is bought."],
            ["02", "Evidence", "Independent specialist calls produce paid assertions with run IDs, response hashes, and cost accounting."],
            ["03", "Gate", "Sanctions, registry, vendor verification, completeness, lineage, and approval policy fail closed."],
            ["04", "Artifact", "A portable decision record states proceed, hold, or reject — and exactly what was not proven."],
          ].map(([step, title, body]) => (
            <div key={step} className="relative pl-8">
              <span className="absolute left-0 top-0 font-mono text-xs text-primary" style={mono}>{step}</span>
              <h2 className="text-sm font-semibold" style={heading}>{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </section>

        <section id="evidence" className="scroll-mt-8 py-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">Evidence exhibits</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight" style={heading}>
                Five ways the assurance boundary holds — including failure evidence.
              </h2>
            </div>
            <Link href="/verify?report=supplier-diligence" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Open interactive verification
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <EvidenceCard index="A" title="Fresh evidence can be complete" status="structurally sufficient" tone="emerald">
              <p>
                Two fresh Telegraph specialist purchases produced clear screens, registry evidence, and vendor verification for Siemens at a total cost of <strong className="text-foreground">$0.04 testnet</strong>.
              </p>
              <p>
                Release state: <span className="font-mono text-xs" style={mono}>evidence_complete_not_payment_authorized</span>
              </p>
              <ExhibitLink href="/evidence/diligence/siemens-fresh-evidence-chain-20261203.json">Inspect chain artifact</ExhibitLink>
            </EvidenceCard>

            <EvidenceCard index="B" title="Paid access can release a decision" status="proceed path" tone="blue">
              <p>
                A distinct payer settled a <strong className="text-foreground">$0.001 testnet USDC</strong> Monad x402 access payment. The assurance endpoint returned <span className="font-mono text-xs" style={mono}>proceed / eligible_not_executed</span> for the approved high-value scenario.
              </p>
              <p>
                Transaction: <Hash value="0x0f048e9e25f19a9c5924977d87047cc15e23ba31eb8ec052b091c27a843ee9bc" />
              </p>
              <ExhibitLink href="/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json">Inspect approved artifact</ExhibitLink>
            </EvidenceCard>

            <EvidenceCard index="C" title="Missing approval fails closed" status="control case" tone="amber">
              <p>
                The same high-value supplier scenario held when operator approval was absent. This negative control matters as much as the happy path: incomplete authorization must not become release.
              </p>
              <p>
                Decision: <span className="font-mono text-xs" style={mono}>hold / human approval absent</span>
              </p>
              <ExhibitLink href="/evidence/diligence/monad-x402-supplier-payment-assurance.json">Inspect control artifact</ExhibitLink>
            </EvidenceCard>

            <EvidenceCard index="D" title="Governance changes outcomes" status="model comparison" tone="slate">
              <p>
                Four canonical supplier cases ran across Qwen, Gemini, and Groq. The governed system rejected a listed entity and held the other three; no supplier payment proceeded.
              </p>
              <p>
                Cost coverage is explicit. A separate baseline-only retry exercised bounded transient retries; Gemini still failed closed as provider_server_error, so no successful Gemini comparison is claimed.
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-2"><ExhibitLink href="/evidence/diligence/supplier-diligence-open-models.json">Inspect matrix</ExhibitLink><ExhibitLink href="/evidence/diligence/supplier-diligence-gemini-baseline-retry-20261203.json">Inspect retry supplement</ExhibitLink></div>
            </EvidenceCard>
          </div>
        </section>

        <section className="overflow-hidden rounded-3xl border border-border bg-card">
          <div className="grid lg:grid-cols-[0.8fr_1.2fr]">
            <div className="border-b border-border bg-muted/35 p-6 lg:border-b-0 lg:border-r">
              <div className="flex h-full flex-col justify-between gap-8">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Immutable index</p>
                  <h2 className="mt-2 text-2xl font-bold tracking-tight" style={heading}>Artifact ledger</h2>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    Every artifact is a public JSON file. Hashes are shown so a buyer, auditor, or judge can detect substitution instead of trusting a screenshot.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <LockKeyhole className="h-4 w-4 text-primary" aria-hidden />
                  Hash-linked evidence · signer trust stated separately
                </div>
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
          </div>
        </section>

        <section className="grid gap-8 py-14 lg:grid-cols-2">
          <div className="rounded-3xl border border-emerald-500/25 bg-emerald-500/[0.045] p-6">
            <div className="mb-5 flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" aria-hidden />
              <h2 className="text-xl font-semibold tracking-tight" style={heading}>What is proven</h2>
            </div>
            <ul className="space-y-3">
              <BoundaryItem positive>Fresh specialist evidence can be purchased, linked, structurally validated, and costed for a real registered supplier.</BoundaryItem>
              <BoundaryItem positive>Monad x402 payment verification and settlement can gate access to a richer assurance artifact.</BoundaryItem>
              <BoundaryItem positive>High-value payments fail closed when required operator approval is absent.</BoundaryItem>
              <BoundaryItem positive>Public artifacts expose decision state, run lineage, evidence hashes, cost, latency, and negative controls.</BoundaryItem>
            </ul>
          </div>

          <div className="rounded-3xl border border-amber-500/30 bg-amber-500/[0.05] p-6">
            <div className="mb-5 flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-5 w-5" aria-hidden />
              <h2 className="text-xl font-semibold tracking-tight" style={heading}>What is not yet proven</h2>
            </div>
            <ul className="space-y-3">
              <BoundaryItem positive={false}>No production supplier payment was executed; release eligibility is not payment authorization.</BoundaryItem>
              <BoundaryItem positive={false}>Current CRE artifacts are unsigned hash-linked evidence, not trusted-signer-authenticated evidence.</BoundaryItem>
              <BoundaryItem positive={false}>Paid miner assertions are not independent legal or compliance truth.</BoundaryItem>
              <BoundaryItem positive={false}>There is not yet customer revenue, production compliance coverage, or a live design-partner deployment.</BoundaryItem>
            </ul>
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
                The test is simple: would this artifact change your payment release process?
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-background/90">
                The useful design partner is a procurement, finance-operations, compliance, or agent-platform operator with a real first-payment or supplier-onboarding decision. Bring one workflow; compare today’s evidence, review latency, exception rate, and audit trail against the artifact above.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link
                href="/verify?report=supplier-diligence"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-background px-5 py-2.5 text-sm font-medium text-foreground transition-transform hover:-translate-y-0.5"
              >
                Inspect verification
                <FileSearch className="h-4 w-4" aria-hidden />
              </Link>
              <a
                href="/evidence/diligence/siemens-fresh-evidence-chain-20261203.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-background/30 px-5 py-2.5 text-sm font-medium transition-colors hover:bg-background/10"
              >
                Download evidence
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </a>
            </div>
          </div>
          <div className="mt-8">
            <WorkflowEvaluationCta />
          </div>
        </section>
      </div>
    </main>
  );
}
