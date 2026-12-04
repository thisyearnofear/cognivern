"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftIcon } from "lucide-react";
import {
  SidebarProvider,
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { DemoBanner } from "@/components/layout/demo-banner";
import { SignInPrompt } from "@/components/layout/sign-in-prompt";
import { CommandPalette } from "@/components/layout/command-palette";
import { ErrorBoundary } from "@/components/error-boundary";
import { PageTransition } from "@/components/ui/page-transition";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { WelcomeOverlay } from "@/components/ui/welcome-overlay";
import { useDemoSimulator } from "@/hooks/use-demo-simulator";

function DemoSimulator() {
  useDemoSimulator();
  return null;
}

function MobileMenuButton({ isOsPage }: { isOsPage: boolean }) {
  const { toggleSidebar } = useSidebar();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={toggleSidebar}
      aria-label="Toggle sidebar navigation"
      className={
        isOsPage
          ? "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          : "text-muted-foreground"
      }
    >
      <PanelLeftIcon className="h-4 w-4" aria-hidden />
      <span className="text-xs font-medium">Menu</span>
    </Button>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isOsPage = pathname === "/os";

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="flex flex-col">
        <header
          className={`flex items-center justify-between gap-2 border-b border-border px-4 py-2 md:hidden ${isOsPage ? "border-transparent bg-[#0a0a0a]" : ""}`}
        >
          <div className="flex items-center gap-1">
            <MobileMenuButton isOsPage={isOsPage} />
            <Link
              href="/"
              className={`ml-2 text-sm font-semibold ${isOsPage ? "text-zinc-200" : "text-foreground"}`}
            >
              Cognivern
            </Link>
          </div>
          {isOsPage ? null : (
            <nav className="flex items-center gap-4 text-xs font-medium text-muted-foreground" aria-label="Quick links">
              <Link href="/supplier-assurance" className="transition-colors hover:text-foreground">
                Assurance
              </Link>
              <Link
                href="/verify?report=supplier-diligence"
                className="transition-colors hover:text-foreground"
              >
                Verify
              </Link>
            </nav>
          )}
        </header>
        {isOsPage ? null : <SignInPrompt />}
        {isOsPage ? null : <DemoBanner />}
        {isOsPage ? null : <DemoSimulator />}
        <main
          className={`flex-1 overflow-auto ${isOsPage ? "p-0" : "app-surface p-4 md:p-6"}`}
        >
          <Breadcrumb />
          <WelcomeOverlay />
          <ErrorBoundary>
            <PageTransition routeKey={pathname}>
              {children}
            </PageTransition>
          </ErrorBoundary>
        </main>
      </SidebarInset>
      <CommandPalette />
    </SidebarProvider>
  );
}
