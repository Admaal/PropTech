"use client";

import { useCallback, useState } from "react";
import { uploadDocument, ApiError } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { alertErrorClasses, btnPrimaryClasses } from "@/lib/ui-styles";

interface DocumentDropzoneProps {
  propertyId: string;
  onUploaded?: (analysisId: string) => void;
  onError?: (message: string) => void;
}

type UploadState = "idle" | "dragging" | "uploading" | "success" | "error";

export function DocumentDropzone({
  propertyId,
  onUploaded,
  onError,
}: DocumentDropzoneProps) {
  const [state, setState] = useState<UploadState>("idle");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFile = useCallback(
    async (file: File) => {
      if (file.type !== "application/pdf") {
        setState("error");
        const msg = "Solo se permiten archivos PDF";
        setLocalError(msg);
        onError?.(msg);
        return;
      }

      setState("uploading");
      setLocalError(null);

      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          setState("error");
          const msg = "Sesión expirada. Vuelve a iniciar sesión.";
          setLocalError(msg);
          onError?.(msg);
          return;
        }

        const result = await uploadDocument(
          session.access_token,
          propertyId,
          file,
        );
        setState("success");
        onUploaded?.(result.analysis_id);
      } catch (e) {
        setState("error");
        let msg = e instanceof Error ? e.message : "Error al subir";
        if (e instanceof ApiError && e.code === "QUOTA_EXCEEDED") {
          msg =
            "Límite diario alcanzado en la demo (3 análisis/día). Vuelve mañana o prueba con la otra cuenta demo.";
        }
        setLocalError(msg);
        onError?.(msg);
      }
    },
    [propertyId, onUploaded, onError],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setState("idle");
      const file = e.dataTransfer.files[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setState("dragging");
        }}
        onDragLeave={() => setState("idle")}
        onDrop={onDrop}
        className={`flex min-h-32 flex-wrap items-center justify-between gap-x-8 gap-y-4 border-2 p-6 ${
          state === "dragging"
            ? "border-accent bg-paper-2"
            : "border-dashed border-edge bg-paper-3"
        }`}
      >
        {state === "uploading" ? (
          <p className="font-extrabold">Subiendo PDF…</p>
        ) : (
          <>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-extrabold">
                Arrastra un PDF aquí (nómina, contrato, informe de solvencia)
              </p>
              <p className="mt-1 text-sm text-muted">
                Solo PDF, máximo 10&nbsp;MB
              </p>
            </div>
            <label className={btnPrimaryClasses}>
              Seleccionar archivo
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
            </label>
          </>
        )}
      </div>

      {localError && state === "error" && (
        <p className={alertErrorClasses} role="alert">
          {localError}
        </p>
      )}
    </div>
  );
}
