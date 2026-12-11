import type { LatestAnalysisSummary } from "@proptech/shared";
import { RiskTag } from "@/components/risk-tag";

interface LatestAnalysisBadgeProps {
  analysis: LatestAnalysisSummary;
  className?: string;
}

export function LatestAnalysisBadge({
  analysis,
  className = "",
}: LatestAnalysisBadgeProps) {
  if (!analysis.risk_level && analysis.solvency_score == null) {
    return null;
  }

  return (
    <span
      className={`inline-flex flex-wrap items-center gap-x-3 text-sm ${className}`}
      title="Última evaluación IA de un candidato"
    >
      {analysis.risk_level && <RiskTag risk={analysis.risk_level} withPrefix />}
      {analysis.solvency_score != null && (
        <span className="font-extrabold">{analysis.solvency_score}/100</span>
      )}
    </span>
  );
}
