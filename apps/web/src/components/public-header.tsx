import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

/** Barra de las páginas sin sesión: portada y login. */
export function PublicHeader() {
  return (
    <header className="board">
      <a href="#contenido" className="skip">
        Saltar al contenido
      </a>
      <div className="wrap flex min-h-16 items-center justify-between">
        <Link href="/" className="inline-flex items-center no-underline">
          <Logo className="h-7 w-7" showWordmark />
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
