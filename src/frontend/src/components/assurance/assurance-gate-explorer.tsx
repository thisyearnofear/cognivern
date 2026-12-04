"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { DecisionStamp } from "@/components/primitives/decision-stamp";
import { primeTactileSound, playStamp } from "@/lib/tactile-sound";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion-tokens";

type GateState = "absent" | "signed";

const GATE_STATES: Record<
  GateState,
  {
    label: string;
    decision: "held" | "approved";
    badge: string;
    summary: string;
    artifact: { href: string; label: string };
    tx: string;
    sha: string;
  }
> = {
  absent: {
    label: "Approval absent",
    decision: "held",
    badge: "hold / human approval absent",
    summary:
      "High-value Siemens release stopped automatically when operator approval was missing.",
    artifact: {
      href: "/evidence/diligence/monad-x402-supplier-payment-assurance.json",
      label: "Inspect control artifact",
    },
    tx: "0x2a3b848821cba8985f7085b3e518ff267ee3e0211e802240396defc3e47c0553",
    sha: "e7d72da89e981ab2d741e57307f6d6cb5911a59c31c14ebb0d5873c2ed467cc0",
  },
  signed: {
    label: "Approval signed",
    decision: "approved",
    badge: "proceed / eligible_not_executed",
    summary:
      "Distinct-payer x402 settlement released an eligible decision — still $0 supplier funds executed.",
    artifact: {
      href: "/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json",
      label: "Inspect approved artifact",
    },
    tx: "0x0f048e9e25f19a9c5924977d87047cc15e23ba31eb8ec052b091c27a843ee9bc",
    sha: "518a5611c0d17d39a477048c0176be9972190986b8637c6bf037f39c05613bfe",
  },
};

const PIPELINE_STEPS = [
  { step: "01", label: "Mandate" },
  { step: "02", label: "Evidence ($0.04)" },
  { step: "03", label: "Gate" },
  { step: "04", label: "Artifact" },
];

function shortHash(value: string): string {
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

/**
 * Interactive fail-closed assurance gate, backed 1:1 by the two published
 * Monad x402 testnet artifacts. Defaults to the control case (approval
 * absent → held) so the first thing a visitor sees is the gate refusing
 * release, not the happy path.
 */
export function AssuranceGateExplorer() {
  const [gate, setGate] = useState<GateState>("absent");
  const reduceMotion = useReducedMotion();
  const state = GATE_STATES[gate];
  const held = gate === "absent";
  const tone = held ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300";
  const toneBorder = held ? "border-amber-500/40" : "border-emerald-500/40";

  return (
    <section
      aria-label="Interactive fail-closed assurance gate"
      className="border-y border-border py-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">
          Interactive proof · Real Monad x402 artifacts
        </p>
        <SegmentedControl
          id="assurance-approval-gate"
          label="Operator approval"
          options={[
            { value: "absent", label: "Absent (fail-closed)" },
            { value: "signed", label: "Signed (eligible)" },
          ]}
          value={gate}
          onChange={(next) => {
            primeTactileSound();
            playStamp(next === "signed" ? "approved" : "held");
            setGate(next);
          }}
        />
      </div>

      {/* Pipeline rail: mandate → evidence → gate → artifact */}
      <div className="relative mt-6">
        <svg
          aria-hidden
          className="pointer-events-none absolute left-0 right-0 top-1/2 hidden h-px w-full sm:block"
          preserveAspectRatio="none"
          viewBox="0 0 100 1"
        >
          <motion.path
            d="M0 0.5 H100"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            className={held ? "text-amber-500/60" : "text-emerald-500/60"}
            initial={reduceMotion ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: MOTION_DURATION.flow, ease: MOTION_EASE.inOut }}
            key={gate}
          />
        </svg>
        <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PIPELINE_STEPS.map((s, i) => {
            const terminal = i === PIPELINE_STEPS.length - 1;
            return (
              <li
                key={s.step}
                className={`rounded-xl border bg-card px-3 py-2.5 ${
                  terminal ? toneBorder : "border-border"
                }`}
              >
                <span
                  className={`font-mono text-[11px] ${
                    terminal ? tone : "text-primary"
                  }`}
                >
                  {s.step}
                </span>
                <div
                  className={`mt-0.5 text-sm font-semibold ${
                    terminal ? tone : "text-foreground"
                  }`}
                >
                  {s.label}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Proof readout */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={gate}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          className="mt-5 rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <DecisionStamp decision={state.decision} />
            <div>
              <div className="text-sm font-semibold text-foreground">{state.label}</div>
              <span
                className={`font-mono text-xs ${tone}`}
                style={{ fontFamily: "var(--font-jetbrains-mono), monospace" }}
              >
                {state.badge}
              </span>
            </div>
            <p className="w-full text-sm text-muted-foreground sm:w-auto sm:flex-1">
              {state.summary}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="tabular-nums rounded-full border border-border bg-muted/40 px-2.5 py-1 text-muted-foreground">
              $0.001 x402 fee
            </span>
            <span className="tabular-nums rounded-full border border-border bg-muted/40 px-2.5 py-1 text-muted-foreground">
              $0 executed
            </span>
            <a
              href={`https://testnet.monadscan.com/tx/${state.tx}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 font-mono text-primary hover:underline"
              title={state.tx}
            >
              tx {shortHash(state.tx)}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            <a
              href={state.artifact.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 font-mono text-primary hover:underline"
              title={`SHA-256 ${state.sha}`}
            >
              {state.artifact.label}
              <ArrowUpRight className="h-3 w-3" aria-hidden />
            </a>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
