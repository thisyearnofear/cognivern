import type { Metadata } from "next";
import Link from "next/link";
import { Fraunces } from "next/font/google";
import { SupplierAssuranceRunner } from "@/components/assurance/supplier-assurance-runner";
import { RecordSeal } from "@/components/primitives/record-seal";
import styles from "@/components/assurance/release-slip.module.css";

const BRAND_SEAL = "c29e55687960a534b91f2c0438c2b5b077604135c39bca3089536a126cd8b7d2";

const fraunces = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
});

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

export default function SupplierAssurancePage() {
  return (
    <div className={`${styles.desk} ${fraunces.variable} min-h-screen`}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <RecordSeal
            hash={BRAND_SEAL}
            strands={2}
            rings={2}
            className={styles.mark}
            title="Cognivern"
          />
          Cognivern
        </Link>
        <nav className={styles.headerNav}>
          <span className={styles.headerTag}>Sample case · no money moves</span>
          <Link href="/supplier-assurance/evidence">Evidence</Link>
        </nav>
      </header>

      <SupplierAssuranceRunner />

      <footer className={styles.footer}>
        <Link href="/supplier-assurance/evidence">Saved evidence and verification</Link>
        <Link href="/supplier-assurance/evidence#evaluate-workflow">
          Try this on your workflow
        </Link>
      </footer>
    </div>
  );
}
