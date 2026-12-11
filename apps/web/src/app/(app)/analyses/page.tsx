import { fetchAnalyses } from "@/lib/api";
import { requireAuth } from "@/lib/auth-server";
import { PageHeader } from "@/components/page-header";
import { AnalysesList } from "@/components/analyses-list";
import { alertErrorClasses } from "@/lib/ui-styles";

export default async function AnalysesPage() {
  const { accessToken } = await requireAuth();

  let analyses: Awaited<ReturnType<typeof fetchAnalyses>> = [];
  let error: string | null = null;

  try {
    analyses = await fetchAnalyses(accessToken);
  } catch (e) {
    error = e instanceof Error ? e.message : "Error desconocido";
  }

  return (
    <>
      <PageHeader
        title="Historial de análisis"
        subtitle="Documentos procesados por IA (Gemini vía MCP)"
        backHref="/dashboard"
        backLabel="Volver a propiedades"
      />
      {error ? (
        <div className={alertErrorClasses} role="alert">
          {error}
        </div>
      ) : (
        <AnalysesList analyses={analyses} />
      )}
    </>
  );
}
