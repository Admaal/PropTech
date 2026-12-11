"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  deleteAdminAnalysis,
  deleteAdminProperty,
} from "@/lib/api";
import { alertErrorClasses, btnDangerClasses } from "@/lib/ui-styles";

interface Organization {
  id: string;
  name: string;
}

interface PropertyRow {
  id: string;
  title: string;
  address: string;
  city: string;
}

interface AnalysisRow {
  id: string;
  filename: string | null;
  status: string;
  created_at: string;
  document_id: string;
  storage_path: string | null;
}

function mapAnalysisRows(
  rows: {
    id: string;
    status: string;
    created_at: string;
    document_id: string;
    documents:
      | { filename: string; storage_path: string }
      | { filename: string; storage_path: string }[]
      | null;
  }[],
): AnalysisRow[] {
  return rows.map((row) => {
    const doc = row.documents;
    const d = Array.isArray(doc) ? doc[0] : doc;
    return {
      id: row.id,
      status: row.status,
      created_at: row.created_at,
      document_id: row.document_id,
      filename: d?.filename ?? null,
      storage_path: d?.storage_path ?? null,
    };
  });
}

export function AdminPanel() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [orgId, setOrgId] = useState("");
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function loadOrgData(selectedOrgId: string) {
    if (!selectedOrgId) return;
    const supabase = createClient();
    setError(null);

    const [propsRes, analysesRes] = await Promise.all([
      supabase
        .from("properties")
        .select("id, title, address, city")
        .eq("organization_id", selectedOrgId)
        .order("title"),
      supabase
        .from("document_analyses")
        .select(
          "id, status, created_at, document_id, documents(filename, storage_path)",
        )
        .eq("organization_id", selectedOrgId)
        .order("created_at", { ascending: false }),
    ]);

    if (propsRes.error) {
      setError(propsRes.error.message);
      return;
    }
    if (analysesRes.error) {
      setError(analysesRes.error.message);
      return;
    }

    setProperties(propsRes.data ?? []);
    setAnalyses(mapAnalysisRows(analysesRes.data ?? []));
  }

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from("organizations")
        .select("id, name")
        .order("name");

      if (cancelled) return;
      if (err) {
        setError(err.message);
        return;
      }

      setOrgs(data ?? []);
      if (data?.length) {
        setOrgId((prev) => prev || data[0]!.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;

    void (async () => {
      const supabase = createClient();
      setError(null);

      const [propsRes, analysesRes] = await Promise.all([
        supabase
          .from("properties")
          .select("id, title, address, city")
          .eq("organization_id", orgId)
          .order("title"),
        supabase
          .from("document_analyses")
          .select(
            "id, status, created_at, document_id, documents(filename, storage_path)",
          )
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false }),
      ]);

      if (cancelled) return;
      if (propsRes.error) {
        setError(propsRes.error.message);
        return;
      }
      if (analysesRes.error) {
        setError(analysesRes.error.message);
        return;
      }

      setProperties(propsRes.data ?? []);
      setAnalyses(mapAnalysisRows(analysesRes.data ?? []));
    })();

    return () => {
      cancelled = true;
    };
  }, [orgId]);

  async function deleteProperty(propertyId: string) {
    if (!confirm("¿Eliminar este inmueble y sus documentos asociados?")) return;
    setBusy(propertyId);
    const supabase = createClient();
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session) {
      setBusy(null);
      setError("Sesión no disponible");
      return;
    }
    try {
      await deleteAdminProperty(data.session.access_token, propertyId);
      await loadOrgData(orgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAnalysis(analysis: AnalysisRow) {
    if (!confirm("¿Eliminar este análisis y su documento PDF?")) return;
    setBusy(analysis.id);
    const supabase = createClient();
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session) {
      setBusy(null);
      setError("Sesión no disponible");
      return;
    }
    try {
      await deleteAdminAnalysis(data.session.access_token, analysis.id);
      await loadOrgData(orgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-12">
      <div className="max-w-md">
        <label htmlFor="org" className="field-label">
          Organización
        </label>
        <select
          id="org"
          value={orgId}
          onChange={(e) => setOrgId(e.target.value)}
          className="field"
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className={alertErrorClasses} role="alert">
          {error}
        </p>
      )}

      <section>
        <h2 className="mb-4 text-lg tracking-normal">Inmuebles</h2>
        {properties.length === 0 ? (
          <p className="text-sm text-muted">Sin inmuebles.</p>
        ) : (
          <table className="sheet">
            <thead>
              <tr>
                <th scope="col">Inmueble</th>
                <th scope="col">Dirección</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {properties.map((p) => (
                <tr key={p.id}>
                  <td className="font-extrabold">{p.title}</td>
                  <td data-label="Dirección">
                    {p.address}, {p.city}
                  </td>
                  <td className="num">
                    <button
                      type="button"
                      disabled={busy === p.id}
                      onClick={() => void deleteProperty(p.id)}
                      className={btnDangerClasses}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-lg tracking-normal">Historial de análisis</h2>
        {analyses.length === 0 ? (
          <p className="text-sm text-muted">Sin análisis.</p>
        ) : (
          <table className="sheet">
            <thead>
              <tr>
                <th scope="col">Documento</th>
                <th scope="col">Fecha</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {analyses.map((a) => (
                <tr key={a.id}>
                  <td className="font-extrabold">{a.filename ?? "PDF"}</td>
                  <td data-label="Fecha">
                    {new Date(a.created_at).toLocaleString("es-ES")}
                  </td>
                  <td data-label="Estado">{a.status}</td>
                  <td className="num">
                    <button
                      type="button"
                      disabled={busy === a.id}
                      onClick={() => void deleteAnalysis(a)}
                      className={btnDangerClasses}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
