import type { SVGProps } from "react";

interface LogoProps extends SVGProps<SVGSVGElement> {
  showWordmark?: boolean;
}

export function Logo({ showWordmark = false, className, ...props }: LogoProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={className ?? "h-8 w-8"}
        {...props}
      >
        <rect width="32" height="32" className="fill-accent" />
        <path
          d="M16 6.5 6.5 13.25V25h7v-7.25h5V25h7V13.25L16 6.5Z"
          className="fill-accent-ink"
        />
        <circle cx="23.25" cy="9.25" r="2.35" className="fill-accent-ink" />
      </svg>
      {showWordmark && (
        <span className="text-lg font-extrabold tracking-display">PropTech</span>
      )}
    </span>
  );
}
