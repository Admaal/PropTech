"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavLinksProps {
  showAdminLink: boolean;
}

export function NavLinks({ showAdminLink }: NavLinksProps) {
  const pathname = usePathname();
  const links = [
    {
      href: "/dashboard",
      label: "Propiedades",
      current:
        pathname === "/dashboard" || pathname.startsWith("/properties/"),
    },
    {
      href: "/analyses",
      label: "Análisis",
      current: pathname === "/analyses",
    },
    ...(showAdminLink
      ? [{ href: "/admin", label: "Admin", current: pathname === "/admin" }]
      : []),
  ];

  return (
    <nav
      aria-label="Principal"
      className="order-last flex w-full gap-6 sm:order-none sm:w-auto sm:flex-1"
    >
      {links.map(({ href, label, current }) => (
        <Link
          key={href}
          href={href}
          aria-current={current ? "page" : undefined}
          className={`inline-flex min-h-11 items-center border-b-2 text-sm font-medium no-underline active:text-muted ${
            current
              ? "border-accent-2 text-ink"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
