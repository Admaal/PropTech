import Link from "next/link";
import { Icon } from "@/components/icons";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
}

export function PageHeader({
  title,
  subtitle,
  backHref,
  backLabel,
}: PageHeaderProps) {
  return (
    <div className="mb-8">
      {backHref && (
        <Link
          href={backHref}
          className="link mb-4 inline-flex min-h-8 items-center gap-1 text-sm"
        >
          <Icon name="left" />
          {backLabel ?? "Volver"}
        </Link>
      )}
      <h1 className="max-w-none text-2xl sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
    </div>
  );
}
