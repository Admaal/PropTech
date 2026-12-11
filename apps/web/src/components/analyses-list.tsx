"use client";

import Link from "next/link";
import type { DocumentAnalysisWithFilename } from "@proptech/shared";
import { RiskTag } from "@/components/risk-tag";

const statusLabels: Record<string, string> = {
  pending: "En cola",
  processing: "Procesando",
  completed: "Completado",
  failed: "Fallido",
};

const noData = <span className="text-muted">Sin dato</span>;

interface AnalysesListProps {
  analyses: DocumentAnalysisWithFilename[];
}

export function AnalysesList({ analyses }: AnalysesListProps) {
  if (analyses.length === 0) {
    return (
      <div className="notice">
        <p>
          Aún no hay análisis. Sube un PDF desde el detalle de una propiedad.
        </p>
        <Link href="/dashboard" className="link mt-3 inline-block font-extrabold">
          Ir al listado
        </Link>
      </div>
    );
  }

  return (
    <table className="sheet">
      <thead>
        <tr>
          <th scope="col">Documento</th>
          <th scope="col">Estado</th>
          <th scope="col">Riesgo</th>
          <th scope="col" className="num">Solvencia</th>
          <th scope="col" className="num">Duración</th>
          <th scope="col" className="num">Tokens</th>
        </tr>
      </thead>
      <tbody>
        {analyses.map((a) => {
          const label = a.filename ?? a.document_id.slice(0, 8);
          return (
            <tr key={a.id}>
              <td className="font-extrabold">
                {a.property_id ? (
                  <Link
                    href={`/properties/${a.property_id}#documentacion`}
                    className="link"
                    title="Ir al inmueble y su documentación"
                  >
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </td>
              <td data-label="Estado">{statusLabels[a.status]}</td>
              <td data-label="Riesgo">
                {a.risk_level ? <RiskTag risk={a.risk_level} /> : noData}
              </td>
              <td data-label="Solvencia" className="num">
                {a.solvency_score != null ? (
                  <span className="text-md font-extrabold">
                    {a.solvency_score}/100
                  </span>
                ) : (
                  noData
                )}
              </td>
              <td data-label="Duración" className="num">
                {a.duration_ms != null
                  ? `${(a.duration_ms / 1000).toFixed(1)} s`
                  : noData}
              </td>
              <td data-label="Tokens" className="num">
                {a.tokens_used ?? noData}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
