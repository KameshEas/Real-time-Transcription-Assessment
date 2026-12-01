"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { cn } from "@/shared/lib/utils";

const LINKS = [
  { href: "/record", label: "Record" },
  { href: "/history", label: "History" },
];

function NavLinks({ path }: { path: string | null }) {
  return (
    <ul className="flex gap-4 text-sm">
      {LINKS.map((l) => {
        const current = path !== null && (path === l.href || path.startsWith(`${l.href}/`));
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={current ? "page" : undefined}
              className={cn("hover:text-foreground", current ? "font-medium text-foreground" : "text-muted-foreground")}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The pathname is runtime data under Cache Components, so only the active-link highlight waits for it. */
function ActiveNavLinks() {
  return <NavLinks path={usePathname()} />;
}

export function AppHeader() {
  return (
    <header className="border-b">
      <nav className="mx-auto flex max-w-4xl items-center gap-6 px-6 py-3" aria-label="Main">
        <Link href="/" className="font-semibold tracking-tight">
          Hinglish Live
        </Link>
        <Suspense fallback={<NavLinks path={null} />}>
          <ActiveNavLinks />
        </Suspense>
      </nav>
    </header>
  );
}
