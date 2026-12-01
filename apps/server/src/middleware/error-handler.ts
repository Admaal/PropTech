import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { type RequestWithId } from "./request-id.js";

// Tokens JWT y asignaciones del tipo CLAVE=valor con nombres de credencial.
const SECRET_PATTERNS = [
  /eyJ[\w-]+\.[\w-]+\.[\w-]+/g,
  /\b(\w*(?:KEY|SECRET|TOKEN|PASSWORD)\w*)\s*[=:]\s*\S+/gi,
];

function redact(text: string): string {
  return SECRET_PATTERNS.reduce(
    (result, pattern) =>
      result.replace(pattern, (_match, name?: string) =>
        name ? `${name}=[redactado]` : "[redactado]",
      ),
    text,
  );
}

/** Una línea JSON para Cloud Logging: lo justo para diagnosticar, sin secretos. */
function describeInternalError(err: unknown, req: Request, requestId: string | undefined) {
  const error = err instanceof Error ? err : undefined;
  const code = (err as { code?: unknown } | null)?.code;
  return {
    severity: "ERROR",
    msg: "Error interno",
    request_id: requestId,
    method: req.method,
    path: req.path,
    name: error?.name ?? "UnknownError",
    code: typeof code === "string" ? code : undefined,
    message: redact(error?.message ?? String(err)).slice(0, 500),
    // Solo los marcos: la primera línea de la pila repite el mensaje sin redactar.
    stack: error?.stack?.split("\n").slice(1, 6).join("\n"),
  };
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (req as RequestWithId).requestId;

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: err.issues.map((issue) => issue.message).join(", "),
        request_id: requestId,
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: {
          code: "FILE_TOO_LARGE",
          message: "El archivo no puede superar 10 MB",
          request_id: requestId,
        },
      });
      return;
    }
    res.status(400).json({
      error: {
        code: "UPLOAD_ERROR",
          message: "No se pudo procesar la subida",
          request_id: requestId,
      },
    });
    return;
  }

  console.error(JSON.stringify(describeInternalError(err, req, requestId)));
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Error interno del servidor",
      request_id: requestId,
    },
  });
}
