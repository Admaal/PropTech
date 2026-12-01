// Cloud Scheduler llama a este endpoint con un OIDC: despierta mcp-ai aunque esté a cero y
// la reconciliación ocurre dentro de la petición, que es cuando Cloud Run da CPU.

export interface ReconcileDeps {
  authorize: (authorization: string | undefined) => Promise<boolean>;
  reconcile: () => Promise<void>;
}

export async function handleReconcile(
  authorization: string | undefined,
  deps: ReconcileDeps,
): Promise<{ status: number }> {
  if (!(await deps.authorize(authorization))) return { status: 401 };

  try {
    await deps.reconcile();
    return { status: 204 };
  } catch (err) {
    console.error(
      "[mcp-ai] Falló la reconciliación programada",
      err instanceof Error ? err.message : err,
    );
    return { status: 500 };
  }
}
