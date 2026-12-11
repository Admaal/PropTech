import type { RiskLevel } from "@proptech/shared";

const riskLabels: Record<RiskLevel, string> = {
  low: "Bajo",
  medium: "Medio",
  high: "Alto",
};

const swatchClasses: Record<RiskLevel, string> = {
  low: "swatch--low",
  medium: "swatch--medium",
  high: "swatch--high",
};

interface RiskTagProps {
  risk: RiskLevel;
  /** Antepone «Riesgo» cuando el contexto no lo dice ya. */
  withPrefix?: boolean;
}

export function RiskTag({ risk, withPrefix = false }: RiskTagProps) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className={`swatch ${swatchClasses[risk]}`} aria-hidden="true" />
      <span>{withPrefix ? `Riesgo ${riskLabels[risk].toLowerCase()}` : riskLabels[risk]}</span>
    </span>
  );
}
