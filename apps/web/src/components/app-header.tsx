import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { Logo } from "@/components/logo";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";

interface AppHeaderProps {
  showAdminLink?: boolean;
}

export function AppHeader({ showAdminLink = false }: AppHeaderProps) {
  return (
    <header className="board">
      <a href="#contenido" className="skip">
        Saltar al contenido
      </a>
      <div className="wrap flex flex-wrap items-center gap-x-4 pt-3 sm:gap-x-10 sm:min-h-16 sm:py-2">
        <Link
          href="/dashboard"
          className="inline-flex items-center no-underline"
        >
          <Logo className="h-7 w-7" showWordmark />
        </Link>
        <NavLinks showAdminLink={showAdminLink} />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
