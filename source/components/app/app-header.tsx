"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/application/theme/theme-toggle";
import { cx } from "@/utils/cx";
import { BijlliLogo } from "./bijlli-logo";
import { useModel } from "./model-context";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/batch", label: "Generate CSVs" },
];

export function AppHeader() {
  const path = usePathname();
  const { health, healthError } = useModel();
  const headerRef = useRef<HTMLElement>(null);

  // Publishes the header's height so the docked chat panel can sit right below it.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-3 border-b border-separator-border bg-background-full/85 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring">
            <BijlliLogo />
          </Link>
          <nav className="flex items-center gap-1">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx(
                  "rounded-lg px-3 py-1.5 text-body-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                  path === n.href ? "bg-background-secondary-default text-text-primary" : "text-text-secondary hover:text-text-primary",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle appearance="segmented" size="small" />
        </div>
      </header>
      {(healthError || (health && !health.configured)) && (
        <div role="alert" className="border-b border-border-error-default bg-background-secondary-default px-4 py-2.5 sm:px-6">
          <p className="text-body-medium text-text-error-primary">
            {healthError
              ? "The server could not be reached."
              : `No API key is configured. Set ${health?.keyVar ?? "OPENROUTER_API_KEY"} in source/.env (or in the Vercel project settings) and restart the app.`}
          </p>
        </div>
      )}
    </>
  );
}
