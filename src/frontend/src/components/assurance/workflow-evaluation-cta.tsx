"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, ChevronDown, ClipboardCopy, Download, FileSearch } from "lucide-react";
import { MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from "@/lib/motion-tokens";

const ROLES = [
  "Procurement",
  "Finance operations",
  "Compliance",
  "Agent platform",
] as const;

const WORKFLOWS = [
  "First supplier payment",
  "Vendor onboarding",
  "High-value wire release",
  "Autonomous agent spend",
] as const;

const ISSUE_URL = "https://github.com/thisyearnofear/cognivern/issues/new";

function OptionPills({
  id,
  legend,
  options,
  value,
  onChange,
}: {
  id: string;
  legend: string;
  options: readonly string[];
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-background/90">{legend}</legend>
      <div id={id} className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = option === value;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option)}
              className={`relative rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background ${
                selected
                  ? "border-background text-foreground"
                  : "border-background/40 text-background/90 hover:border-background/70 hover:text-background"
              }`}
            >
              {selected && (
                <motion.span
                  layoutId={`workflow-pill-${id}`}
                  transition={MOTION_SPRING.snappy}
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-background"
                />
              )}
              <span className="relative z-10">{option}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Design-partner intake: builds a structured evaluation brief from the
 * visitor's answers and routes it to a pre-filled GitHub issue, the
 * clipboard, or the downloadable one-pager. The framing stays honest —
 * this evaluates one workflow in shadow mode; it does not automate a
 * production payment.
 */
export function WorkflowEvaluationCta() {
  const [role, setRole] = useState<string>(ROLES[0]);
  const [workflow, setWorkflow] = useState<string>(WORKFLOWS[0]);
  const [surface, setSurface] = useState("");
  const [contact, setContact] = useState("");
  const [notes, setNotes] = useState("");
  const [copied, setCopied] = useState(false);

  const brief = useMemo(() => {
    const lines = [
      "## Supplier workflow evaluation request",
      "",
      `- Role: ${role}`,
      `- Workflow: ${workflow}`,
      `- Surface: ${surface.trim() || "not specified"}`,
      `- Contact: ${contact.trim() || "not specified"}`,
      "",
      "### Where it stalls today",
      notes.trim() || "not specified",
      "",
      "### Scope",
      "Shadow-mode workflow comparison against the public Supplier Payment",
      "Assurance artifact — no production payment automation required.",
      "Evidence and trust boundaries: /supplier-assurance.",
    ];
    return lines.join("\n");
  }, [role, workflow, surface, contact, notes]);

  const issueHref = useMemo(() => {
    const params = new URLSearchParams({
      title: `Design partner: ${workflow} (${role})`,
      body: brief,
      labels: "design-partner",
    });
    return `${ISSUE_URL}?${params.toString()}`;
  }, [brief, role, workflow]);

  const copyBrief = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-background/40 bg-background/10 px-3 py-1.5 text-sm text-background placeholder:text-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background";

  return (
    <div className="rounded-2xl border border-background/25 bg-background/[0.06] p-5">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.24em] text-background/90">
        <FileSearch className="h-4 w-4" aria-hidden />
        Evaluate one supplier workflow
      </div>
      <p className="mt-2 text-sm leading-relaxed text-background/90">
        Shadow-mode comparison against one workflow — no live payment
        automation required.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <OptionPills
          id="evaluate-role"
          legend="Your role"
          options={ROLES}
          value={role}
          onChange={setRole}
        />
        <OptionPills
          id="evaluate-workflow-kind"
          legend="Workflow to evaluate"
          options={WORKFLOWS}
          value={workflow}
          onChange={setWorkflow}
        />
        <div className="sm:col-span-2">
          <details className="group rounded-xl border border-background/25 bg-background/[0.04]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-3 text-left [&::-webkit-details-marker]:hidden">
              <span>
                <span className="block text-sm font-medium text-background">Add context (optional)</span>
                <span className="mt-0.5 block text-xs text-background/75">
                  Decision surface, contact and current review bottleneck
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-background/75 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="grid gap-4 border-t border-background/20 px-3.5 py-4 sm:grid-cols-2">
              <div>
                <label htmlFor="evaluate-surface" className="text-xs font-medium text-background/90">
                  Where the decision lives
                </label>
                <input
                  id="evaluate-surface"
                  type="text"
                  value={surface}
                  onChange={(e) => setSurface(e.target.value)}
                  placeholder="NetSuite, SAP, Stripe, Slack, or API"
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>
              <div>
                <label htmlFor="evaluate-contact" className="text-xs font-medium text-background/90">
                  Contact
                </label>
                <input
                  id="evaluate-contact"
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Work email or GitHub/X handle"
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="evaluate-notes" className="text-xs font-medium text-background/90">
                  What should we compare?
                </label>
                <textarea
                  id="evaluate-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Where does supplier release review stall or lack audit evidence today?"
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>
            </div>
          </details>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a
          href={issueHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-full bg-background px-5 py-2.5 text-sm font-medium text-foreground transition-transform hover:-translate-y-0.5"
        >
          Request shadow-mode evaluation
          <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
        <button
          type="button"
          onClick={() => void copyBrief()}
          className="inline-flex items-center justify-center gap-2 rounded-full border border-background/40 px-5 py-2.5 text-sm font-medium text-background transition-colors hover:bg-background/10"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={copied ? "copied" : "copy"}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
              className="inline-flex items-center gap-2"
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <ClipboardCopy className="h-4 w-4" aria-hidden />
              )}
              {copied ? "Copied brief" : "Copy evaluation brief"}
            </motion.span>
          </AnimatePresence>
        </button>
        <a
          href="/briefs/supplier-payment-assurance-brief.md"
          download
          className="inline-flex items-center gap-1.5 text-sm font-medium text-background/90 underline underline-offset-4 transition-colors hover:text-background"
        >
          <Download className="h-4 w-4" aria-hidden />
          Download one-page brief (.md)
        </a>
      </div>
      <p aria-live="polite" className="mt-2 h-4 text-xs text-background/90">
        {copied ? "Copied brief" : ""}
      </p>
    </div>
  );
}
