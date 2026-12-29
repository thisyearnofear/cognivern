"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Gift, Lock, ShieldCheck } from "lucide-react";
import { MOTION_SPRING } from "@/lib/motion-tokens";

/**
 * Band 5 — compact audience doors. Supplier Payment Assurance leads as the
 * primary commercial wedge; the sponsored-cohorts wedge and the procurement
 * rail serve different buyers, so each gets one compact card here and a full
 * landing of its own.
 */
export function AudienceDoors() {
  const reduceMotion = useReducedMotion();
  return (
    <section className="border-t border-border">
      <div className="max-w-5xl mx-auto px-6 py-14">
        <div className="grid gap-4 md:grid-cols-3">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            whileHover={reduceMotion ? undefined : { y: -2 }}
            transition={MOTION_SPRING.snappy}
            className="flex items-start gap-4 rounded-xl border border-primary/30 bg-primary/[0.04] p-5"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className="text-base font-semibold text-foreground"
                  style={{ fontFamily: "var(--font-space-grotesk)" }}
                >
                  Paying new suppliers?
                </h2>
                <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
                  Primary wedge
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                Bounded registry and sanctions evidence before funds leave.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <Link
                  href="/supplier-assurance"
                  className="inline-flex items-center text-sm font-medium text-primary hover:underline"
                >
                  Explore Supplier Assurance <ArrowRight className="h-3.5 w-3.5 ml-1" />
                </Link>
                <Link
                  href="/supplier-assurance/evidence#evaluate-workflow"
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Evaluate one workflow
                </Link>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            whileHover={reduceMotion ? undefined : { y: -2, transition: MOTION_SPRING.snappy }}
            transition={{ ...MOTION_SPRING.snappy, delay: 0.08 }}
            className="flex items-start gap-4 rounded-xl border border-border bg-card p-5"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <Gift size={20} />
            </div>
            <div className="min-w-0">
              <h2
                className="text-base font-semibold text-foreground"
                style={{ fontFamily: "var(--font-space-grotesk)" }}
              >
                Running a hackathon?
              </h2>
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                Metered inference keys at cost with verifiable sponsor receipts.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <Link
                  href="/sponsor"
                  className="inline-flex items-center text-sm font-medium text-primary hover:underline"
                >
                  Sponsor a cohort <ArrowRight className="h-3.5 w-3.5 ml-1" />
                </Link>
                <Link
                  href="/credits"
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Have a key? Check your credits
                </Link>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            whileHover={reduceMotion ? undefined : { y: -2, transition: MOTION_SPRING.snappy }}
            transition={{ ...MOTION_SPRING.snappy, delay: 0.16 }}
            className="flex items-start gap-4 rounded-xl border border-border bg-card p-5"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <Lock size={20} />
            </div>
            <div className="min-w-0">
              <h2
                className="text-base font-semibold text-foreground"
                style={{ fontFamily: "var(--font-space-grotesk)" }}
              >
                Procuring with agents?
              </h2>
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                Sealed-bid vendor selection on Canton with public outcome proofs.
              </p>
              <Link
                href="/procure"
                className="mt-2.5 inline-flex items-center text-sm font-medium text-primary hover:underline"
              >
                Procure with agents <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
